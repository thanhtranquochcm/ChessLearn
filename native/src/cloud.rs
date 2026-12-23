use crate::storage;
use anyhow::{Context, Result, ensure};
use reqwest::blocking::{Client, RequestBuilder};
use serde_json::{Value, json};
use std::{collections::BTreeMap, path::Path, sync::Arc, time::Duration};

#[cfg(test)]
mod tests;

#[derive(Clone)]
pub struct Cloud {
    url: String,
    key: String,
    credential: Arc<keyring::Entry>,
}
#[derive(Clone)]
pub struct Session {
    pub owner: String,
    token: String,
}
impl Cloud {
    pub fn configured() -> Option<Self> {
        let url = option_env!("NEXT_PUBLIC_SUPABASE_URL")?.trim_end_matches('/');
        let key = option_env!("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")?;
        if !url.starts_with("https://") || key.is_empty() {
            return None;
        }
        Some(Self {
            url: url.into(),
            key: key.into(),
            credential: Arc::new(keyring::Entry::new("Tempo Chess 2", url).ok()?),
        })
    }
    fn client(&self) -> Result<Client> {
        Ok(Client::builder()
            .timeout(Duration::from_secs(12))
            .redirect(reqwest::redirect::Policy::none())
            .build()?)
    }
    fn authenticate(&self, route: &str, body: Value) -> Result<Option<Session>> {
        let res: Value = self
            .client()?
            .post(format!("{}/auth/v1/{route}", self.url))
            .header("apikey", &self.key)
            .json(&body)
            .send()?
            .error_for_status()?
            .json()?;
        if route == "signup" && res.get("access_token").is_none() {
            return Ok(None);
        }
        let owner = uuid::Uuid::parse_str(res["user"]["id"].as_str().context("Missing account")?)?
            .to_string();
        let token = res["access_token"]
            .as_str()
            .context("Missing access token")?
            .into();
        let refresh = res["refresh_token"]
            .as_str()
            .context("Missing refresh token")?;
        self.credential.set_password(refresh)?;
        Ok(Some(Session { owner, token }))
    }
    pub fn login(&self, email: String, password: String, signup: bool) -> Result<Option<Session>> {
        self.authenticate(
            if signup {
                "signup"
            } else {
                "token?grant_type=password"
            },
            json!({"email":email,"password":password}),
        )
    }
    pub fn resume(&self) -> Result<Option<Session>> {
        let token = self.credential.get_password()?;
        self.authenticate(
            "token?grant_type=refresh_token",
            json!({"refresh_token":token}),
        )
    }
    pub fn forget(&self) -> Result<()> {
        match self.credential.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.into()),
        }
    }
    pub fn sync(
        &self,
        session: &mut Session,
        path: &Path,
        lessons: BTreeMap<String, u8>,
    ) -> Result<BTreeMap<String, u8>> {
        let result = self.sync_once(session, path, lessons.clone());
        // A training session can outlast an access token. Retry once, and
        // only for the same learner. Pending events retain their original IDs.
        if let Err(error) = &result
            && error
                .downcast_ref::<reqwest::Error>()
                .and_then(|e| e.status())
                == Some(reqwest::StatusCode::UNAUTHORIZED)
        {
            let fresh = self.resume()?.context("Sign in again")?;
            ensure!(
                fresh.owner == session.owner,
                "Account changed. Sign in again."
            );
            *session = fresh;
            return self.sync_once(session, path, lessons);
        }
        result
    }
    fn sync_once(
        &self,
        session: &Session,
        path: &Path,
        mut lessons: BTreeMap<String, u8>,
    ) -> Result<BTreeMap<String, u8>> {
        let http = self.client()?;
        let url = format!("{}/rest/v1", self.url);
        let user = &session.owner;
        let auth = |r: RequestBuilder| r.header("apikey", &self.key).bearer_auth(&session.token);
        let post = |table: &str, data: Value, pref: &str| -> Result<()> {
            let response = auth(http.post(format!("{url}/{table}")))
                .header("Prefer", pref)
                .json(&data)
                .send()?
                .error_for_status()?;
            ensure!(response.status().is_success(), "Upload not confirmed");
            Ok(())
        };
        post(
            "profiles",
            json!({"user_id":user}),
            "resolution=ignore-duplicates",
        )?;
        let rows: Vec<Value> = auth(http.get(format!("{url}/lesson_progress")).query(&[
            ("user_id", format!("eq.{user}")),
            ("version", "eq.1".into()),
            ("select", "lesson,step".into()),
        ]))
        .send()?
        .error_for_status()?
        .json()?;
        let mut remote = BTreeMap::new();
        for row in rows {
            if let (Some(id), Some(step)) = (row["lesson"].as_str(), row["step"].as_u64()) {
                remote.insert(id.to_owned(), step.min(2) as u8);
                let v = lessons.entry(id.into()).or_default();
                *v = (*v).max(step.min(2) as u8)
            }
        }
        for (id, step) in &lessons {
            if remote.get(id).is_some_and(|old| old >= step) {
                continue;
            }
            // Inserts and monotonic conditional updates avoid regressing another device's progress.
            post(
                "lesson_progress",
                json!({"user_id":user,"lesson":id,"step":step,"version":1}),
                "resolution=ignore-duplicates",
            )?;
            auth(http.patch(format!("{url}/lesson_progress")).query(&[
                ("user_id", format!("eq.{user}")),
                ("lesson", format!("eq.{id}")),
                ("version", "eq.1".into()),
                ("step", format!("lt.{step}")),
            ]))
            .json(&json!({"step":step}))
            .send()?
            .error_for_status()?;
        }
        for (id, kind, data) in storage::pending(path, user)? {
            ensure!(
                matches!(kind.as_str(), "puzzle_attempts" | "bot_games"),
                "Unknown record"
            );
            let mut row: Value = serde_json::from_str(&data)?;
            row["user_id"] = user.clone().into();
            row["id"] = id.clone().into();
            post(&kind, row, "resolution=ignore-duplicates")?;
            storage::acknowledged(path, user, &id)?;
        }
        Ok(lessons)
    }
}

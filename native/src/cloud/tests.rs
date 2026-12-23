use super::*;
use std::{
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    thread,
};

// Exercise the real REST adapter against an isolated loopback service. The keyring
// entry lives in memory and cannot touch a Windows account or a learner profile.
#[test]
fn account_restore_conflicts_and_offline_retry() -> Result<()> {
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let cloud = Cloud {
        url: format!("http://{}", listener.local_addr()?),
        key: "test-public".into(),
        credential: Arc::new(keyring::Entry::new_with_credential(Box::new(
            keyring::mock::MockCredential::default(),
        ))),
    };
    let user = "00000000-0000-4000-8000-000000000001";
    let service = thread::spawn(move || -> Result<()> {
        let mut first_attempt = None;
        let mut refreshes = 0;
        for route in [
            "POST /auth/v1/signup",
            "POST /auth/v1/token?grant_type=password",
            "POST /auth/v1/token?grant_type=refresh_token",
            "POST /rest/v1/profiles",
            "GET /rest/v1/lesson_progress?",
            "POST /rest/v1/lesson_progress",
            "PATCH /rest/v1/lesson_progress?",
            "POST /rest/v1/puzzle_attempts",
            "POST /rest/v1/profiles",
            "POST /auth/v1/token?grant_type=refresh_token",
            "POST /rest/v1/profiles",
            "GET /rest/v1/lesson_progress?",
            "POST /rest/v1/puzzle_attempts",
            "POST /rest/v1/bot_games",
        ] {
            let (mut stream, _) = listener.accept()?;
            stream.set_read_timeout(Some(Duration::from_secs(5)))?;
            let mut input = BufReader::new(&stream);
            let mut head = String::new();
            while !head.ends_with("\r\n\r\n") {
                ensure!(input.read_line(&mut head)? > 0, "missing headers");
            }
            ensure!(head.starts_with(route), "Expected {route}");
            let headers = head.to_ascii_lowercase();
            assert!(headers.contains("apikey: test-public"));
            let size = headers
                .lines()
                .find_map(|line| line.strip_prefix("content-length: "))
                .unwrap_or("0")
                .parse()?;
            let mut body = vec![0; size];
            input.read_exact(&mut body)?;
            let payload = if size > 0 {
                serde_json::from_slice(&body)?
            } else {
                Value::Null
            };
            let mut status = "200 OK";
            let mut reply = json!({});
            if route.contains("/token?") {
                if route.ends_with("refresh_token") {
                    assert_eq!(payload["refresh_token"], "test-refresh");
                    refreshes += 1;
                }
                reply = json!({"user":{"id":user},"access_token":format!("test-session-{refreshes}"),"refresh_token":"test-refresh"});
            } else if route.contains("/rest/") {
                assert!(
                    headers.contains(&format!("authorization: bearer test-session-{refreshes}"))
                );
                if route.ends_with("profiles") && first_attempt.is_some() && refreshes == 1 {
                    status = "401 Unauthorized";
                }
                if route.starts_with("POST") {
                    assert_eq!(payload["user_id"], user);
                    assert!(headers.contains("resolution=ignore-duplicates"));
                } else {
                    assert!(
                        head.contains(&format!("user_id=eq.{user}"))
                            && head.contains("version=eq.1")
                    );
                }
                if route.starts_with("GET") {
                    reply = json!([{"lesson":"squares","step":2},{"lesson":"pawns","step":if first_attempt.is_some(){2}else{1}}]);
                } else if route.starts_with("PATCH") {
                    assert!(head.contains("lesson=eq.pawns") && head.contains("step=lt.2"));
                    assert_eq!(payload["step"], 2);
                } else if route.ends_with("puzzle_attempts") {
                    if let Some(ref first) = first_attempt {
                        assert_eq!(first, &payload);
                    } else {
                        first_attempt = Some(payload);
                        status = "503 Service Unavailable";
                    }
                }
            }
            let reply = reply.to_string();
            write!(
                stream,
                "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}",
                reply.len()
            )?;
        }
        Ok(())
    });
    let login = |signup| cloud.login("learner@example.test".into(), "test-only".into(), signup);
    assert!(login(true)?.is_none());
    assert_eq!(login(false)?.unwrap().owner, user);
    let mut session = cloud.resume()?.unwrap();
    let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    let (mut store, state) = storage::Store::start(&dir, async_channel::unbounded().0)?;
    let cat = tempo_core::Catalog::load()?;
    store.switch("another-owner".into(), &cat)?;
    store.write(
        &state,
        Some(("bot_games", json!({"result":"0-1", "pgn":"0-1"}))),
    );
    store.switch(user.into(), &cat)?;
    store.write(
        &state,
        Some((
            "puzzle_attempts",
            json!({"puzzle":"warmup", "moves":["a1a8"], "solved":true,"version":1}),
        )),
    );
    store.write(
        &state,
        Some(("bot_games", json!({"result":"1-0", "pgn":"1-0"}))),
    );
    store.flush()?;
    let local = BTreeMap::from([("squares".to_owned(), 1), ("pawns".to_owned(), 2)]);
    assert!(
        cloud
            .sync(&mut session, &store.path, local.clone())
            .is_err()
    );
    assert_eq!(storage::pending(&store.path, user)?.len(), 2);
    let merged = cloud.sync(&mut session, &store.path, local)?;
    assert_eq!(session.token, "test-session-2");
    assert_eq!((merged["squares"], merged["pawns"]), (2, 2));
    assert!(storage::pending(&store.path, user)?.is_empty());
    assert_eq!(storage::pending(&store.path, "another-owner")?.len(), 1);
    cloud.forget()?;
    assert!(cloud.resume().is_err());
    service.join().unwrap()?;
    drop(store);
    std::fs::remove_dir_all(dir)?;
    Ok(())
}

// Opt in only for a disposable local Supabase instance with email confirmation
// disabled and the Tempo migration applied. Never use a developer's login.
#[test]
#[ignore = "creates two learners on a disposable local Supabase stack"]
fn local_supabase_two_learners() -> Result<()> {
    let port: u16 = std::env::var("TEMPO_TEST_LOCAL_SUPABASE_PORT")?.parse()?;
    let id = uuid::Uuid::new_v4();
    let dir = std::env::temp_dir().join(format!("tempo-sync-{id}"));
    let cloud = Cloud {
        url: format!("http://127.0.0.1:{port}"),
        key: std::env::var("TEMPO_TEST_LOCAL_PUBLISHABLE_KEY")?,
        credential: Arc::new(keyring::Entry::new("Tempo Chess 2 QA", &id.to_string())?),
    };
    struct Cleanup(Cloud, std::path::PathBuf);
    impl Drop for Cleanup {
        fn drop(&mut self) {
            let _ = self.0.forget();
            let _ = std::fs::remove_dir_all(&self.1);
        }
    }
    let _cleanup = Cleanup(cloud.clone(), dir.clone());
    let (mut store, _) = storage::Store::start(&dir, async_channel::unbounded().0)?;
    let catalog = tempo_core::Catalog::load()?;
    let lesson = &catalog.course[0].id;
    let rows = |s: &Session, table: &str| -> Result<Vec<Value>> {
        Ok(cloud
            .client()?
            .get(format!("{}/rest/v1/{table}", cloud.url))
            .header("apikey", &cloud.key)
            .bearer_auth(&s.token)
            .send()?
            .error_for_status()?
            .json()?)
    };
    let mut owners = Vec::new();
    for step in [1, 2] {
        let email = format!("tempo-{id}-{step}@example.com");
        let password = format!("Training-{}", uuid::Uuid::new_v4());
        let created = cloud
            .login(email.clone(), password.clone(), true)?
            .context("Enable local autoconfirm")?;
        cloud.forget()?;
        let signed_in = cloud
            .login(email, password, false)?
            .context("Sign-in failed")?;
        let mut session = cloud.resume()?.context("Reconnect failed")?;
        assert_eq!(created.owner, signed_in.owner);
        assert_eq!(signed_in.owner, session.owner);
        assert!(!owners.contains(&session.owner));
        owners.push(session.owner.clone());
        let mut progress = store.switch(session.owner.clone(), &catalog)?;
        assert!(progress.lessons.is_empty() && store.recent()?.is_empty());
        assert!(
            cloud
                .sync(&mut session, &store.path, BTreeMap::new())?
                .is_empty()
        );
        progress.lessons.insert(lesson.clone(), step);
        store.write(&progress, Some(("puzzle_attempts", json!({
            "puzzle":catalog.tactics[0].id, "moves":["a1a8"], "solved":true, "version":catalog.version
        }))));
        store.write(
            &progress,
            Some(("bot_games", json!({"result":"0-1", "pgn":"1. e4 e5 0-1"}))),
        );
        store.flush()?;
        cloud.sync(&mut session, &store.path, progress.lessons.clone())?;
        assert!(storage::pending(&store.path, &session.owner)?.is_empty());
        let restored = cloud.sync(&mut session, &store.path, BTreeMap::new())?;
        assert_eq!(restored, progress.lessons);
        for table in [
            "profiles",
            "lesson_progress",
            "puzzle_attempts",
            "bot_games",
        ] {
            let visible = rows(&session, table)?;
            assert_eq!(visible.len(), 1, "{table}");
            assert_eq!(visible[0]["user_id"], session.owner);
        }
        cloud.forget()?;
        assert!(cloud.resume().is_err());
    }
    assert_eq!(
        store.switch(owners[0].clone(), &catalog)?.lessons[lesson],
        1
    );
    assert!(store.switch("guest".into(), &catalog)?.lessons.is_empty());
    assert!(store.recent()?.is_empty());
    Ok(())
}

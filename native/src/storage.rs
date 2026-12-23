//! The UI owns an in-memory snapshot. One worker serializes writes and backups.
use anyhow::{Result, bail, ensure};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    sync::mpsc,
    thread,
    time::{SystemTime, UNIX_EPOCH},
};
use tempo_core::{Catalog, Review};

pub fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}
pub fn directory() -> PathBuf {
    std::env::var_os("TEMPO_PROFILE")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default())
                .join("Tempo Chess 2")
        })
}
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Preferences {
    pub vi: bool,
    pub dark: bool,
    pub sound: bool,
    pub motion: bool,
    pub labels: bool,
    pub dots: bool,
    pub theme: usize,
    pub level: usize,
    pub threads: usize,
    pub hash: usize,
    pub last: String,
    pub panel: usize,
    pub symbols: bool,
}
impl Default for Preferences {
    fn default() -> Self {
        Self {
            vi: false,
            dark: false,
            sound: true,
            motion: true,
            labels: true,
            dots: true,
            theme: 0,
            level: 0,
            threads: 1,
            hash: 16,
            last: String::new(),
            panel: 330,
            symbols: false,
        }
    }
}
#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Progress {
    pub prefs: Preferences,
    pub lessons: BTreeMap<String, u8>,
    pub reviews: BTreeMap<String, Review>,
    pub solved: u64,
    pub attempts: u64,
    pub games: u64,
    pub imported: bool,
}
impl Progress {
    pub fn validate(&self, cat: &Catalog) -> Result<()> {
        let p = &self.prefs;
        ensure!(
            p.theme < 5
                && p.level < 3
                && (1..=4).contains(&p.threads)
                && (8..=128).contains(&p.hash)
                && (280..=400).contains(&p.panel),
            "Invalid settings"
        );
        for (k, v) in &self.reviews {
            ensure!(
                cat.graph.contains_key(k)
                    && v.node_id == *k
                    && v.ease_factor.is_finite()
                    && v.ease_factor >= 1.3
                    && [1, 3, 4, 5].contains(&v.last_quality),
                "Invalid review"
            );
        }
        for (k, v) in &self.lessons {
            ensure!(
                cat.course.iter().any(|l| &l.id == k) && *v <= 2,
                "Invalid lesson"
            );
        }
        Ok(())
    }
    fn import(&self, data: &[u8], cat: &Catalog) -> Result<Self> {
        let v: serde_json::Value = serde_json::from_slice(data)?;
        ensure!(
            v["version"] == 1 && v["format"] == "tempo-local",
            "Invalid Tempo export"
        );
        let mut next = self.clone();
        let p = &mut next.prefs;
        if !self.imported {
            if let Some(lang) = v["tempo-locale-v1"].as_str() {
                p.vi = lang == "vi"
            }
            if let Some(sound) = v["tempo-move-sound"].as_str() {
                p.sound = sound == "on"
            }
            if let Some(level) = v["tempo-play-difficulty"].as_str() {
                p.level = ["beginner", "intermediate", "advanced"]
                    .iter()
                    .position(|l| *l == level)
                    .unwrap_or(0)
            }
            if let Some(id) = v["tempo-last-lesson-v1"]
                .as_str()
                .filter(|id| cat.course.iter().any(|l| l.id == *id))
            {
                p.last = id.to_owned()
            }
        }
        let saved: BTreeMap<String, Review> =
            serde_json::from_value(v["tempo-opening-srs-v1"].clone())?;
        for (k, r) in saved {
            if next
                .reviews
                .get(&k)
                .is_none_or(|old| old.last_reviewed_at < r.last_reviewed_at)
            {
                next.reviews.insert(k, r);
            }
        }
        next.imported = true;
        next.validate(cat)?;
        Ok(next)
    }
}
fn open(path: &Path) -> Result<Connection> {
    let db = Connection::open(path)?;
    db.busy_timeout(std::time::Duration::from_secs(5))?;
    let v: i32 = db.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    ensure!(v <= 1, "A newer Tempo version is needed for this database");
    if v == 0 {
        db.execute_batch("BEGIN IMMEDIATE;
        CREATE TABLE progress(owner TEXT PRIMARY KEY, snapshot TEXT NOT NULL);
        CREATE TABLE history(id TEXT PRIMARY KEY,owner TEXT NOT NULL,kind TEXT NOT NULL,record TEXT NOT NULL,created INTEGER NOT NULL, pending INTEGER NOT NULL);
        CREATE INDEX queued ON history(owner,pending,created);
        PRAGMA user_version=1; COMMIT;")?;
    }
    Ok(db)
}
fn load(db: &Connection, owner: &str) -> Result<Progress> {
    use rusqlite::OptionalExtension;
    let val: Option<String> = db
        .query_row(
            "SELECT snapshot FROM progress WHERE owner=?",
            [owner],
            |r| r.get(0),
        )
        .optional()?;
    Ok(match val {
        Some(s) => serde_json::from_str(&s)?,
        None => Progress::default(),
    })
}
pub type Record = (&'static str, serde_json::Value);
fn save(
    db: &mut Connection,
    owner: &str,
    snapshot: &Progress,
    event: Option<Record>,
) -> Result<()> {
    let tx = db.transaction()?;
    tx.execute(
        "INSERT OR REPLACE INTO progress VALUES(?,?)",
        params![owner, serde_json::to_string(snapshot)?],
    )?;
    if let Some((kind, mut record)) = event {
        let id = uuid::Uuid::new_v4().to_string();
        record["id"] = id.clone().into();
        tx.execute(
            "INSERT INTO history VALUES(?,?,?,?,?,?)",
            params![id, owner, kind, record.to_string(), now(), owner != "guest"],
        )?;
    }
    tx.commit()?;
    Ok(())
}
pub fn pending(path: &Path, owner: &str) -> Result<Vec<(String, String, String)>> {
    let db = open(path)?;
    let mut query = db.prepare(
        "SELECT id,kind,record FROM history WHERE owner=? AND pending=1 ORDER BY created, rowid",
    )?;
    Ok(query
        .query_map([owner], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<_>>()?)
}
pub fn acknowledged(path: &Path, owner: &str, id: &str) -> Result<()> {
    open(path)?.execute(
        "UPDATE history SET pending=0 WHERE owner=? AND id=?",
        [owner, id],
    )?;
    Ok(())
}
enum Write {
    Save(String, Box<Progress>, Option<Record>),
    Flush(mpsc::Sender<Result<()>>),
    Quit,
}
pub struct Store {
    pub path: PathBuf,
    pub owner: String,
    tx: mpsc::Sender<Write>,
    handle: Option<thread::JoinHandle<()>>,
    _lock: fs::File,
}
#[derive(Deserialize)]
#[serde(untagged)]
pub enum Activity {
    Puzzle {
        puzzle: String,
        solved: bool,
        moves: Vec<String>,
    },
    Game {
        result: String,
        pgn: String,
    },
}
impl Store {
    pub fn start(dir: &Path, errors: async_channel::Sender<String>) -> Result<(Self, Progress)> {
        fs::create_dir_all(dir)?;
        let lock = fs::File::options()
            .create(true)
            .truncate(false)
            .write(true)
            .open(dir.join("app.lock"))?;
        lock.try_lock()
            .map_err(|_| anyhow::anyhow!("This Tempo profile is already open"))?;
        let path = dir.join("training.sqlite");
        let mut db = open(&path)?;
        let progress = load(&db, "guest")?;
        let (tx, rx) = mpsc::channel();
        let handle = thread::spawn(move || {
            let mut failure = None;
            while let Ok(cmd) = rx.recv() {
                match cmd {
                    Write::Save(owner, data, event) => {
                        if let Err(e) = save(&mut db, &owner, &data, event) {
                            let _ = errors.try_send(e.to_string());
                            failure = Some(e);
                        }
                    }
                    Write::Flush(done) => {
                        let _ = done.send(failure.take().map_or(Ok(()), Err));
                    }
                    Write::Quit => break,
                }
            }
        });
        Ok((
            Self {
                path,
                owner: "guest".into(),
                tx,
                handle: Some(handle),
                _lock: lock,
            },
            progress,
        ))
    }
    pub fn write(&self, progress: &Progress, event: Option<Record>) {
        let _ = self.tx.send(Write::Save(
            self.owner.clone(),
            Box::new(progress.clone()),
            event,
        ));
    }
    pub fn flush(&self) -> Result<()> {
        let (tx, rx) = mpsc::channel();
        self.tx
            .send(Write::Flush(tx))
            .map_err(|_| anyhow::anyhow!("Storage stopped"))?;
        rx.recv()?
    }
    pub fn recent(&self) -> Result<Vec<Activity>> {
        self.flush()?;
        let db = open(&self.path)?;
        let mut stmt = db.prepare(
            "SELECT record FROM history WHERE owner=? ORDER BY created DESC, rowid DESC LIMIT 6",
        )?;
        let rows = stmt.query_map([&self.owner], |row| row.get::<_, String>(0))?;
        rows.map(|row| Ok(serde_json::from_str(&row?)?)).collect()
    }
    pub fn switch(&mut self, owner: String, cat: &Catalog) -> Result<Progress> {
        self.flush()?;
        let state = load(&open(&self.path)?, &owner)?;
        state.validate(cat)?;
        self.owner = owner;
        Ok(state)
    }
    pub fn backup(&self, dest: &Path) -> Result<()> {
        ensure!(self.owner == "guest", "Sign out to back up guest progress");
        self.flush()?;
        // Never export other profiles, including data in unused SQLite pages.
        let file = fs::File::create_new(dest)?;
        drop(file);
        let copy = || -> Result<()> {
            let mut out = open(dest)?;
            out.execute(
                "ATTACH DATABASE ? AS source",
                [self.path.to_string_lossy().as_ref()],
            )?;
            let tx = out.transaction()?;
            tx.execute_batch(
                "INSERT INTO progress SELECT * FROM source.progress WHERE owner='guest';
                INSERT INTO history SELECT * FROM source.history WHERE owner='guest';",
            )?;
            tx.commit()?;
            Ok(())
        };
        if let Err(e) = copy() {
            let _ = fs::remove_file(dest);
            return Err(e);
        }
        Ok(())
    }
    pub fn import(&self, path: &Path, current: &Progress, cat: &Catalog) -> Result<Progress> {
        ensure!(self.owner == "guest", "Sign out to import guest progress");
        let before = self
            .path
            .with_file_name(format!("before-import-{}.sqlite", uuid::Uuid::new_v4()));
        self.backup(&before)?;
        let mut db = open(&self.path)?;
        let state = if path
            .extension()
            .is_some_and(|x| x.eq_ignore_ascii_case("json"))
        {
            ensure!(path.metadata()?.len() < 4_000_000, "Export too large");
            current.import(&fs::read(path)?, cat)?
        } else {
            let src =
                Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
            if src.query_row("PRAGMA user_version", [], |r| r.get::<_, u32>(0))? != 1 {
                bail!("Unsupported backup")
            }
            let state = load(&src, "guest")?;
            state.validate(cat)?;
            let mut stmt =
                src.prepare("SELECT id,kind,record,created FROM history WHERE owner='guest'")?;
            let tx = db.transaction()?;
            tx.execute("DELETE FROM history WHERE owner='guest'", [])?;
            let mut rows = stmt.query([])?;
            while let Some(row) = rows.next()? {
                let record = row.get::<_, String>(2)?;
                let activity: Activity = serde_json::from_str(&record)?;
                let kind = row.get::<_, String>(1)?;
                ensure!(
                    matches!(
                        (kind.as_str(), activity),
                        ("puzzle_attempts", Activity::Puzzle { .. })
                            | ("bot_games", Activity::Game { .. })
                    ),
                    "Invalid history record"
                );
                tx.execute(
                    "INSERT INTO history VALUES(?,'guest',?,?,?,0)",
                    params![
                        row.get::<_, String>(0)?,
                        kind,
                        record,
                        row.get::<_, i64>(3)?
                    ],
                )?;
            }
            tx.execute(
                "INSERT OR REPLACE INTO progress VALUES('guest',?)",
                [serde_json::to_string(&state)?],
            )?;
            tx.commit()?;
            return Ok(state);
        };
        save(&mut db, "guest", &state, None)?;
        Ok(state)
    }
}
impl Drop for Store {
    fn drop(&mut self) {
        let _ = self.tx.send(Write::Quit);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn history_is_scoped_and_bad_import_rolls_back() -> Result<()> {
        let cat = Catalog::load()?;
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let (mut store, orig) = Store::start(&dir, async_channel::unbounded().0)?;
        let guest_record =
            serde_json::json!({"puzzle":cat.tactics[0].id,"solved":true,"moves":["a1a8"]});
        store.write(&orig, Some(("puzzle_attempts", guest_record)));
        store.switch("learner".into(), &cat)?;
        assert!(store.recent()?.is_empty());
        store.write(
            &orig,
            Some((
                "bot_games",
                serde_json::json!({"result":"0-1","pgn":"1. e4 0-1"}),
            )),
        );
        let path = dir.join("guest.sqlite");
        assert!(store.backup(&path).is_err());
        store.switch("guest".into(), &cat)?;
        store.backup(&path)?;
        assert!(store.backup(&path).is_err());
        assert!(pending(&path, "learner")?.is_empty());
        let backup = open(&path)?;
        assert_eq!(
            backup.query_row(
                "SELECT COUNT(*) FROM progress WHERE owner != 'guest'",
                [],
                |r| r.get::<_, i64>(0)
            )?,
            0
        );
        assert_eq!(
            backup.query_row(
                "SELECT COUNT(*) FROM history WHERE owner != 'guest'",
                [],
                |r| r.get::<_, i64>(0)
            )?,
            0
        );
        drop(backup);
        open(&path)?.execute("UPDATE history SET record='{}'", [])?;
        assert!(store.import(&path, &orig, &cat).is_err());
        assert!(matches!(
            store.recent()?.as_slice(),
            [Activity::Puzzle { solved: true, .. }]
        ));
        assert_eq!(pending(&store.path, "learner")?.len(), 1);
        drop(store);
        fs::remove_dir_all(dir)?;
        Ok(())
    }

    #[test]
    fn failed_transaction_signals_flush_and_preserves_snapshot() -> Result<()> {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let (store, mut state) = Store::start(&dir, async_channel::unbounded().0)?;
        let db = open(&store.path)?;
        db.execute_batch("CREATE TRIGGER simulate_failure BEFORE INSERT ON history BEGIN SELECT RAISE(ABORT, 'interrupted'); END;")?;
        state.games = 1;
        store.write(
            &state,
            Some(("bot_games", serde_json::json!({"result":"1-0"}))),
        );
        assert!(store.flush().is_err());
        assert_eq!(load(&db, "guest")?.games, 0);
        assert!(store.recent()?.is_empty());
        drop(db);
        drop(store);
        fs::remove_dir_all(dir)?;
        Ok(())
    }

    #[test]
    fn migrate_and_restore() -> Result<()> {
        let cat = Catalog::load()?;
        let id = cat.graph.keys().next().unwrap();
        let r = Review::record(id, None, 0, 0, 1000);
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let (mut store, orig) = Store::start(&dir, async_channel::unbounded().0)?;
        let file = dir.join("v1.json");
        fs::write(
            &file,
            serde_json::to_vec(
                &serde_json::json!({"format":"tempo-local","version":1,"tempo-locale-v1":"vi","tempo-opening-srs-v1":{(id):r}}),
            )?,
        )?;
        let first = store.import(&file, &orig, &cat)?;
        let second = store.import(&file, &first, &cat)?;
        assert_eq!(second.reviews.len(), 1);
        assert_eq!(second.reviews[id].due_at, r.due_at);
        let mut newer = second.clone();
        let recent = Review::record(id, Some(&r), 0, 0, 5000);
        newer.reviews.insert(id.clone(), recent.clone());
        let merged = store.import(&file, &newer, &cat)?;
        assert_eq!(merged.reviews[id].due_at, recent.due_at);
        assert_eq!(merged.reviews[id].repetitions, 2);
        assert!(second.prefs.vi);
        let backup = dir.join("backup.sqlite");
        store.backup(&backup)?;
        store.write(&orig, None);
        assert!(store.import(&backup, &orig, &cat)?.prefs.vi);
        assert!(store.switch("one".into(), &cat)?.reviews.is_empty());
        store.write(
            &orig,
            Some(("bot_games", serde_json::json!({"result":"0-1"}))),
        );
        store.flush()?;
        assert!(pending(&store.path, "two")?.is_empty());
        let jobs = pending(&store.path, "one")?;
        assert_eq!(jobs.len(), 1);
        acknowledged(&store.path, "one", &jobs[0].0)?;
        assert!(pending(&store.path, "one")?.is_empty());
        drop(store);
        let (store, restored) = Store::start(&dir, async_channel::unbounded().0)?;
        assert!(restored.prefs.vi);
        drop(store);
        fs::remove_dir_all(dir)?;
        Ok(())
    }
}

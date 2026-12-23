use anyhow::{Result, anyhow, bail, ensure};
use std::{
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::mpsc::{self, Receiver, RecvTimeoutError, Sender},
    thread,
    time::{Duration, Instant},
};

#[derive(Debug)]
pub struct Analysis {
    pub best: String,
    pub score: String,
    pub pv: String,
}
struct Process {
    child: Child,
    lines: Receiver<String>,
}
impl Drop for Process {
    fn drop(&mut self) {
        let _ = self.send("quit");
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
fn binary() -> Result<PathBuf> {
    let dir = std::env::current_exe()?.parent().unwrap().to_owned();
    let name = "stockfish-windows-x86-64.exe";
    let packaged = dir.join("stockfish").join(name);
    if packaged.exists() {
        return Ok(packaged);
    }
    let native = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    if dir.starts_with(native.join("target")) {
        return Ok(native.join("vendor/stockfish").join(name));
    }
    bail!("Stockfish missing. Repair your installation.")
}
impl Process {
    fn start() -> Result<Self> {
        let mut cmd = Command::new(binary()?);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let mut child = cmd
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        let stdout = child.stdout.take().unwrap();
        let (tx, lines) = mpsc::channel();
        thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                if tx.send(line).is_err() {
                    break;
                }
            }
        });
        let mut engine = Self { child, lines };
        engine.send("uci")?;
        engine.until("uciok")?;
        Ok(engine)
    }
    fn send(&mut self, s: &str) -> Result<()> {
        let out = self
            .child
            .stdin
            .as_mut()
            .ok_or_else(|| anyhow!("Stockfish disconnected"))?;
        writeln!(out, "{s}")?;
        out.flush()?;
        Ok(())
    }
    fn until(&self, end: &str) -> Result<()> {
        let t = Instant::now();
        while t.elapsed() < Duration::from_secs(15) {
            if self.lines.recv_timeout(Duration::from_secs(15))? == end {
                return Ok(());
            }
        }
        bail!("Stockfish initialization timed out")
    }
    fn search(
        &mut self,
        job: &Job,
        requests: &Receiver<Request>,
    ) -> Result<(Analysis, Option<Request>)> {
        let (skill, depth) = [(0, 3), (8, 8), (15, 12)][job.level.min(2)];
        self.send(&format!(
            "setoption name Threads value {}",
            job.threads.clamp(1, 4)
        ))?;
        self.send(&format!(
            "setoption name Hash value {}",
            job.hash.clamp(8, 128)
        ))?;
        self.send(&format!("setoption name Skill Level value {skill}"))?;
        if job.moves.len() <= 1 {
            self.send("ucinewgame")?;
        }
        self.send("isready")?;
        self.until("readyok")?;
        self.send(&format!("position startpos moves {}", job.moves.join(" ")))?;
        self.send(&format!("go depth {depth}"))?;
        let t = Instant::now();
        let mut next = None;
        let mut score = String::new();
        let mut pv = String::new();
        loop {
            ensure!(
                t.elapsed() < Duration::from_secs(30),
                "Engine search timed out"
            );
            if next.is_none() {
                match requests.try_recv() {
                    Ok(r) => {
                        next = Some(r);
                        self.send("stop")?
                    }
                    Err(mpsc::TryRecvError::Disconnected) => bail!("Closed"),
                    _ => {}
                }
            }
            let line = match self.lines.recv_timeout(Duration::from_millis(20)) {
                Ok(v) => v,
                Err(RecvTimeoutError::Timeout) => continue,
                Err(_) => bail!("Engine exited"),
            };
            if let Some(rest) = line.strip_prefix("bestmove ") {
                return Ok((
                    Analysis {
                        best: rest
                            .split_whitespace()
                            .next()
                            .unwrap_or_default()
                            .to_owned(),
                        score,
                        pv,
                    },
                    next,
                ));
            }
            if let Some((info, line)) = line.split_once(" pv ") {
                pv = line.into();
                if let Some((_, s)) = info.split_once(" score ") {
                    score = s.split_whitespace().take(2).collect::<Vec<_>>().join(" ")
                }
            }
        }
    }
}
pub type Reply = async_channel::Receiver<Result<Analysis>>;
struct Job {
    moves: Vec<String>,
    level: usize,
    threads: usize,
    hash: usize,
    reply: async_channel::Sender<Result<Analysis>>,
}
enum Request {
    Search(Job),
    Cancel,
    Release,
    Quit,
}
pub struct Engine {
    tx: Sender<Request>,
    worker: Option<thread::JoinHandle<()>>,
}
impl Engine {
    pub fn new() -> Self {
        let (tx, rx) = mpsc::channel();
        let worker = thread::spawn(move || {
            let mut process = None;
            let mut pending = None;
            while let Some(request) = pending.take().or_else(|| rx.recv().ok()) {
                let job = match request {
                    Request::Quit => break,
                    Request::Cancel => continue,
                    Request::Release => {
                        process = None;
                        continue;
                    }
                    Request::Search(job) => job,
                };
                if job.reply.is_closed() {
                    continue;
                }
                for attempt in 0..2 {
                    let result = (|| -> Result<_> {
                        if process.is_none() {
                            process = Some(Process::start()?)
                        }
                        process.as_mut().unwrap().search(&job, &rx)
                    })();
                    match result {
                        Ok((value, next)) => {
                            pending = next;
                            if pending.is_none() {
                                let _ = job.reply.try_send(Ok(value));
                            }
                            break;
                        }
                        Err(e) => {
                            process = None;
                            if attempt == 1 || job.reply.is_closed() {
                                let _ = job.reply.try_send(Err(e));
                                break;
                            }
                        }
                    }
                }
            }
        });
        Self {
            tx,
            worker: Some(worker),
        }
    }
    pub fn request(&self, moves: Vec<String>, level: usize, threads: usize, hash: usize) -> Reply {
        let (reply, rx) = async_channel::bounded(1);
        if self
            .tx
            .send(Request::Search(Job {
                moves,
                level,
                threads,
                hash,
                reply: reply.clone(),
            }))
            .is_err()
        {
            let _ = reply.try_send(Err(anyhow!("Engine unavailable")));
        }
        rx
    }
    pub fn cancel(&self) {
        let _ = self.tx.send(Request::Cancel);
    }
    pub fn release(&self) {
        let _ = self.tx.send(Request::Release);
    }
}
impl Drop for Engine {
    fn drop(&mut self) {
        let _ = self.tx.send(Request::Quit);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn persistent_engine() -> Result<()> {
        let e = Engine::new();
        let first = e.request(vec!["e2e4".into()], 0, 1, 16).recv_blocking()??;
        let mut g = tempo_core::Game::default();
        g.play("e2e4")?;
        g.play(&first.best)?;
        assert!(!first.score.is_empty() && !first.pv.is_empty());
        let stale = e.request(vec!["c2c4".into()], 2, 1, 16);
        e.cancel();
        let latest = e.request(vec!["d2d4".into()], 1, 1, 16).recv_blocking()??;
        assert!(stale.recv_blocking().is_err());
        let mut g = tempo_core::Game::default();
        g.play("d2d4")?;
        g.play(&latest.best)?;
        Ok(())
    }
    #[test]
    fn repeated_games_keep_one_process_and_play_legal_moves() -> Result<()> {
        let mut engine = Process::start()?;
        let id = engine.child.id();
        let (_tx, requests) = mpsc::channel();
        for level in 0..3 {
            let mut game = tempo_core::Game::default();
            for _ in 0..3 {
                let Some(m) = game.legal().into_iter().next() else {
                    break;
                };
                game.play(&m)?;
                if game.result().is_some() {
                    break;
                }
                let job = Job {
                    moves: game.moves.clone(),
                    level,
                    threads: 1,
                    hash: 16,
                    reply: async_channel::bounded(1).0,
                };
                let (analysis, next) = engine.search(&job, &requests)?;
                assert!(next.is_none());
                game.play(&analysis.best)?;
                assert_eq!(engine.child.id(), id);
                if game.result().is_some() {
                    break;
                }
            }
        }
        Ok(())
    }
    #[test]
    fn process_failure_is_detected() -> Result<()> {
        let mut e = Process::start()?;
        e.child.kill()?;
        e.child.wait()?;
        assert!(e.send("uci").is_err());
        Ok(())
    }
}

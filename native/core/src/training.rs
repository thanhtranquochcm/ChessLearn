use crate::Game;
use anyhow::{Result, ensure};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Deserialize, Clone)]
pub struct Text {
    pub en: String,
    pub vi: String,
}
impl Text {
    pub fn get(&self, vi: bool) -> &str {
        if vi { &self.vi } else { &self.en }
    }
}
#[derive(Deserialize)]
pub struct Lesson {
    pub id: String,
    pub chapter: Text,
    pub title: Text,
    pub text: Text,
    pub task: Text,
    pub why: Text,
    pub hint: Text,
    pub fen: String,
    pub expected: String,
}
#[derive(Deserialize)]
pub struct Puzzle {
    pub id: String,
    pub title: Text,
    pub hint: Text,
    pub fen: String,
    pub lines: Vec<Vec<String>>,
    pub setup: Option<String>,
    pub theme: String,
    pub rating: u16,
}
pub enum Attempt {
    Retry,
    Continue(Game),
    Solved(Game),
}
impl Puzzle {
    pub fn band(&self) -> usize {
        [1, 900, 1200, 1600, 2000].partition_point(|&v| v <= self.rating)
    }
    pub fn hint_move(&self, game: &Game) -> Option<&str> {
        self.lines
            .iter()
            .find(|l| l.starts_with(&game.moves))?
            .get(game.moves.len())
            .map(String::as_str)
    }
    pub fn attempt(&self, game: &Game, uci: &str) -> Result<Attempt> {
        let mut played = game.clone();
        played.play(uci)?;
        let line = self.lines.iter().find(|l| l.starts_with(&played.moves));
        Ok(
            if let Some(reply) = line.and_then(|l| l.get(played.moves.len())) {
                played.play(reply)?;
                Attempt::Continue(played)
            } else if line.is_some() || played.mate() {
                Attempt::Solved(played)
            } else {
                Attempt::Retry
            },
        )
    }
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Opening {
    pub id: String,
    pub name: String,
    pub name_vi: String,
    pub summary: String,
    pub summary_vi: String,
    pub eco: String,
    pub difficulty: String,
    pub side: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub id: String,
    pub opening_id: String,
    pub name: Text,
    pub root_node_id: String,
    pub nodes: Vec<String>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reply {
    pub line_id: String,
    pub after_uci: String,
    pub uci: String,
    pub weight: f64,
    pub next_node_id: Option<String>,
}
#[derive(Deserialize)]
pub struct Alternative {
    pub uci: String,
    pub feedback: Text,
}
#[derive(Deserialize)]
pub struct Mistake {
    pub uci: String,
    pub explanation: Text,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Node {
    pub id: String,
    pub fen_key: String,
    pub expected_uci: String,
    #[serde(default)]
    pub expected_by_line: BTreeMap<String, String>,
    pub opponent_replies: Vec<Reply>,
    pub accepted_alternatives: Vec<Alternative>,
    pub common_mistakes: Vec<Mistake>,
    pub explanation: Text,
}
impl Node {
    pub fn expected(&self, line: &str) -> &str {
        self.expected_by_line
            .get(line)
            .unwrap_or(&self.expected_uci)
    }
    pub fn position(&self) -> Result<Game> {
        Game::new(&format!("{} 0 1", self.fen_key))
    }
    pub fn answer(
        &self,
        line: &str,
        drill: Option<f64>,
        needs_review: impl Fn(&str) -> bool,
    ) -> Option<&Reply> {
        let mut choices = self
            .opponent_replies
            .iter()
            .filter(|r| r.after_uci == self.expected(line));
        let Some(random) = drill else {
            return choices.find(|r| r.line_id == line);
        };
        let weight = |r: &Reply| {
            r.weight.max(0.01)
                * if r.next_node_id.as_deref().is_some_and(&needs_review) {
                    2.0
                } else {
                    1.0
                }
        };
        let mut x = random * choices.clone().map(weight).sum::<f64>();
        choices.find(|r| {
            x -= weight(r);
            x <= 0.0
        })
    }
}
#[derive(Deserialize)]
pub struct Catalog {
    pub version: u32,
    pub course: Vec<Lesson>,
    pub tactics: Vec<Puzzle>,
    pub openings: Vec<Opening>,
    pub variations: Vec<Line>,
    pub graph: BTreeMap<String, Node>,
}
impl Catalog {
    pub fn load() -> Result<Self> {
        let data: Self =
            serde_json::from_slice(include_bytes!(concat!(env!("OUT_DIR"), "/catalog.json")))?;
        ensure!(data.version == 1, "Unsupported catalog version");
        Ok(data)
    }
    pub fn family(&self, line: usize) -> &Opening {
        self.openings
            .iter()
            .find(|o| o.id == self.variations[line].opening_id)
            .expect("validated family")
    }
}

#[derive(Deserialize, Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Review {
    pub node_id: String,
    pub repetitions: u32,
    pub interval_days: u32,
    pub ease_factor: f64,
    pub due_at: i64,
    pub last_reviewed_at: i64,
    pub lapses: u32,
    pub last_quality: u8,
}
impl Review {
    pub fn mastered(&self) -> bool {
        self.repetitions >= 3 && self.interval_days >= 6
    }
    pub fn record(id: &str, prev: Option<&Self>, wrong: u8, hints: u8, now: i64) -> Self {
        let q = if wrong > 0 { 1 } else { 5 - hints.min(2) };
        let loss = f64::from(5 - q);
        let ease =
            (prev.map_or(2.5, |p| p.ease_factor) + 0.1 - loss * (0.08 + loss * 0.02)).max(1.3);
        let repetitions = if q < 3 {
            0
        } else {
            prev.map_or(1, |p| p.repetitions.saturating_add(1))
        };
        let days = match repetitions {
            0 | 1 => 1,
            2 => 6,
            _ => (prev.unwrap().interval_days as f64 * ease).round().max(1.) as u32,
        };
        Self {
            node_id: id.into(),
            repetitions,
            interval_days: days,
            ease_factor: ease,
            due_at: now.saturating_add(i64::from(days) * 86_400_000),
            last_reviewed_at: now,
            lapses: prev
                .map_or(0, |p| p.lapses)
                .saturating_add(u32::from(q < 3)),
            last_quality: q,
        }
    }
}

#[test]
fn catalog_parity() -> Result<()> {
    let data = Catalog::load()?;
    assert_eq!(
        (
            data.course.len(),
            data.tactics.len(),
            data.openings.len(),
            data.variations.len(),
            data.graph.len()
        ),
        (26, 1003, 15, 45, 190)
    );
    for l in &data.course {
        Game::new(&l.fen)?.play(&l.expected)?;
        assert!(!l.text.vi.is_empty())
    }
    let mut bands = [[0; 2]; 6];
    let mut ids = std::collections::HashSet::new();
    for p in &data.tactics {
        assert!(ids.insert(p.id.clone()));
        let start = Game::new(&p.fen)?;
        bands[p.band()][start.white() as usize] += 1;
        for line in &p.lines {
            let mut g = start.clone();
            for (j, m) in line.iter().enumerate().step_by(2) {
                g = match p.attempt(&g, m)? {
                    Attempt::Solved(g) => {
                        assert_eq!(j + 1, line.len());
                        g
                    }
                    Attempt::Continue(g) => g,
                    Attempt::Retry => panic!("{}", p.id),
                };
            }
            assert_eq!(&g.moves, line);
            assert_eq!(g.mate(), p.theme == "mate");
        }
    }
    assert_eq!(&bands[1..], &[[100, 100]; 5]);
    for (i, l) in data.variations.iter().enumerate() {
        assert!(!data.family(i).name_vi.is_empty());
        assert_eq!(l.nodes[0], l.root_node_id);
        for (j, id) in l.nodes.iter().enumerate() {
            let node = &data.graph[id];
            let mut g = node.position()?;
            g.play(node.expected(&l.id))?;
            if let Some(r) = node.answer(&l.id, None, |_| false) {
                g.play(&r.uci)?;
                assert_eq!(r.next_node_id.as_ref(), l.nodes.get(j + 1));
                if let Some(next) = &r.next_node_id {
                    assert_eq!(data.graph[next].fen_key, g.key())
                }
            } else {
                assert_eq!(j + 1, l.nodes.len())
            }
        }
    }
    Ok(())
}
#[test]
fn scheduling() {
    let mut last = None;
    for (attempt, days) in [(0, 1), (0, 6), (0, 17), (1, 1)] {
        let review = Review::record("node", last.as_ref(), attempt, 0, 10);
        assert_eq!(review.interval_days, days);
        assert_eq!(review.due_at, 10 + i64::from(days) * 86_400_000);
        last = Some(review)
    }
    assert_eq!(last.unwrap().lapses, 1)
}

#[test]
fn puzzle_regressions() -> Result<()> {
    let mut data = Catalog::load()?;
    let puzzle = &mut data.tactics[0];
    let start = Game::new(&puzzle.fen)?;
    assert!(matches!(puzzle.attempt(&start, "a1a2")?, Attempt::Retry));
    assert!(start.moves.is_empty());
    let mate = Game::new("6k1/5ppp/8/8/8/8/8/R1R3K1 w - - 0 1")?;
    puzzle.lines = vec![vec!["a1a8".into()]];
    assert!(matches!(puzzle.attempt(&mate, "c1c8")?, Attempt::Solved(_)));
    let puzzle = data
        .tactics
        .iter()
        .find(|p| p.id == "lichess-01Dor")
        .unwrap();
    let start = Game::new(&puzzle.fen)?;
    assert!(!start.white());
    let Attempt::Continue(first) = puzzle.attempt(&start, "d7e6")? else {
        panic!("expected reply")
    };
    assert_eq!(first.moves, ["d7e6", "d6d7"]);
    let Attempt::Continue(next) = puzzle.attempt(&first, "g3g2")? else {
        panic!("expected promotion")
    };
    assert_eq!(next.moves.last().unwrap(), "g7g8b");
    assert_eq!(next.at("g8"), Some('B'));
    assert!(matches!(puzzle.attempt(&next, "g2g8")?, Attempt::Solved(_)));
    Ok(())
}

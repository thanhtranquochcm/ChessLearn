use super::*;
use serde_json::json;
use tempo_core::{Attempt, Review as Record};

impl Tempo {
    pub fn navigate(&mut self, page: Page, w: &mut Window, cx: &mut Context<Self>) {
        if self.page == Play && page != Play {
            // Keep Stockfish warm between moves and games, and return its
            // network and hash memory when the learner leaves Play.
            self.engine.release();
        }
        self.search.update(cx, |s, cx| s.set_value("", w, cx));
        self.offset = 0;
        self.drawer = false;
        self.keyboard.library.reset();
        self.page = page;
        if page == Home {
            self.refresh_history();
        }
        self.entry.update(cx, |s, cx| s.set_value("", w, cx));
        w.focus(&self.root, cx);
        self.reset(cx);
    }
    pub fn reset(&mut self, cx: &mut Context<Self>) {
        self.keyboard.body.reset();
        self.engine.cancel();
        self.search_id += 1;
        self.thinking = false;
        self.board.clear();
        self.note.clear();
        self.score.clear();
        self.analysis.clear();
        self.done = false;
        self.replay = None;
        self.promotion.clear();
        self.wrong = 0;
        self.hints = 0;
        self.due.clear();
        self.game = match self.page {
            Learn => {
                let l = &self.data.course[self.lesson];
                self.collapsed.remove(&l.chapter.en);
                self.progress.prefs.last = l.id.clone();
                self.progress.lessons.entry(l.id.clone()).or_insert(1);
                self.store.write(&self.progress, None);
                Game::new(&l.fen)
            }
            Puzzles => {
                let p = &self.data.tactics[self.puzzle];
                self.board.last = p.setup.clone().unwrap_or_default();
                self.board.sequence = 0;
                Game::new(&p.fen)
            }
            Openings => {
                let line = &self.data.variations[self.line];
                self.node = line.root_node_id.clone();
                if self.mode == Review {
                    let mut due: Vec<_> = self
                        .progress
                        .reviews
                        .values()
                        .filter(|r| {
                            r.due_at <= now()
                                && r.node_id.split(':').next() == Some(&line.opening_id)
                        })
                        .collect();
                    due.sort_by_key(|r| r.due_at);
                    self.due = due.into_iter().map(|r| r.node_id.clone()).collect();
                    if let Some(id) = self.due.pop_front() {
                        self.node = id
                    } else {
                        self.done = true;
                        self.note = self
                            .tr(
                                "No reviews due for this opening.",
                                "Khai cuộc này chưa có bài cần ôn.",
                            )
                            .into()
                    }
                }
                self.data.graph[&self.node].position()
            }
            _ => Ok(Game::default()),
        }
        .expect("validated content");
        self.board.flipped = !self.game.white();
        self.guidance();
        cx.notify();
    }
    pub fn locked(&self) -> bool {
        self.done
            || self.thinking
            || !self.promotion.is_empty()
            || self.replay.is_some()
            || (self.page == Play && !self.game.white())
    }
    fn target(&self) -> &str {
        match self.page {
            Learn => &self.data.course[self.lesson].expected,
            Puzzles => self.data.tactics[self.puzzle]
                .hint_move(&self.game)
                .unwrap_or_default(),
            Openings => self.data.graph[&self.node].expected(&self.data.variations[self.line].id),
            _ => "",
        }
    }
    fn guidance(&mut self) {
        self.board.hint.clear();
        if self.done {
            return;
        }
        let tier = if self.page == Openings {
            self.hints.max(match self.mode {
                LearnLine => 2,
                Guided => 1,
                _ => 0,
            })
        } else {
            self.hints
        };
        if tier > 0 {
            let target = self.target();
            self.board.hint = target[..target.len().min(usize::from(tier) * 2)].to_string()
        }
    }
    pub fn hint(&mut self) {
        self.hints = (self.hints + 1).min(2);
        self.guidance()
    }
    pub fn input(&mut self, event: BoardInput, w: &mut Window, cx: &mut Context<Self>) {
        if self.locked() {
            return;
        }
        cx.notify();
        let m = match event {
            BoardInput::Move(m) => m,
            BoardInput::Select(s) => {
                w.focus(&self.root, cx);
                if self
                    .game
                    .at(&s)
                    .is_some_and(|p| p.is_uppercase() == self.game.white())
                {
                    if self.board.selected == s {
                        self.board.selected.clear()
                    } else {
                        self.board.selected = s
                    }
                    return;
                }
                if self.board.selected.is_empty() {
                    return;
                }
                format!("{}{s}", self.board.selected)
            }
        };
        self.board.selected.clear();
        self.note.clear();
        let mut next = self.game.clone();
        if next.play(&m).is_err() {
            if m.len() == 4 && self.game.legal().contains(&format!("{m}q")) {
                self.promotion = m;
            } else {
                self.note = self
                    .tr("That move is illegal.", "Nước đi không hợp lệ.")
                    .into()
            }
            return;
        }
        let mut event = None;
        match self.page {
            Learn => {
                let lesson = &self.data.course[self.lesson];
                if lesson.expected != m {
                    self.note = lesson.hint.get(self.progress.prefs.vi).into();
                    return;
                }
                self.progress.lessons.insert(lesson.id.clone(), 2);
                self.done = true;
            }
            Puzzles => {
                let puzzle = &self.data.tactics[self.puzzle];
                let result = puzzle.attempt(&self.game, &m).unwrap();
                if !matches!(result, Attempt::Continue(_)) {
                    let solved = matches!(result, Attempt::Solved(_));
                    self.progress.attempts += 1;
                    self.progress.solved += u64::from(solved);
                    event = Some((
                        "puzzle_attempts",
                        json!({"puzzle":puzzle.id,"version":self.data.version,"moves":next.moves,"solved":solved}),
                    ));
                }
                match result {
                    Attempt::Continue(g) => next = g,
                    Attempt::Solved(g) => {
                        self.done = true;
                        next = g
                    }
                    Attempt::Retry => {
                        self.note = self
                            .tr("Try another continuation.", "Thử phương án khác.")
                            .into();
                        self.store.write(&self.progress, event);
                        self.sync(cx);
                        return;
                    }
                }
            }
            Openings => {
                let node = &self.data.graph[&self.node];
                let vi = self.progress.prefs.vi;
                if self.target() != m {
                    if let Some(a) = node.accepted_alternatives.iter().find(|a| a.uci == m) {
                        self.note = a.feedback.get(vi).into();
                        return;
                    }
                    self.wrong = self.wrong.saturating_add(1);
                    self.hints = self.hints.max(self.wrong.saturating_sub(1).min(2));
                    self.note = node
                        .common_mistakes
                        .iter()
                        .find(|a| a.uci == m)
                        .map_or_else(
                            || self.tr("Look for another move.", "Tìm nước khác."),
                            |a| a.explanation.get(vi),
                        )
                        .into();
                    self.guidance();
                    return;
                }
                self.note = node.explanation.get(vi).into();
                let timestamp = now();
                let review = Record::record(
                    &self.node,
                    self.progress.reviews.get(&self.node),
                    self.wrong,
                    self.hints,
                    timestamp,
                );
                self.progress.reviews.insert(self.node.clone(), review);
                let random = (self.mode == Drill)
                    .then(|| f64::from(uuid::Uuid::new_v4().as_fields().0) / 4294967296.);
                let line = &self.data.variations[self.line];
                let reply = node.answer(&line.id, random, |id| {
                    self.progress
                        .reviews
                        .get(id)
                        .is_none_or(|r| !r.mastered() || r.due_at <= timestamp)
                });
                if let Some(r) = reply {
                    next.play(&r.uci).expect("validated opening reply");
                    if self.mode == Drill {
                        self.line = self
                            .data
                            .variations
                            .iter()
                            .position(|l| l.id == r.line_id)
                            .unwrap_or(self.line)
                    }
                }
                let follow = if self.mode == Review {
                    self.due.pop_front()
                } else {
                    reply.and_then(|r| r.next_node_id.clone())
                };
                if let Some(id) = follow {
                    self.node = id;
                    if self.mode == Review {
                        next = self.data.graph[&self.node].position().unwrap()
                    }
                } else {
                    self.done = true
                }
            }
            Play => {
                self.game = next;
                self.moved();
                if !self.finish(false, cx) {
                    self.think(cx)
                }
                return;
            }
            _ => return,
        }
        self.game = next;
        self.moved();
        self.store.write(&self.progress, event);
        if self.done {
            self.sync(cx)
        }
    }
    fn moved(&mut self) {
        self.board.last = self.game.moves.last().cloned().unwrap_or_default();
        self.board.sequence += 1;
        self.wrong = 0;
        self.hints = 0;
        self.guidance();
        if self.progress.prefs.sound
            && let Some(san) = self.game.san.last()
        {
            audio::feedback(san)
        }
    }
    pub fn finish(&mut self, resign: bool, cx: &mut Context<Self>) -> bool {
        let Some(score) = (if resign {
            Some("0-1")
        } else {
            self.game.result()
        }) else {
            return false;
        };
        if !self.done {
            self.search_id += 1;
            self.engine.cancel();
            self.thinking = false;
            self.done = true;
            self.score = score.into();
            self.progress.games += 1;
            self.store.write(
                &self.progress,
                Some((
                    "bot_games",
                    json!({"result":score,"pgn":self.game.pgn(score)}),
                )),
            );
            self.sync(cx);
        }
        true
    }
    pub fn think(&mut self, cx: &mut Context<Self>) {
        self.note.clear();
        self.thinking = true;
        self.search_id += 1;
        let id = self.search_id;
        let p = &self.progress.prefs;
        let reply = self
            .engine
            .request(self.game.moves.clone(), p.level, p.threads, p.hash);
        cx.spawn(async move |this, cx| {
            let reply = reply.recv().await;
            let _ = this.update(cx, |app, cx| {
                if id != app.search_id {
                    return;
                }
                app.thinking = false;
                if let Ok(Ok(a)) = reply
                    && app.game.play(&a.best).is_ok()
                {
                    app.analysis = format!("{}  ·  {}", a.score, a.pv);
                    app.moved();
                    app.finish(false, cx);
                } else {
                    app.note = app
                        .tr(
                            "Stockfish unavailable. Retry or start over.",
                            "Stockfish không phản hồi. Thử lại hoặc chơi ván mới.",
                        )
                        .into()
                }
                cx.notify();
            });
        })
        .detach();
        cx.notify();
    }
    pub fn show_line(&mut self, step: usize) {
        let p = &self.data.tactics[self.puzzle];
        let line = &p.lines[0];
        let mut g = Game::new(&p.fen).unwrap();
        let count = step.min(line.len());
        for m in line.iter().take(count) {
            g.play(m).unwrap()
        }
        self.game = g;
        self.replay = Some(count);
        self.board.clear();
        self.moved();
    }
    pub fn filtered(&self, cx: &App) -> Vec<usize> {
        let search = self.search.read(cx).value().trim().to_lowercase();
        let matches = |v: &str| v.to_lowercase().contains(&search);
        match self.page {
            Learn => self
                .data
                .course
                .iter()
                .enumerate()
                .filter(|(i, l)| {
                    [&l.title.en, &l.title.vi, &l.chapter.en, &l.chapter.vi]
                        .iter()
                        .any(|s| matches(s))
                        || search.parse::<usize>().ok() == Some(i + 1)
                })
                .map(|x| x.0)
                .collect(),
            Puzzles => self
                .data
                .tactics
                .iter()
                .enumerate()
                .filter(|(_, p)| {
                    (self.band == 0 || self.band == p.band() + 1)
                        && (self.topic == 0 || p.theme == ui::TOPICS[self.topic])
                        && [&p.title.en, &p.title.vi, &p.id, &p.theme]
                            .iter()
                            .any(|s| matches(s))
                })
                .map(|x| x.0)
                .collect(),
            Openings => self
                .data
                .variations
                .iter()
                .enumerate()
                .filter(|(i, l)| {
                    let o = self.data.family(*i);
                    [&o.name, &o.name_vi, &o.eco, &l.name.en, &l.name.vi]
                        .iter()
                        .any(|s| matches(s))
                        && (self.side == 0 || o.side == ["", "white", "black"][self.side])
                        && (self.strength == 0
                            || o.difficulty
                                == ["", "beginner", "intermediate", "advanced"][self.strength])
                        && self.percent(*i) >= self.mastery
                })
                .map(|x| x.0)
                .collect(),
            _ => vec![],
        }
    }
    pub fn percent(&self, i: usize) -> usize {
        let nodes = &self.data.variations[i].nodes;
        100 * nodes
            .iter()
            .filter(|id| self.progress.reviews.get(*id).is_some_and(|r| r.mastered()))
            .count()
            / nodes.len()
    }
    pub fn choose(&mut self, index: usize, w: &mut Window, cx: &mut Context<Self>) {
        match self.page {
            Learn => self.lesson = index,
            Puzzles => self.puzzle = index,
            Openings => self.line = index,
            _ => return,
        }
        if let Some(pos) = self.filtered(cx).iter().position(|item| *item == index) {
            self.offset = pos / 10 * 10;
        }
        self.drawer = false;
        w.focus(&self.root, cx);
        self.entry.update(cx, |s, cx| s.set_value("", w, cx));
        self.reset(cx);
    }
}

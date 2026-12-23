use anyhow::{Result, ensure};
use shakmaty::{
    CastlingMode, Chess, EnPassantMode, Position,
    fen::{Epd, Fen},
    san::SanPlus,
    uci::UciMove,
};

#[derive(Clone, Default)]
pub struct Game {
    pos: Chess,
    history: Vec<Chess>,
    pub moves: Vec<String>,
    pub san: Vec<String>,
}

impl Game {
    pub fn new(fen: &str) -> Result<Self> {
        let pos = fen.parse::<Fen>()?.into_position(CastlingMode::Standard)?;
        Ok(Self {
            pos,
            ..Self::default()
        })
    }
    pub fn fen(&self) -> String {
        Fen::from_position(&self.pos, EnPassantMode::Legal).to_string()
    }
    pub fn key(&self) -> String {
        Epd::from_position(&self.pos, EnPassantMode::Legal).to_string()
    }
    pub fn white(&self) -> bool {
        self.pos.turn().is_white()
    }
    pub fn check(&self) -> bool {
        self.pos.is_check()
    }
    pub fn at(&self, square: &str) -> Option<char> {
        self.pos
            .board()
            .piece_at(square.parse().ok()?)
            .map(|p| p.char())
    }
    pub fn legal(&self) -> Vec<String> {
        self.pos
            .legal_moves()
            .iter()
            .map(|&m| UciMove::from_move(m, CastlingMode::Standard).to_string())
            .collect()
    }
    pub fn play(&mut self, text: &str) -> Result<()> {
        let m = text.parse::<UciMove>()?.to_move(&self.pos)?;
        // Reject king-to-rook castling notation, omitted promotion suffixes, etc.
        ensure!(
            UciMove::from_move(m, CastlingMode::Standard).to_string() == text,
            "Invalid move"
        );
        self.history.push(self.pos.clone());
        self.san
            .push(SanPlus::from_move_and_play_unchecked(&mut self.pos, m).to_string());
        self.moves.push(text.to_owned());
        Ok(())
    }
    pub fn undo(&mut self) {
        if let Some(pos) = self.history.pop() {
            self.pos = pos;
            self.moves.pop();
            self.san.pop();
        }
    }
    pub fn mate(&self) -> bool {
        self.pos.is_checkmate()
    }
    pub fn result(&self) -> Option<&'static str> {
        if self.mate() {
            return Some(if self.white() { "0-1" } else { "1-0" });
        }
        if self.pos.is_stalemate()
            || self.pos.is_insufficient_material()
            || self.pos.halfmoves() >= 100
            || self.history.iter().filter(|p| **p == self.pos).count() >= 2
        {
            Some("1/2-1/2")
        } else {
            None
        }
    }
    pub fn notation(&self) -> String {
        let mut out = Vec::new();
        for (i, (pos, san)) in self.history.iter().zip(&self.san).enumerate() {
            let n = pos.fullmoves();
            if pos.turn().is_white() {
                out.push(format!("{n}."))
            } else if i == 0 {
                out.push(format!("{n}..."))
            }
            out.push(san.clone());
        }
        out.join(" ")
    }
    pub fn pgn(&self, score: &str) -> String {
        format!(
            "[Event \"Tempo Chess\"]\n[White \"Learner\"]\n[Black \"Stockfish\"]\n[Result \"{score}\"]\n\n{} {score}",
            self.notation()
        )
    }
}

#[test]
fn rules() {
    let mut g = Game::default();
    let fen = g.fen();
    assert!(g.play("e2e5").is_err());
    for m in ["e2e4", "e7e6", "e4e5", "d7d5", "e5d6"] {
        g.play(m).unwrap()
    }
    assert_eq!(g.at("d5"), None);
    for _ in 0..5 {
        g.undo()
    }
    assert_eq!(g.fen(), fen);
    for m in ["g1f3", "g8f6", "f3g1", "f6g8"].into_iter().cycle().take(8) {
        g.play(m).unwrap()
    }
    assert_eq!(g.result(), Some("1/2-1/2"));
    let mut g = Game::new("4k3/8/8/8/8/8/8/4K2R w K - 0 1").unwrap();
    g.play("e1g1").unwrap();
    assert_eq!(g.at("f1"), Some('R'));
    for piece in ['q', 'r', 'b', 'n'] {
        let mut g = Game::new("7k/P7/8/8/8/8/8/4K3 w - - 0 1").unwrap();
        assert!(g.play("a7a8").is_err());
        g.play(&format!("a7a8{piece}")).unwrap()
    }
    assert_eq!(
        Game::new("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")
            .unwrap()
            .result(),
        Some("1/2-1/2")
    );
}

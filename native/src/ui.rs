use super::*;
use gpui_component::input::Input;

pub const TOPICS: [&str; 9] = [
    "",
    "mate",
    "fork",
    "discoveredAttack",
    "promotion",
    "pin",
    "skewer",
    "hangingPiece",
    "deflection",
];
#[derive(Clone, Copy)]
struct Palette {
    paper: u32,
    panel: u32,
    ink: u32,
    muted: u32,
    edge: u32,
    active: u32,
    on_active: u32,
    soft: u32,
}
impl Palette {
    fn theme(dark: bool) -> Self {
        if dark {
            Self {
                paper: 0x111817,
                panel: 0x1b2524,
                ink: 0xf1f5f4,
                muted: 0xb0c3bd,
                edge: 0x344540,
                active: 0x7ce0b4,
                on_active: 0x0c3226,
                soft: 0x273b34,
            }
        } else {
            Self {
                paper: 0xf4f6f1,
                panel: 0xffffff,
                ink: 0x18392e,
                muted: 0x52665b,
                edge: 0xdde5db,
                active: 0x216b4c,
                on_active: 0xffffff,
                soft: 0xe1efe6,
            }
        }
    }
    fn card(self) -> Div {
        col()
            .bg(rgb(self.panel))
            .border_1()
            .border_color(rgb(self.edge))
            .rounded_xl()
            .p_4()
            .gap_3()
    }
    fn label(self, text: impl Into<String>) -> Div {
        div()
            .text_color(rgb(self.muted))
            .font_weight(FontWeight::SEMIBOLD)
            .text_size(px(13.))
            .child(text.into())
    }
    fn caption(self, id: impl Into<ElementId>, text: impl Into<String>) -> Stateful<Div> {
        let text = text.into();
        self.label(text.clone())
            .id(id)
            .role(Role::Label)
            .aria_value(text)
    }
}
fn row() -> Div {
    div().flex().items_center().gap_2()
}
fn col() -> Div {
    div().flex().flex_col().min_w_0()
}
// AccessKit exposes the text of a Label through its value on Windows. GPUI
// text without an accessibility node is otherwise absent from UI Automation.
fn readable(id: impl Into<ElementId>, text: impl Into<String>) -> Stateful<Div> {
    let text = text.into();
    div()
        .id(id)
        .role(Role::Label)
        .aria_value(text.clone())
        .child(text)
}
fn title(id: &'static str, text: impl Into<String>) -> Stateful<Div> {
    let text = text.into();
    div()
        .id(id)
        .role(Role::Heading)
        .aria_label(text.clone())
        .text_size(px(22.))
        .font_weight(FontWeight::BOLD)
        .child(text)
}
fn copy(id: &'static str, text: impl Into<String>) -> Stateful<Div> {
    readable(id, text)
        .font_family("Source Serif 4")
        .text_size(px(18.))
        .line_height(px(26.))
}
fn mono(id: impl Into<ElementId>, text: impl Into<String>) -> Stateful<Div> {
    readable(id, text)
        .font_family("JetBrains Mono")
        .text_size(px(14.))
}
const NAV: [Page; 6] = [Home, Learn, Puzzles, Openings, Play, Settings];

// GPUI uses logical client pixels. The work area already excludes the taskbar;
// leave room for the native frame as well, even on a 768p display at 200%.
pub fn window_sizes(area: Option<Size<Pixels>>) -> (Size<Pixels>, Size<Pixels>) {
    let mut initial = size(px(1300.), px(840.));
    if let Some(area) = area {
        initial.width = initial.width.min(area.width - px(24.));
        initial.height = initial.height.min(area.height - px(48.));
    }
    let minimum = size(px(480.), px(280.)).min(&initial);
    (initial, minimum)
}

const SHORT_HEIGHT: f32 = 488.;

// In short windows the controls move beside the board. In taller windows
// reserve space for the turn, orientation, move label and both rows of gaps.
fn board_side(available: f32, height: f32, coach: f32, stacked: bool) -> f32 {
    let side = if height < SHORT_HEIGHT {
        (available - 288.).min(height - 104.)
    } else if stacked {
        (available - 56.).min(height - 224.).min(640.)
    } else {
        (available - coach - 86.).min(height - 235.).min(840.)
    };
    (side / 8.).floor().max(1.) * 8.
}

#[cfg(test)]
#[::core::prelude::v1::test]
fn board_fits_logical_windows_at_common_windows_scales() {
    for (w, h) in [
        (1366., 768.),
        (1920., 1080.),
        (2560., 1440.),
        (3840., 2160.),
    ] {
        for scale in [1., 1.25, 1.5, 2.] {
            let work = size(px(w / scale), px(h / scale - 48.));
            let (initial, minimum) = window_sizes(Some(work));
            assert!(minimum.width <= initial.width && minimum.height <= initial.height);
            assert!(initial.width + px(24.) <= work.width);
            assert!(initial.height + px(48.) <= work.height);
            let width = f32::from(initial.width);
            let height = f32::from(initial.height);
            let available = width
                - if width >= 1440. {
                    266.
                } else if width >= 1200. {
                    240.
                } else {
                    0.
                };
            for panel in [280_f32, 330., 400.] {
                let coach = panel.min(available * 0.37).max(265.);
                let stacked = width < 940.;
                let side = board_side(available, height, coach, stacked);
                let (horizontal, vertical) = if height < SHORT_HEIGHT {
                    (288., 104.)
                } else if stacked {
                    (56., 224.)
                } else {
                    (coach + 86., 235.)
                };
                assert!(side >= 184. && side % 8. == 0.);
                assert!(side + horizontal <= available);
                assert!(side + vertical <= height);
            }
        }
    }
    assert_eq!(board_side(480., 280., 265., true), 176.);
    assert_eq!(board_side(480., 488., 265., true), 264.);
}

impl Tempo {
    fn coach(&self, cx: &Context<Self>) -> Div {
        let vi = self.progress.prefs.vi;
        let c = self.color();
        let mut pane = c.card().flex_none();
        match self.page {
            Learn => {
                let l = &self.data.course[self.lesson];
                pane = pane
                    .child(c.caption(
                        "lesson-index",
                        format!("{}  /  {:02} · 26", l.chapter.get(vi), self.lesson + 1),
                    ))
                    .child(title("lesson-title", l.title.get(vi)))
                    .child(copy(
                        "lesson-text",
                        if self.done {
                            l.why.get(vi)
                        } else {
                            l.text.get(vi)
                        },
                    ));
                if !self.done {
                    pane = pane.child(
                        readable("lesson-task", l.task.get(vi))
                            .rounded_md()
                            .p_3()
                            .bg(rgb(c.soft))
                            .font_weight(FontWeight::SEMIBOLD),
                    )
                }
            }
            Puzzles => {
                let p = &self.data.tactics[self.puzzle];
                pane = pane
                    .child(c.caption(
                        "puzzle-index",
                        format!(
                            "#{:04}   /   {}",
                            self.puzzle + 1,
                            if p.rating == 0 {
                                self.tr("Warm-up", "Khởi động").into()
                            } else {
                                p.rating.to_string()
                            }
                        ),
                    ))
                    .child(title(
                        "puzzle-title",
                        if self.hints > 0 || self.done || p.rating == 0 {
                            p.title.get(vi)
                        } else {
                            self.tr("Find the best line", "Tìm phương án tốt nhất")
                        },
                    ));
                if let Some(n) = self.replay {
                    let count = p.lines[0].len();
                    pane = pane
                        .child(
                            c.caption("replay-title", self.tr("Solution replay", "Xem lời giải")),
                        )
                        .child(
                            row()
                                .flex_wrap()
                                .child(
                                    self.button(cx, "back-step", "‹", false, move |a, _, _| {
                                        a.show_line(n.saturating_sub(1))
                                    })
                                    .aria_label(self.tr("Back one move", "Lùi một nước")),
                                )
                                .child(mono("replay-step", format!("{n} / {count}")))
                                .child(
                                    self.button(cx, "next-step", "›", false, move |a, _, _| {
                                        a.show_line(n + 1)
                                    })
                                    .aria_label(self.tr("Next move", "Nước tiếp theo")),
                                ),
                        );
                }
            }
            Openings => {
                let l = &self.data.variations[self.line];
                let o = self.data.family(self.line);
                let n = &self.data.graph[&self.node];
                pane = pane
                    .child(c.caption(
                        "line-info",
                        format!(
                            "{}  ·  {}%   /   {}",
                            o.eco,
                            self.percent(self.line),
                            l.name.get(vi)
                        ),
                    ))
                    .child(title(
                        "opening-title",
                        if vi { &o.name_vi } else { &o.name },
                    ));
                let mut modes = row().flex_wrap();
                for (i, m) in [LearnLine, Guided, Drill, Review].into_iter().enumerate() {
                    let names = if vi {
                        ["Học", "Gợi ý", "Luyện", "Ôn tập"]
                    } else {
                        ["Learn", "Guided", "Drill", "Review"]
                    };
                    modes = modes.child(self.button(
                        cx,
                        ("mode", i),
                        names[i],
                        self.mode == m,
                        move |a, _, cx| {
                            a.mode = m;
                            a.reset(cx)
                        },
                    ))
                }
                pane = pane.child(modes);
                if self.mode == LearnLine && !self.done {
                    pane = pane.child(copy("explanation", n.explanation.get(vi)))
                } else if self.note.is_empty() {
                    pane = pane.child(copy("summary", if vi { &o.summary_vi } else { &o.summary }))
                }
            }
            Play => {
                pane = pane
                    .child(c.caption("side", self.tr("PLAY AS WHITE", "CẦM QUÂN TRẮNG")))
                    .child(title("engine-title", "Stockfish 17.1"));
                let mut levels = row().flex_wrap();
                for (i, label) in (if vi {
                    ["Mới chơi", "Trung cấp", "Nâng cao"]
                } else {
                    ["Beginner", "Intermediate", "Advanced"]
                })
                .into_iter()
                .enumerate()
                {
                    levels = levels.child(self.button(
                        cx,
                        ("bot", i),
                        label,
                        self.progress.prefs.level == i,
                        move |a, w, cx| {
                            a.update_settings(w, cx, |p| p.level = i);
                            if a.thinking {
                                a.engine.cancel();
                                a.think(cx)
                            }
                        },
                    ))
                }
                pane = pane.child(levels);
                if self.thinking {
                    pane = pane.child(c.caption(
                        "thinking",
                        self.tr("Stockfish is thinking…", "Máy đang tính…"),
                    ))
                } else if !self.game.white() && !self.done {
                    pane = pane.child(self.button(
                        cx,
                        "retry-engine",
                        self.tr("Retry engine", "Thử lại"),
                        true,
                        |a, _, cx| a.think(cx),
                    ))
                }
            }
            _ => {}
        }
        if self.done {
            let result = if self.page == Play {
                format!("{}   {}", self.tr("Result", "Kết quả"), self.score)
            } else {
                self.tr("Complete", "Hoàn thành").to_owned()
            };
            pane = pane.child(
                div()
                    .id("result")
                    .role(Role::Status)
                    .aria_label(result.clone())
                    .text_color(rgb(c.active))
                    .font_weight(FontWeight::BOLD)
                    .child(result),
            )
        }
        if !self.note.is_empty() {
            pane = pane.child(
                div()
                    .id("note")
                    .role(Role::Status)
                    .aria_label(self.note.clone())
                    .bg(rgb(c.soft))
                    .rounded_md()
                    .p_3()
                    .child(self.note.clone()),
            )
        }
        if !self.promotion.is_empty() {
            let mut options = row().flex_wrap();
            for (i, piece) in ['q', 'r', 'b', 'n'].into_iter().enumerate() {
                let labels = if vi {
                    ["Hậu", "Xe", "Tượng", "Mã"]
                } else {
                    ["Queen", "Rook", "Bishop", "Knight"]
                };
                options = options.child(self.button(
                    cx,
                    ("promote", i),
                    labels[i],
                    false,
                    move |a, w, cx| {
                        let mut m = std::mem::take(&mut a.promotion);
                        m.push(piece);
                        a.input(BoardInput::Move(m), w, cx)
                    },
                ))
            }
            pane = pane
                .child(c.caption("promotion-title", self.tr("Promote to", "Phong cấp")))
                .child(options);
        } else if !self.locked() {
            pane = pane
                .child(c.caption(
                    "move-label",
                    self.tr("Your move  ·  Ctrl M", "Nước đi  ·  Ctrl M"),
                ))
                .child(
                    row()
                        .child(
                            self.field(&self.entry, self.tr("Your move", "Nước đi"), cx)
                                .flex_1(),
                        )
                        .child(self.button(
                            cx,
                            "move",
                            self.tr("Move", "Đi"),
                            true,
                            |a, w, cx| a.enter(w, cx),
                        )),
                );
            if self.page != Play {
                if self.hints > 0 {
                    let text = match self.page {
                        Learn => self.data.course[self.lesson].hint.get(vi),
                        Puzzles => self.data.tactics[self.puzzle].hint.get(vi),
                        _ => self.data.graph[&self.node].explanation.get(vi),
                    };
                    pane = pane.child(copy("hint-text", text))
                }
                if self.hints < 2 {
                    pane = pane.child(self.button(
                        cx,
                        "hint",
                        if self.hints == 0 {
                            self.tr("Show hint", "Gợi ý")
                        } else {
                            self.tr("Reveal move", "Xem nước đi")
                        },
                        false,
                        |a, _, _| a.hint(),
                    ))
                } else {
                    pane = pane.child(mono("hint-move", &self.board.hint))
                }
            }
        }
        if self.page == Puzzles && self.replay.is_none() {
            pane = pane.child(self.button(
                cx,
                "solution",
                self.tr("Replay solution", "Xem lời giải"),
                false,
                |a, _, _| a.show_line(0),
            ))
        }
        if self.page == Play && self.done && !self.analysis.is_empty() {
            let label = self.tr("Last engine search · Black", "Lần tính cuối · Đen");
            pane = pane
                .child(
                    c.label(label)
                        .id("last-search")
                        .role(Role::Status)
                        .aria_label(label),
                )
                .child(mono("analysis", &self.analysis));
        }
        if self.page == Play && !self.done && !self.game.moves.is_empty() {
            pane = pane.child(self.button(
                cx,
                "resign",
                self.tr("Resign", "Đầu hàng"),
                false,
                |a, _, cx| {
                    a.finish(true, cx);
                },
            ))
        }
        if !self.game.moves.is_empty() {
            pane = pane
                .child(c.caption("moves-title", self.tr("Moves", "Các nước đi")))
                .child(mono("moves", self.game.notation()))
        }
        let mut actions = row().flex_wrap().child(self.button(
            cx,
            "reset",
            if self.page == Play {
                self.tr("New game", "Ván mới")
            } else {
                self.tr("Retry", "Thử lại")
            },
            false,
            |a, _, cx| a.reset(cx),
        ));
        if self.page != Play {
            let n = match self.page {
                Learn => self.lesson,
                Puzzles => self.puzzle,
                _ => self.line,
            };
            let list = self.filtered(cx);
            let at = list.iter().position(|&v| v == n);
            if let Some(before) = at.and_then(|i| i.checked_sub(1)).map(|i| list[i]) {
                actions = actions.child(self.button(
                    cx,
                    "previous",
                    self.tr("Back", "Trước"),
                    false,
                    move |a, w, cx| a.choose(before, w, cx),
                ))
            }
            if let Some(&after) = at.and_then(|i| list.get(i + 1)) {
                actions = actions.child(self.button(
                    cx,
                    "next",
                    self.tr("Next", "Tiếp"),
                    self.done,
                    move |a, w, cx| a.choose(after, w, cx),
                ))
            } else if self.page == Learn && n == 25 {
                actions = actions.child(self.button(
                    cx,
                    "start-puzzles",
                    self.name(Puzzles),
                    true,
                    |a, w, cx| a.navigate(Puzzles, w, cx),
                ))
            }
        }
        pane.child(actions)
    }
    fn workspace(&self, width: f32, height: f32, cx: &Context<Self>) -> Div {
        let c = self.color();
        let has_list = self.page != Play;
        let show_list = has_list && ((width >= 1200. && !self.compact) || self.drawer);
        let vertical = width < 940.;
        let short = height < SHORT_HEIGHT;
        let list_width = if width >= 1440. { 250. } else { 224. };
        let available = width - if show_list { list_width + 16. } else { 0. };
        let coach = (self.progress.prefs.panel as f32)
            .min(available * 0.37)
            .max(265.);
        let side = board_side(available, height, coach, vertical);
        let mut content = row()
            .items_start()
            .w_full()
            .min_h_0()
            .flex_1()
            .p_4()
            .gap_4()
            .when(short, |r| r.p_2().gap_2());
        if show_list {
            if width < 1200. {
                return col()
                    .w_full()
                    .flex_1()
                    .min_h_0()
                    .p_4()
                    .gap_2()
                    .child(self.button(
                        cx,
                        "close-list",
                        self.tr("Back to board", "Quay lại bàn cờ"),
                        true,
                        Self::close_library,
                    ))
                    .child(
                        self.keyboard
                            .library
                            .wrap(col().id("drawer").flex_1().min_h_0())
                            .child(self.library(cx)),
                    );
            }
            content = content.child(
                self.keyboard
                    .library
                    .wrap(col().id("library").w(px(list_width)).h_full())
                    .flex_none()
                    .pr_1()
                    .child(self.library(cx)),
            );
        }
        let turn = match (self.game.white(), self.game.check(), self.game.mate()) {
            (_, _, true) => self.tr("Checkmate", "Chiếu hết"),
            (true, true, _) => self.tr("White in check", "Trắng bị chiếu"),
            (false, true, _) => self.tr("Black in check", "Đen bị chiếu"),
            (true, _, _) => self.tr("White to move", "Trắng đi"),
            _ => self.tr("Black to move", "Đen đi"),
        };
        let controls = row()
            .w_full()
            .flex_none()
            .flex_wrap()
            .justify_between()
            .child(
                div()
                    .id("turn")
                    .role(Role::Status)
                    .aria_label(turn)
                    .font_weight(FontWeight::SEMIBOLD)
                    .child(turn),
            )
            .child(
                row()
                    .child(
                        self.button(cx, "flip", self.tr("Flip", "Xoay"), false, |a, _, _| {
                            a.board.flipped = !a.board.flipped;
                            a.board.sequence = 0
                        }),
                    )
                    .when(has_list, |r| {
                        r.child(self.button(
                            cx,
                            "browse",
                            if show_list {
                                self.tr("Hide list", "Ẩn danh sách")
                            } else {
                                self.tr("Browse", "Danh sách")
                            },
                            false,
                            move |a, w, cx| {
                                a.compact = show_list;
                                a.drawer = !show_list && width < 1200.;
                                w.focus(
                                    if a.drawer {
                                        &a.close_focus
                                    } else {
                                        &a.browse_focus
                                    },
                                    cx,
                                );
                            },
                        ))
                    }),
            );
        let grid = self.board.render(
            &self.game,
            side,
            if self.locked() {
                board::Interaction::ReadOnly
            } else {
                board::Interaction::Playable
            },
            self.progress.prefs.vi,
            cx,
            Self::input,
        );
        let facing = if self.board.flipped {
            self.tr("Black", "Đen")
        } else {
            self.tr("White", "Trắng")
        };
        let details = row()
            .flex_none()
            .w_full()
            .justify_between()
            .child(
                c.label(facing)
                    .id("orientation")
                    .role(Role::Status)
                    .aria_label(facing),
            )
            .when_some(self.game.san.last(), |d, san| {
                d.child(mono("last-move", san))
            });
        if short {
            // The grid stays visible while the learner scrolls the instructions.
            return content.items_center().justify_center().child(grid).child(
                self.keyboard
                    .body
                    .wrap(col().id("short-coach").flex_1().max_w(px(640.)).h_full())
                    .gap_2()
                    .child(controls)
                    .child(details)
                    .child(self.coach(cx)),
            );
        }
        let board = col()
            .flex_none()
            .gap_3()
            .items_center()
            .w(px(side.max(332.)))
            .child(controls)
            .child(grid)
            .child(details);
        if vertical {
            return col().flex_1().min_h_0().child(
                self.keyboard
                    .body
                    .wrap(col().size_full().id("stack"))
                    .items_center()
                    .p_3()
                    .gap_3()
                    .child(board)
                    .child(self.coach(cx).w(px((width - 56.).min(640.)))),
            );
        }
        content
            .child(
                col()
                    .flex_1()
                    .h_full()
                    .items_center()
                    .justify_center()
                    .child(board),
            )
            .child(
                div()
                    .id("grip")
                    .w(px(6.))
                    .h_full()
                    .cursor_col_resize()
                    .rounded_md()
                    .hover(move |s| s.bg(rgb(c.edge)))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|a, _, _, _| a.pane_drag = true),
                    ),
            )
            .child(
                self.keyboard
                    .body
                    .wrap(col().id("coach").flex_none().w(px(coach)).h_full())
                    .child(self.coach(cx)),
            )
    }
}

impl Render for Tempo {
    fn render(&mut self, w: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.keyboard.begin_frame(w, cx);
        let size = w.viewport_size();
        let width = f32::from(size.width);
        let height = f32::from(size.height);
        let c = self.color();
        let body = if matches!(self.page, Home | Settings) {
            col().flex_1().min_h_0().w_full().child(
                self.keyboard
                    .body
                    .wrap(
                        col()
                            .id(if self.page == Home { "home" } else { "prefs" })
                            .size_full(),
                    )
                    .items_center()
                    .child(if self.page == Home {
                        self.home(width, height, cx)
                    } else {
                        self.settings(cx)
                    }),
            )
        } else {
            self.workspace(width, height, cx)
        };
        self.keyboard.finish_frame();
        let status = if !self.problem.is_empty() {
            self.problem.as_str()
        } else if self.busy {
            self.tr("Connecting…", "Đang kết nối…")
        } else if !self.status.is_empty() {
            &self.status
        } else {
            self.tr("Saved on this device", "Đã lưu trên máy")
        };
        col()
            .id("tempo")
            .track_focus(&self.root)
            .size_full()
            .overflow_hidden()
            .font_family("Inter")
            .text_size(px(16.))
            .text_color(rgb(c.ink))
            .bg(rgb(c.paper))
            .capture_key_down(cx.listener(Self::key))
            .on_mouse_move(cx.listener(move |app, e: &MouseMoveEvent, _, cx| {
                if app.pane_drag {
                    app.progress.prefs.panel =
                        (width - f32::from(e.position.x) - 24.).clamp(280., 400.) as usize;
                    cx.notify()
                }
            }))
            .on_mouse_up(
                MouseButton::Left,
                cx.listener(|app, _, _, _| {
                    if app.pane_drag {
                        app.pane_drag = false;
                        app.store.write(&app.progress, None)
                    }
                }),
            )
            .child(self.header(width, height < SHORT_HEIGHT, cx))
            .child(body)
            .child(
                row()
                    .flex_none()
                    .w_full()
                    .px_4()
                    .py_2()
                    .when(height < SHORT_HEIGHT, |d| d.py_1())
                    .bg(rgb(c.panel))
                    .border_t_1()
                    .border_color(rgb(c.edge))
                    .justify_between()
                    .child(
                        c.label(status)
                            .id("status")
                            .role(Role::Status)
                            .aria_label(status.to_owned()),
                    )
                    .child(c.caption(
                        "account-status",
                        if self.session.is_some() {
                            self.tr("Signed in", "Đã đăng nhập")
                        } else {
                            self.tr("Guest", "Khách")
                        },
                    )),
            )
    }
}

impl Tempo {
    fn color(&self) -> Palette {
        Palette::theme(self.progress.prefs.dark)
    }
    fn name(&self, page: Page) -> &'static str {
        match page {
            Home => self.tr("Home", "Trang chủ"),
            Learn => self.tr("Learn", "Bài học"),
            Puzzles => self.tr("Puzzles", "Bài tập"),
            Openings => self.tr("Openings", "Khai cuộc"),
            Play => self.tr("Play", "Đấu máy"),
            Settings => self.tr("Settings", "Cài đặt"),
        }
    }
    fn field(&self, input: &Entity<InputState>, label: &'static str, cx: &Context<Self>) -> Div {
        let focus = input.read(cx).focus_handle(cx);
        div()
            .relative()
            .min_w_0()
            .flex_none()
            .child(
                Input::new(input)
                    .aria_label(label)
                    .cleanable(input == &self.search),
            )
            .children(self.keyboard.marker(&focus))
    }
    fn button(
        &self,
        cx: &Context<Self>,
        id: impl Into<ElementId>,
        label: impl Into<String>,
        active: bool,
        action: impl Fn(&mut Self, &mut Window, &mut Context<Self>) + 'static,
    ) -> Stateful<Div> {
        let c = self.color();
        let text = label.into();
        let id = id.into();
        let focus = if id == ElementId::from("browse") {
            self.browse_focus.clone()
        } else if id == ElementId::from("close-list") {
            self.close_focus.clone()
        } else {
            self.keyboard.button(&id, cx)
        };
        row()
            .id(id)
            .relative()
            .track_focus(&focus)
            .role(Role::Button)
            .aria_label(text.clone())
            .min_h(px(44.))
            .px_3()
            .py_2()
            .flex_none()
            .rounded_md()
            .justify_center()
            .text_size(px(14.))
            .font_weight(FontWeight::SEMIBOLD)
            .cursor_pointer()
            .bg(rgb(if active { c.active } else { c.panel }))
            .text_color(rgb(if active { c.on_active } else { c.ink }))
            .border_1()
            .border_color(rgb(if active { c.active } else { c.edge }))
            .hover(move |s| {
                s.bg(rgb(if active { c.active } else { c.soft }))
                    .border_color(rgb(if active { c.on_active } else { c.active }))
            })
            .active(|s| s.opacity(0.80))
            .focus_visible(move |s| {
                s.border_2()
                    .border_color(rgb(if active { c.on_active } else { c.ink }))
            })
            .child(div().min_w_0().whitespace_normal().child(text))
            .children(self.keyboard.marker(&focus))
            .on_click(cx.listener(move |app, _, w, cx| {
                action(app, w, cx);
                cx.notify()
            }))
    }
    fn header(&self, width: f32, short: bool, cx: &Context<Self>) -> Div {
        let c = self.color();
        let small = width < 860.;
        let mut nav = row().flex_wrap().gap_1().min_w_0();
        for (i, page) in NAV.into_iter().enumerate() {
            nav = nav.child(
                self.button(
                    cx,
                    ("nav", i),
                    self.name(page),
                    page == self.page,
                    move |a, w, cx| {
                        if a.page != page {
                            a.navigate(page, w, cx)
                        }
                    },
                )
                .when(!small, |d| d.px_4())
                .when(small, |d| {
                    d.w(px(((width - 36.) / 6.).floor()))
                        .px_1()
                        .when(width < 560., |d| d.px_0().text_size(px(12.5)))
                }),
            );
        }
        row()
            .flex_none()
            .flex_wrap()
            .bg(rgb(c.panel))
            .border_b_1()
            .border_color(rgb(c.edge))
            .px_4()
            .py_2()
            .when(small, |d| d.px_2())
            .when(short, |d| d.py_1())
            .justify_between()
            .when(!small, |d| {
                d.child(
                    row()
                        .child(
                            div()
                                .rounded_lg()
                                .size(px(34.))
                                .flex()
                                .items_center()
                                .justify_center()
                                .bg(rgb(c.active))
                                .text_color(rgb(c.on_active))
                                .font_weight(FontWeight::BOLD)
                                .text_xl()
                                .child("T"),
                        )
                        .child(title("brand", "Tempo")),
                )
            })
            .child(nav)
            .when(width > 990., |d| {
                d.child(self.button(
                    cx,
                    "locale",
                    self.tr("EN  /  VI", "VI  /  EN"),
                    false,
                    |a, w, cx| a.update_settings(w, cx, |p| p.vi = !p.vi),
                ))
            })
    }
    fn home(&self, width: f32, height: f32, cx: &Context<Self>) -> Div {
        let c = self.color();
        let compact = height < 560.;
        let p = &self.progress;
        let vi = p.prefs.vi;
        let n = p.lessons.values().filter(|&&s| s >= 2).count();
        let due = p.reviews.values().filter(|r| r.due_at <= now()).count();
        let l = &self.data.course[self.lesson];
        let mut stats = row().flex_wrap().gap_3();
        for (i, (label, value)) in [
            (self.name(Learn), format!("{n} / 26")),
            (
                self.tr("Solved / attempts", "Đúng / lượt thử"),
                format!("{} / {}", p.solved, p.attempts),
            ),
            (self.tr("Reviews due", "Đến hạn ôn"), due.to_string()),
            (self.tr("Games played", "Ván đã chơi"), p.games.to_string()),
        ]
        .into_iter()
        .enumerate()
        {
            stats = stats.child(
                c.card()
                    .id(("stat", i))
                    .role(Role::Label)
                    .aria_value(format!("{label}: {value}"))
                    .min_w(px(170.))
                    .flex_1()
                    .child(c.label(label))
                    .child(
                        div()
                            .text_size(px(22.))
                            .font_weight(FontWeight::BOLD)
                            .child(value),
                    ),
            )
        }
        let resume = col()
            .flex_1()
            .gap_3()
            .when(compact, |d| d.gap_2())
            .child(
                readable(
                    "resume-index",
                    format!("{}   /   {:02} · 26", l.chapter.get(vi), self.lesson + 1),
                )
                .text_color(rgb(0xa4e3c5))
                .font_weight(FontWeight::SEMIBOLD),
            )
            .child(
                title("resume-title", l.title.get(vi)).text_size(px(if compact {
                    22.
                } else {
                    32.
                })),
            )
            .when(!compact, |d| d.child(copy("resume-task", l.task.get(vi))))
            .child(
                div()
                    .w_full()
                    .h(px(5.))
                    .rounded_full()
                    .bg(rgb(0x44675a))
                    .child(
                        div()
                            .w(relative(n as f32 / 26.))
                            .h_full()
                            .rounded_full()
                            .bg(rgb(0x8bd9af)),
                    ),
            )
            .child(row().child(self.button(
                cx,
                "resume",
                self.tr("Continue lesson", "Tiếp tục học"),
                false,
                |a, w, cx| a.navigate(Learn, w, cx),
            )));
        let hero = row()
            .flex_none()
            .rounded_xl()
            .p_6()
            .when(compact, |d| d.p_3())
            .gap_6()
            .bg(rgb(0x164533))
            .text_color(rgb(0xffffff))
            .child(resume)
            .when(!compact && width >= 760., |d| {
                d.child(self.board.render(
                    &Game::new(&l.fen).unwrap(),
                    if width < 990. { 224. } else { 272. },
                    board::Interaction::Preview,
                    vi,
                    cx,
                    Self::input,
                ))
            });
        let mut actions = row().flex_wrap().gap_3();
        for (i, (page, text)) in [
            (
                Puzzles,
                self.tr("1,003 positions · 8 themes", "1.003 thế cờ · 8 chủ đề"),
            ),
            (
                Openings,
                self.tr("15 openings · 45 variations", "15 khai cuộc · 45 biến"),
            ),
            (
                Play,
                self.tr("Stockfish 17.1 · 3 levels", "Stockfish 17.1 · 3 cấp độ"),
            ),
        ]
        .into_iter()
        .enumerate()
        {
            actions = actions.child(
                c.card()
                    .min_w(px(210.))
                    .flex_1()
                    .child(c.caption(("activity-info", i), text))
                    .child(self.button(
                        cx,
                        ("activity", i),
                        self.name(page),
                        false,
                        move |a, w, cx| a.navigate(page, w, cx),
                    )),
            )
        }
        col()
            .gap_4()
            .w_full()
            .max_w(px(1040.))
            .p_5()
            .when(compact, |d| d.p_2())
            .when(!compact, |d| {
                d.child(title(
                    "home-title",
                    self.tr("Your training", "Luyện tập của bạn"),
                ))
            })
            .child(hero)
            .child(stats)
            .child(actions)
            .when(!self.recent.is_empty(), |d| {
                d.child(self.recent_activity(cx))
            })
    }
    fn recent_activity(&self, cx: &Context<Self>) -> Div {
        let c = self.color();
        let mut card = c.card().child(title(
            "recent-title",
            self.tr("Recent training", "Luyện tập gần đây"),
        ));
        for (index, item) in self.recent.iter().enumerate() {
            let line = row()
                .flex_wrap()
                .justify_between()
                .border_t_1()
                .border_color(rgb(c.edge))
                .pt_2();
            let entry =
                match item {
                    storage::Activity::Game { result, pgn } => {
                        let pgn = pgn.clone();
                        line.child(
                            col()
                                .gap_1()
                                .flex_1()
                                .min_w(px(170.))
                                .child(c.caption(
                                    ("recent-item", index),
                                    format!("Stockfish  ·  {result}"),
                                ))
                                .child(mono(
                                    ("recent-moves", index),
                                    pgn.lines()
                                        .last()
                                        .unwrap_or_default()
                                        .chars()
                                        .take(56)
                                        .collect::<String>(),
                                )),
                        )
                        .child(self.button(
                            cx,
                            ("copy-game", index),
                            self.tr("Copy PGN", "Sao chép PGN"),
                            false,
                            move |app, _, cx| {
                                cx.write_to_clipboard(ClipboardItem::new_string(pgn.clone()));
                                app.status = app.tr("Game copied", "Đã sao chép ván cờ").into();
                            },
                        ))
                    }
                    storage::Activity::Puzzle {
                        puzzle,
                        solved,
                        moves,
                    } => {
                        let Some((i, puzzle)) = self
                            .data
                            .tactics
                            .iter()
                            .enumerate()
                            .find(|(_, p)| &p.id == puzzle)
                        else {
                            continue;
                        };
                        let status = if *solved {
                            self.tr("Solved", "Đã giải")
                        } else {
                            self.tr("Attempt", "Lượt thử")
                        };
                        line.child(
                            col()
                                .gap_1()
                                .flex_1()
                                .min_w(px(170.))
                                .child(c.caption(
                                    ("recent-item", index),
                                    format!(
                                        "{}  ·  {status}",
                                        puzzle.title.get(self.progress.prefs.vi)
                                    ),
                                ))
                                .child(mono(("recent-moves", index), moves.join(" "))),
                        )
                        .child(self.button(
                            cx,
                            ("revisit", index),
                            self.tr("Practice again", "Luyện lại"),
                            false,
                            move |a, w, cx| {
                                a.band = 0;
                                a.topic = 0;
                                a.puzzle = i;
                                a.navigate(Puzzles, w, cx);
                                a.offset = i / 10 * 10;
                            },
                        ))
                    }
                };
            card = card.child(entry);
        }
        card
    }
    fn library(&self, cx: &Context<Self>) -> Div {
        let c = self.color();
        let vi = self.progress.prefs.vi;
        let filtered = self.filtered(cx);
        let len = filtered.len();
        let offset = self.offset.min(len.saturating_sub(1) / 10 * 10);
        let mut top = col()
            .gap_2()
            .child(c.caption(
                "search-label",
                self.tr("Search  ·  Ctrl K", "Tìm kiếm  ·  Ctrl K"),
            ))
            .child(self.field(&self.search, self.tr("Search", "Tìm kiếm"), cx));
        if self.page == Puzzles {
            let bands = if vi {
                [
                    "Mọi mức",
                    "Khởi động",
                    "Nhập môn",
                    "Dễ",
                    "Trung bình",
                    "Khó",
                    "Chuyên gia",
                ]
            } else {
                [
                    "All levels",
                    "Warm-ups",
                    "Beginner",
                    "Easy",
                    "Intermediate",
                    "Advanced",
                    "Expert",
                ]
            };
            let topics = if vi {
                [
                    "Mọi chủ đề",
                    "Chiếu hết",
                    "Đòn đôi",
                    "Đòn mở",
                    "Phong cấp",
                    "Ghim",
                    "Xiên",
                    "Quân treo",
                    "Đánh lạc hướng",
                ]
            } else {
                [
                    "All themes",
                    "Checkmate",
                    "Fork",
                    "Discovery",
                    "Promotion",
                    "Pin",
                    "Skewer",
                    "Hanging piece",
                    "Deflection",
                ]
            };
            top = top.child(
                row()
                    .flex_wrap()
                    .child(
                        self.button(cx, "band", bands[self.band], self.band != 0, |a, _, _| {
                            a.band = (a.band + 1) % 7;
                            a.offset = 0
                        }),
                    )
                    .child(self.button(
                        cx,
                        "topic",
                        topics[self.topic],
                        self.topic != 0,
                        |a, _, _| {
                            a.topic = (a.topic + 1) % 9;
                            a.offset = 0
                        },
                    )),
            );
        }
        if self.page == Openings {
            let side = if vi {
                ["Cả hai", "Trắng", "Đen"]
            } else {
                ["Both sides", "White", "Black"]
            };
            let level = if vi {
                ["Mọi mức", "Dễ", "Vừa", "Khó"]
            } else {
                ["All levels", "Beginner", "Intermediate", "Advanced"]
            };
            top = top.child(
                row()
                    .flex_wrap()
                    .child(
                        self.button(cx, "side", side[self.side], self.side > 0, |a, _, _| {
                            a.side = (a.side + 1) % 3;
                            a.offset = 0
                        }),
                    )
                    .child(self.button(
                        cx,
                        "level",
                        level[self.strength],
                        self.strength > 0,
                        |a, _, _| {
                            a.strength = (a.strength + 1) % 4;
                            a.offset = 0
                        },
                    ))
                    .child(self.button(
                        cx,
                        "mastery",
                        format!("≥ {}%", self.mastery),
                        self.mastery > 0,
                        |a, _, _| {
                            a.mastery = (a.mastery + 25) % 125;
                            a.offset = 0
                        },
                    )),
            );
        }
        let mut list = col().gap_2();
        let mut group = String::new();
        let lessons = self.page == Learn;
        let searching = !self.search.read(cx).value().trim().is_empty();
        let page_items = if lessons {
            &filtered[..]
        } else {
            &filtered[offset..len.min(offset + 10)]
        };
        for &i in page_items {
            let (heading, label, chosen) = match self.page {
                Learn => {
                    let l = &self.data.course[i];
                    let check = if self.progress.lessons.get(&l.id) == Some(&2) {
                        "✓ "
                    } else {
                        ""
                    };
                    (
                        l.chapter.get(vi).to_owned(),
                        format!("{:02}  {check}{}", i + 1, l.title.get(vi)),
                        i == self.lesson,
                    )
                }
                Puzzles => {
                    let p = &self.data.tactics[i];
                    (
                        String::new(),
                        format!(
                            "{}   {}",
                            if p.rating == 0 {
                                format!("0{}", i + 1)
                            } else {
                                p.rating.to_string()
                            },
                            p.title.get(vi)
                        ),
                        i == self.puzzle,
                    )
                }
                _ => {
                    let l = &self.data.variations[i];
                    let o = self.data.family(i);
                    (
                        if vi {
                            o.name_vi.clone()
                        } else {
                            o.name.clone()
                        },
                        format!("{}  ·  {}%", l.name.get(vi), self.percent(i)),
                        i == self.line,
                    )
                }
            };
            if heading != group {
                if lessons && !searching {
                    let key = self.data.course[i].chapter.en.clone();
                    let expanded = !self.collapsed.contains(&key);
                    let arrow = if expanded { "−" } else { "+" };
                    // GPUI 0.3 only dispatches the Invoke action on Windows. Name
                    // the action so Narrator can both identify and activate it.
                    let action = if expanded {
                        self.tr("Collapse", "Thu gọn")
                    } else {
                        self.tr("Expand", "Mở rộng")
                    };
                    list = list.child(
                        self.button(
                            cx,
                            ("chapter", i),
                            format!("{arrow}  {heading}"),
                            false,
                            move |a, _, _| {
                                if !a.collapsed.remove(&key) {
                                    a.collapsed.insert(key.clone());
                                }
                            },
                        )
                        .aria_label(format!("{action} {heading}"))
                        .w_full()
                        .justify_start()
                        .bg(rgb(c.soft))
                        .mt_2(),
                    );
                } else {
                    list = list.child(c.caption(("group", i), heading.clone()).mt_2());
                }
                group = heading
            }
            if lessons && !searching && self.collapsed.contains(&self.data.course[i].chapter.en) {
                continue;
            }
            list = list.child(
                self.button(cx, ("item", i), label, chosen, move |a, w, cx| {
                    a.choose(i, w, cx)
                })
                .w_full()
                .justify_start(),
            );
        }
        if len == 0 {
            list = list.child(c.caption(
                "no-results",
                self.tr("No matches. Clear a filter.", "Không tìm thấy. Xóa bộ lọc."),
            ))
        }
        if lessons {
            return top.child(list);
        }
        top.child(
            row()
                .justify_between()
                .child(
                    self.button(cx, "prev-page", "‹", false, |a, _, _| {
                        a.offset = a.offset.saturating_sub(10)
                    })
                    .aria_label(self.tr("Previous page", "Trang trước"))
                    .min_w(px(44.)),
                )
                .child(mono(
                    "page-index",
                    format!("{} / {}", offset / 10 + 1, len.div_ceil(10).max(1)),
                ))
                .child(
                    self.button(cx, "next-page", "›", false, move |a, _, _| {
                        if offset + 10 < len {
                            a.offset = offset + 10
                        }
                    })
                    .aria_label(self.tr("Next page", "Trang sau"))
                    .min_w(px(44.)),
                ),
        )
        .child(list)
    }
    fn settings(&self, cx: &Context<Self>) -> Div {
        let c = self.color();
        let p = &self.progress.prefs;
        let vi = p.vi;
        let mut prefs = c.card().child(title(
            "appearance",
            self.tr("Appearance & board", "Giao diện và bàn cờ"),
        ));
        let mut switches = row().flex_wrap();
        macro_rules! toggle {
            ($id:literal,$field:ident,$en:literal,$vi:literal) => {
                switches = switches.child(
                    self.button(cx, $id, self.tr($en, $vi), p.$field, |a, w, cx| {
                        a.update_settings(w, cx, |p| p.$field = !p.$field)
                    })
                    .role(Role::Switch)
                    .aria_toggled(if p.$field {
                        Toggled::True
                    } else {
                        Toggled::False
                    }),
                );
            };
        }
        toggle!("lang", vi, "Tiếng Việt", "Tiếng Việt");
        toggle!("night", dark, "Dark theme", "Giao diện tối");
        toggle!("coords", labels, "Coordinates", "Tọa độ");
        toggle!("targets", dots, "Legal moves", "Nước hợp lệ");
        toggle!("sound", sound, "Move sounds", "Âm thanh");
        toggle!("motion", motion, "Animations", "Chuyển động");
        toggle!("pieces", symbols, "Letter pieces", "Quân dạng chữ");
        prefs = prefs
            .child(switches)
            .child(c.caption("palette", self.tr("Board color", "Màu bàn cờ")));
        let mut themes = row().flex_wrap();
        for (i, name) in (if vi {
            ["Xanh lá", "Gỗ", "Đêm", "Xám", "Tương phản"]
        } else {
            ["Classic", "Walnut", "Midnight", "Slate", "High contrast"]
        })
        .into_iter()
        .enumerate()
        {
            themes = themes.child(
                self.button(cx, ("theme", i), name, p.theme == i, move |a, w, cx| {
                    a.update_settings(w, cx, |p| p.theme = i)
                })
                .child(div().size(px(16.)).rounded_sm().bg(rgb(board::COLORS[i].1))),
            )
        }
        let engine = c
            .card()
            .child(title("engine-title", "Stockfish 17.1"))
            .child(
                row()
                    .flex_wrap()
                    .child(self.button(
                        cx,
                        "threads",
                        format!("{}: {}", self.tr("Threads", "Luồng"), p.threads),
                        false,
                        |a, w, cx| a.update_settings(w, cx, |p| p.threads = p.threads % 4 + 1),
                    ))
                    .child(self.button(
                        cx,
                        "hash",
                        format!("Hash: {} MiB", p.hash),
                        false,
                        |a, w, cx| {
                            a.update_settings(w, cx, |p| {
                                p.hash = if p.hash >= 128 { 8 } else { p.hash * 2 }
                            })
                        },
                    )),
            );
        let mut account = c.card().child(title(
            "account-title",
            self.tr("Account & data", "Tài khoản và dữ liệu"),
        ));
        if self.cloud.is_none() {
            account = account.child(c.caption(
                "offline",
                self.tr(
                    "Guest profile · Cloud accounts are disabled in this build.",
                    "Chế độ khách · Bản này chưa cấu hình đồng bộ.",
                ),
            ))
        } else if self.session.is_some() {
            account = account.child(
                row()
                    .flex_wrap()
                    .child(self.button(
                        cx,
                        "sync",
                        self.tr("Sync now", "Đồng bộ"),
                        true,
                        |a, _, cx| a.sync(cx),
                    ))
                    .child(self.button(
                        cx,
                        "out",
                        self.tr("Sign out", "Đăng xuất"),
                        false,
                        |a, w, cx| a.account("out", w, cx),
                    )),
            )
        } else {
            account = account
                .child(c.label("Email"))
                .child(self.field(&self.email, "Email", cx))
                .child(c.label(self.tr("Password", "Mật khẩu")))
                .child(self.field(&self.password, self.tr("Password", "Mật khẩu"), cx))
                .child(
                    row()
                        .flex_wrap()
                        .child(self.button(
                            cx,
                            "login",
                            self.tr("Sign in", "Đăng nhập"),
                            true,
                            |a, w, cx| a.account("login", w, cx),
                        ))
                        .child(self.button(
                            cx,
                            "signup",
                            self.tr("Create account", "Tạo tài khoản"),
                            false,
                            |a, w, cx| a.account("signup", w, cx),
                        ))
                        .child(self.button(
                            cx,
                            "resume-account",
                            self.tr("Reconnect", "Kết nối lại"),
                            false,
                            |a, w, cx| a.account("resume", w, cx),
                        )),
                )
        }
        if self.session.is_none() {
            let help = self.tr(
                "Backups include only guest progress. Import a Tempo JSON export or restore a guest backup.",
                "Bản sao chỉ chứa tiến độ khách. Nhập tệp JSON từ Tempo hoặc khôi phục bản sao lưu khách.",
            );
            let backup = self.button(
                cx,
                "backup",
                self.tr("Back up guest data", "Sao lưu dữ liệu khách"),
                false,
                |a, w, cx| a.transfer(true, w, cx),
            );
            let restore = self.button(
                cx,
                "restore",
                self.tr("Import guest data", "Nhập dữ liệu khách"),
                false,
                |a, w, cx| a.transfer(false, w, cx),
            );
            account = account
                .child(c.caption("backup-help", help))
                .child(row().flex_wrap().child(backup).child(restore));
        }
        let shortcuts = c.card().child(title("keys-title", self.tr("Keyboard shortcuts", "Phím tắt")))
            .child(c.caption("keys-navigation", self.tr("Ctrl 1–6: pages   ·   Ctrl K: search   ·   Ctrl M: enter move   ·   Ctrl F: flip", "Ctrl 1–6: chuyển trang   ·   Ctrl K: tìm   ·   Ctrl M: nhập nước   ·   Ctrl F: xoay")))
            .child(c.caption("keys-layout", self.tr("Ctrl [ / ]: resize coach   ·   Tab: focus next   ·   Esc: close", "Ctrl [ / ]: chỉnh khung hướng dẫn   ·   Tab: chọn mục sau   ·   Esc: đóng")));
        let about = c.card().child(title("about-title", format!("Tempo Chess {}", env!("CARGO_PKG_VERSION"))))
            .child(c.caption("credits", "GPL-3.0-or-later   ·   Stockfish 17.1   ·   Lichess CC0   ·   Cburnett   ·   OFL"))
            .child(c.caption("licenses", self.tr("See the licenses folder in your installation for credits and source information.", "Xem thư mục licenses trong thư mục cài đặt để biết thông tin bản quyền và mã nguồn.")));
        col()
            .w_full()
            .max_w(px(900.))
            .p_5()
            .gap_4()
            .child(title("settings-title", self.name(Settings)))
            .child(prefs.child(themes))
            .child(engine)
            .child(account)
            .child(shortcuts)
            .child(about)
    }
}

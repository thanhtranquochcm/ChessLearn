use gpui::{prelude::*, *};
use std::{sync::Arc, time::Duration};
use tempo_core::Game;

pub const COLORS: [(u32, u32); 5] = [
    (0xe6edd8, 0x537c65),
    (0xf2deb9, 0x9e6944),
    (0xd3dfea, 0x537089),
    (0xe3e5e6, 0x6c757f),
    (0xffffff, 0x454647),
];
const CHECK: u32 = 0xe68077;
const SELECTED: u32 = 0xf6cb60;
const LAST_LIGHT: u32 = 0xe5e59d;
const LAST_DARK: u32 = 0xb3bd63;
const DARK_INK: u32 = 0x18392e;
const LIGHT_INK: u32 = 0xffffff;

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Interaction {
    Preview,
    ReadOnly,
    Playable,
}

type Picture = Arc<Image>;
#[derive(Clone)]
struct Drag {
    from: String,
    image: Picture,
    side: f32,
    offset: Point<Pixels>,
}
impl Render for Drag {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .pl(self.offset.x - px(self.side / 2.))
            .pt(self.offset.y - px(self.side / 2.))
            .child(img(self.image.clone()).size(px(self.side)))
    }
}
pub struct Board {
    pieces: std::collections::HashMap<char, Picture>,
    pub flipped: bool,
    pub coordinates: bool,
    pub targets: bool,
    pub colors: usize,
    pub motion: bool,
    pub symbols: bool,
    pub selected: String,
    pub hint: String,
    pub last: String,
    pub sequence: usize,
}
pub enum Input {
    Select(String),
    Move(String),
}
fn square(i: usize) -> String {
    format!("{}{}", char::from(b'a' + (i % 8) as u8), 8 - i / 8)
}
fn cell(name: &str) -> usize {
    let b = name.as_bytes();
    usize::from(b[0] - b'a' + (b'8' - b[1]) * 8)
}
impl Default for Board {
    fn default() -> Self {
        macro_rules! art {
            ($file:literal) => {
                Arc::new(Image::from_bytes(
                    ImageFormat::Svg,
                    include_bytes!(concat!("../vendor/pieces/", $file, ".svg")).to_vec(),
                ))
            };
        }
        let pieces = [
            ('K', art!("wK")),
            ('Q', art!("wQ")),
            ('B', art!("wB")),
            ('N', art!("wN")),
            ('R', art!("wR")),
            ('P', art!("wP")),
            ('k', art!("bK")),
            ('q', art!("bQ")),
            ('b', art!("bB")),
            ('n', art!("bN")),
            ('r', art!("bR")),
            ('p', art!("bP")),
        ]
        .into();
        Self {
            pieces,
            flipped: false,
            coordinates: true,
            targets: true,
            colors: 0,
            motion: true,
            symbols: false,
            selected: String::new(),
            hint: String::new(),
            last: String::new(),
            sequence: 0,
        }
    }
}
impl Board {
    pub fn clear(&mut self) {
        self.selected.clear();
        self.hint.clear();
        self.last.clear();
        self.sequence += 1;
    }
    pub fn render<T: 'static>(
        &self,
        game: &Game,
        side: f32,
        interaction: Interaction,
        vi: bool,
        cx: &Context<T>,
        action: fn(&mut T, Input, &mut Window, &mut Context<T>),
    ) -> impl IntoElement + use<T> {
        let unit = (side / 8.).floor();
        let size = px(unit);
        let (light, dark) = COLORS[self.colors % COLORS.len()];
        let locked = interaction != Interaction::Playable;
        let legal = if locked || self.selected.is_empty() {
            vec![]
        } else {
            game.legal()
        };
        let mut board = div()
            .relative()
            .flex()
            .flex_col()
            .flex_none()
            .size(px(unit * 8.))
            .rounded_md()
            .overflow_hidden();
        let order = |i: usize| if self.flipped { 63 - i } else { i };
        let mut flying = None;
        for rank in 0..8 {
            let mut row = div().flex().flex_none().h(size);
            for file in 0..8 {
                let i = rank * 8 + file;
                let name = square(order(i));
                let piece = game.at(&name);
                let is_light = (file + rank) % 2 == 0;
                let own = piece.is_some_and(|c| c.is_uppercase() == game.white());
                let target = self.targets
                    && legal
                        .iter()
                        .any(|m| m.starts_with(&self.selected) && m.get(2..4) == Some(&name));
                let check =
                    own && piece.is_some_and(|p| p.eq_ignore_ascii_case(&'k')) && game.check();
                let focus = self.selected == name;
                let guided =
                    self.hint.get(..2) == Some(&name) || self.hint.get(2..4) == Some(&name);
                let dest = self.last.get(2..4) == Some(&name);
                let last = dest || self.last.get(..2) == Some(&name);
                let color = if check {
                    CHECK
                } else if focus {
                    SELECTED
                } else if last {
                    if is_light { LAST_LIGHT } else { LAST_DARK }
                } else if is_light {
                    light
                } else {
                    dark
                };
                let from = name.clone();
                let to = name.clone();
                let label = if let Some(c) = piece {
                    let idx = "pnbrqk".find(c.to_ascii_lowercase()).unwrap();
                    let types = if vi {
                        ["Tốt", "Mã", "Tượng", "Xe", "Hậu", "Vua"]
                    } else {
                        ["Pawn", "Knight", "Bishop", "Rook", "Queen", "King"]
                    };
                    let col = match (vi, c.is_uppercase()) {
                        (true, true) => "Trắng",
                        (true, false) => "Đen",
                        (false, true) => "White",
                        _ => "Black",
                    };
                    format!("{name} {col} {}", types[idx])
                } else {
                    name.clone()
                };
                let mut tile = div()
                    .id(("square", i))
                    .map(|d| match interaction {
                        Interaction::Preview => d,
                        Interaction::ReadOnly => d.role(Role::Label).aria_value(label),
                        Interaction::Playable => d.role(Role::Button).aria_label(label),
                    })
                    .relative()
                    .flex()
                    .items_center()
                    .justify_center()
                    .size(size)
                    .flex_none()
                    .bg(rgb(color))
                    .when(!locked, |d| {
                        d.cursor_pointer()
                            .on_click(cx.listener(move |this, _, w, cx| {
                                action(this, Input::Select(from.clone()), w, cx)
                            }))
                            .on_drop(cx.listener(move |this, drag: &Drag, w, cx| {
                                action(this, Input::Move(format!("{}{to}", drag.from)), w, cx)
                            }))
                    });
                if let Some(p) = piece {
                    let picture = self.pieces[&p].clone();
                    if !locked && own {
                        tile = tile.on_drag(
                            Drag {
                                image: picture.clone(),
                                side: unit,
                                from: name.clone(),
                                offset: Point::default(),
                            },
                            |d, pos, _, cx| {
                                cx.new(|_| Drag {
                                    offset: pos,
                                    ..d.clone()
                                })
                            },
                        );
                    }
                    if self.symbols {
                        tile = tile.child(
                            div()
                                .text_size(px(unit * 0.63))
                                .text_color(rgb(if p.is_uppercase() { 0xffffff } else { 0x101820 }))
                                .font_weight(FontWeight::BOLD)
                                .rounded_full()
                                .bg(rgb(if p.is_uppercase() { 0x2b6650 } else { 0xf4dca6 }))
                                .size(px(unit * 0.78))
                                .flex()
                                .items_center()
                                .justify_center()
                                .child(p.to_ascii_uppercase().to_string()),
                        );
                    } else if dest && self.motion && self.sequence > 0 {
                        flying = Some((picture, i, order(cell(&self.last))));
                    } else {
                        tile = tile.child(img(picture).size(px(unit * 0.88)));
                    }
                }
                if target {
                    tile = tile.child(
                        div()
                            .absolute()
                            .rounded_full()
                            .when(piece.is_some(), |s| {
                                s.size(px(unit - 5.))
                                    .border_4()
                                    .border_color(rgba(0x16372799))
                            })
                            .when(piece.is_none(), |s| {
                                s.size(px(unit * 0.26)).bg(rgba(0x16372788))
                            }),
                    );
                }
                if guided || focus || check {
                    tile = tile.child(
                        div()
                            .absolute()
                            .size_full()
                            .border_4()
                            .border_color(rgb(if check { 0xb22222 } else { 0xeb9822 })),
                    );
                }
                if self.coordinates && unit >= 44. {
                    let ink = rgb(if color == dark { LIGHT_INK } else { DARK_INK });
                    if file == 0 {
                        tile = tile.child(
                            div()
                                .absolute()
                                .top_0()
                                .left(px(2.))
                                .text_xs()
                                .text_color(ink)
                                .child(name[1..].to_string()),
                        );
                    }
                    if rank == 7 {
                        tile = tile.child(
                            div()
                                .absolute()
                                .bottom_0()
                                .right(px(3.))
                                .text_xs()
                                .text_color(ink)
                                .child(name[..1].to_string()),
                        );
                    }
                }
                row = row.child(tile);
            }
            board = board.child(row);
        }
        if let Some((pic, to, from)) = flying {
            board = board.child(
                div()
                    .absolute()
                    .size(size)
                    .flex()
                    .items_center()
                    .justify_center()
                    .child(img(pic).size(px(unit * 0.88)))
                    .with_animation(
                        ("move", self.sequence),
                        Animation::new(Duration::from_millis(135)).with_easing(ease_in_out),
                        move |el, t| {
                            let at = |x: usize, y: usize| {
                                px((x as f32 * (1. - t) + y as f32 * t) * unit)
                            };
                            el.left(at(from % 8, to % 8)).top(at(from / 8, to / 8))
                        },
                    ),
            );
        }
        if self.hint.len() >= 4 {
            let start = order(cell(&self.hint));
            let end = order(cell(&self.hint[2..]));
            board = board.child(
                canvas(
                    |_, _, _| {},
                    move |bounds, _, w, _| {
                        let center = |n: usize| {
                            (
                                (n % 8) as f32 * unit + unit / 2.,
                                (n / 8) as f32 * unit + unit / 2.,
                            )
                        };
                        let (x, y) = center(start);
                        let (u, v) = center(end);
                        let angle = (v - y).atan2(u - x);
                        let pt = |a, b| point(bounds.origin.x + px(a), bounds.origin.y + px(b));
                        let mut path = PathBuilder::stroke(px(unit * 0.074));
                        path.move_to(pt(x, y));
                        path.line_to(pt(u, v));
                        for a in [angle - 0.55, angle + 0.55] {
                            path.move_to(pt(u, v));
                            path.line_to(pt(u - unit * 0.26 * a.cos(), v - unit * 0.26 * a.sin()));
                        }
                        if let Ok(path) = path.build() {
                            w.paint_path(path, rgba(0xd67600e0));
                        }
                    },
                )
                .absolute()
                .size_full(),
            );
        }
        board
    }
}
#[cfg(test)]
mod tests {
    use super::{
        CHECK, COLORS, DARK_INK, LAST_DARK, LAST_LIGHT, LIGHT_INK, SELECTED, cell, square,
    };
    #[test]
    fn coordinate_contrast() {
        fn luminance(rgb: u32) -> f64 {
            let [_, r, g, b] = rgb.to_be_bytes();
            let linear = |c: u8| {
                let x = f64::from(c) / 255.;
                if x <= 0.04045 {
                    x / 12.92
                } else {
                    ((x + 0.055) / 1.055).powf(2.4)
                }
            };
            0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
        }
        let ratio = |light, dark| (luminance(light) + 0.05) / (luminance(dark) + 0.05);
        for (light, dark) in COLORS {
            assert!(ratio(LIGHT_INK, dark) >= 4.5, "#{dark:06x}");
            assert!(ratio(light, DARK_INK) >= 4.5, "#{light:06x}");
        }
        for highlight in [CHECK, SELECTED, LAST_LIGHT, LAST_DARK] {
            assert!(ratio(highlight, DARK_INK) >= 4.5, "#{highlight:06x}");
        }
    }

    #[test]
    fn orientation() {
        for i in 0..64 {
            assert_eq!(cell(&square(i)), i);
            assert_eq!(cell(&square(63 - i)), 63 - i)
        }
    }
}

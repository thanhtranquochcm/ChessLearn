#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod audio;
mod board;
mod cloud;
mod engine;
mod keyboard;
mod practice;
mod storage;
mod ui;

use board::{Board, Input as BoardInput};
use gpui::{prelude::*, *};
use gpui_component::{
    Root, Theme, ThemeMode,
    input::{InputEvent, InputState},
};
use storage::{Progress, Store, now};
use tempo_core::{Catalog, Game};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Page {
    Home,
    Learn,
    Puzzles,
    Openings,
    Play,
    Settings,
}
use Page::*;
#[derive(Clone, Copy, PartialEq, Eq)]
enum Mode {
    LearnLine,
    Guided,
    Drill,
    Review,
}
use Mode::*;
use std::collections::VecDeque;

struct Tempo {
    data: Catalog,
    store: Store,
    progress: Progress,
    recent: Vec<storage::Activity>,
    collapsed: std::collections::HashSet<String>,
    page: Page,
    lesson: usize,
    puzzle: usize,
    line: usize,
    node: String,
    mode: Mode,
    due: VecDeque<String>,
    game: Game,
    board: Board,
    done: bool,
    wrong: u8,
    hints: u8,
    replay: Option<usize>,
    promotion: String,
    note: String,
    status: String,
    problem: String,
    score: String,
    analysis: String,
    engine: engine::Engine,
    thinking: bool,
    search_id: u64,
    cloud: Option<cloud::Cloud>,
    session: Option<cloud::Session>,
    busy: bool,
    sync_pending: bool,
    root: FocusHandle,
    keyboard: keyboard::Keyboard,
    browse_focus: FocusHandle,
    close_focus: FocusHandle,
    search: Entity<InputState>,
    entry: Entity<InputState>,
    email: Entity<InputState>,
    password: Entity<InputState>,
    drawer: bool,
    compact: bool,
    pane_drag: bool,
    band: usize,
    topic: usize,
    side: usize,
    strength: usize,
    mastery: usize,
    offset: usize,
}

impl Tempo {
    fn new(
        data: Catalog,
        store: Store,
        progress: Progress,
        errors: async_channel::Receiver<String>,
        w: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let root = cx.focus_handle();
        w.focus(&root, cx);
        let search = cx.new(|cx| InputState::new(w, cx));
        let entry = cx.new(|cx| InputState::new(w, cx).placeholder("e2e4"));
        let email = cx.new(|cx| InputState::new(w, cx).placeholder("Email"));
        let password = cx.new(|cx| InputState::new(w, cx).masked(true));
        cx.subscribe_in(&entry, w, |app, _, e, w, cx| {
            if matches!(e, InputEvent::PressEnter { .. }) {
                app.enter(w, cx)
            }
        })
        .detach();
        cx.subscribe_in(&search, w, |app, _, e, _, cx| {
            if matches!(e, InputEvent::Change) {
                app.offset = 0;
                cx.notify()
            }
        })
        .detach();
        cx.spawn(async move |this, cx| {
            while let Ok(error) = errors.recv().await {
                if this
                    .update(cx, |app, cx| {
                        app.problem = error;
                        cx.notify()
                    })
                    .is_err()
                {
                    break;
                }
            }
        })
        .detach();
        let lesson = data
            .course
            .iter()
            .position(|l| l.id == progress.prefs.last)
            .unwrap_or(0);
        let mut app = Self {
            recent: Vec::new(),
            collapsed: Default::default(),
            data,
            store,
            progress,
            page: Home,
            lesson,
            puzzle: 0,
            line: 0,
            node: String::new(),
            mode: LearnLine,
            due: VecDeque::new(),
            game: Game::default(),
            board: Board::default(),
            done: false,
            wrong: 0,
            hints: 0,
            replay: None,
            promotion: String::new(),
            note: String::new(),
            status: String::new(),
            problem: String::new(),
            score: String::new(),
            analysis: String::new(),
            engine: engine::Engine::new(),
            thinking: false,
            search_id: 0,
            cloud: cloud::Cloud::configured(),
            session: None,
            busy: false,
            sync_pending: false,
            root,
            keyboard: keyboard::Keyboard::new(cx),
            browse_focus: cx.focus_handle().tab_stop(true),
            close_focus: cx.focus_handle().tab_stop(true),
            search,
            entry,
            email,
            password,
            drawer: false,
            compact: false,
            pane_drag: false,
            band: 0,
            topic: 0,
            side: 0,
            strength: 0,
            mastery: 0,
            offset: 0,
        };
        app.apply(w, cx);
        app.refresh_history();
        app
    }
    fn refresh_history(&mut self) {
        self.recent.clear();
        match self.store.recent() {
            Ok(rows) => self.recent = rows,
            Err(error) => self.problem = error.to_string(),
        }
    }
    fn tr<'a>(&self, en: &'a str, vi: &'a str) -> &'a str {
        if self.progress.prefs.vi { vi } else { en }
    }
    fn apply(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        let pref = &self.progress.prefs;
        self.board.colors = pref.theme;
        self.board.motion = pref.motion;
        self.board.coordinates = pref.labels;
        self.board.targets = pref.dots;
        self.board.symbols = pref.symbols;
        Theme::change(
            if pref.dark {
                ThemeMode::Dark
            } else {
                ThemeMode::Light
            },
            Some(w),
            cx,
        );
        cx.notify();
    }
    fn update_settings(
        &mut self,
        w: &mut Window,
        cx: &mut Context<Self>,
        op: impl FnOnce(&mut storage::Preferences),
    ) {
        op(&mut self.progress.prefs);
        self.apply(w, cx);
        self.store.write(&self.progress, None);
    }
    fn enter(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        let m = self.entry.read(cx).value().trim().to_ascii_lowercase();
        self.entry
            .update(cx, |entry, cx| entry.set_value("", w, cx));
        self.input(BoardInput::Move(m), w, cx)
    }
    fn key(&mut self, e: &KeyDownEvent, w: &mut Window, cx: &mut Context<Self>) {
        let key = e.keystroke.key.as_str();
        let ctrl = e.keystroke.modifiers.control;
        match key {
            "tab" => {
                if e.keystroke.modifiers.shift {
                    w.focus_prev(cx)
                } else {
                    w.focus_next(cx)
                }
            }
            "escape" => {
                self.board.selected.clear();
                self.promotion.clear();
                if self.drawer {
                    self.close_library(w, cx);
                } else {
                    if matches!(self.page, Learn | Puzzles | Openings | Play) {
                        self.keyboard.body.reset();
                    }
                    w.focus(&self.root, cx);
                }
            }
            "k" if ctrl && matches!(self.page, Learn | Puzzles | Openings) => {
                self.drawer = true;
                self.keyboard.library.reset();
                self.search.update(cx, |s, cx| s.focus(w, cx))
            }
            "f" if ctrl => self.board.flipped = !self.board.flipped,
            "[" | "]" if ctrl => {
                self.update_settings(w, cx, |p| {
                    p.panel = if key == "[" {
                        p.panel.saturating_sub(20)
                    } else {
                        p.panel + 20
                    }
                    .clamp(280, 400);
                });
            }
            "m" if ctrl
                && !self.locked()
                && matches!(self.page, Learn | Puzzles | Openings | Play) =>
            {
                self.drawer = false;
                self.entry.update(cx, |s, cx| s.focus(w, cx));
                self.keyboard.show_move_entry(w, cx);
            }
            "1" | "2" | "3" | "4" | "5" | "6" if ctrl => self.navigate(
                [Home, Learn, Puzzles, Openings, Play, Settings][key.as_bytes()[0] as usize - 49],
                w,
                cx,
            ),
            _ => return,
        }
        cx.stop_propagation();
        cx.notify();
    }
    fn close_library(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        self.drawer = false;
        self.keyboard.library.reset();
        self.keyboard.body.reset();
        w.focus(&self.browse_focus, cx);
    }
    fn transfer(&mut self, backup: bool, w: &mut Window, cx: &mut Context<Self>) {
        let folder = storage::directory();
        let dialog = rfd::FileDialog::new().set_directory(folder);
        let result = if backup {
            let Some(path) = dialog
                .set_file_name(format!("Tempo-{}.sqlite", now()))
                .add_filter("SQLite", &["sqlite"])
                .save_file()
            else {
                return;
            };
            self.store.backup(&path)
        } else {
            let Some(path) = dialog.add_filter("Tempo", &["json", "sqlite"]).pick_file() else {
                return;
            };
            let confirmation = self.tr(
                "Import guest progress? Restoring a database replaces local guest history. A safety copy will be made first.",
                "Nhập tiến độ khách? Khôi phục sẽ thay lịch sử khách. Bản sao lưu sẽ được tạo trước.",
            );
            if rfd::MessageDialog::new()
                .set_title("Tempo Chess")
                .set_description(confirmation)
                .set_buttons(rfd::MessageButtons::OkCancel)
                .show()
                != rfd::MessageDialogResult::Ok
            {
                return;
            }
            self.store
                .import(&path, &self.progress, &self.data)
                .map(|state| {
                    self.progress = state;
                    self.lesson = self
                        .data
                        .course
                        .iter()
                        .position(|l| l.id == self.progress.prefs.last)
                        .unwrap_or(0);
                    self.apply(w, cx)
                })
        };
        self.status = match result {
            Ok(()) => self.tr("Saved locally", "Đã lưu trên máy").into(),
            Err(e) => e.to_string(),
        };
        cx.notify();
    }
    fn account(&mut self, route: &str, w: &mut Window, cx: &mut Context<Self>) {
        if self.busy {
            return;
        }
        let Some(cloud) = self.cloud.clone() else {
            return;
        };
        if route == "out" {
            let forgotten = cloud.forget();
            self.switch(None, w, cx);
            if forgotten.is_err() {
                self.status = self
                    .tr(
                        "Could not remove the saved login from Windows.",
                        "Không thể xóa thông tin đăng nhập đã lưu trên Windows.",
                    )
                    .into();
            }
            self.email.update(cx, |s, cx| s.set_value("", w, cx));
            return;
        }
        let signup = route == "signup";
        let resume = route == "resume";
        let email = self.email.read(cx).value().trim().to_owned();
        let pass = self.password.read(cx).value().to_string();
        self.password.update(cx, |p, cx| p.set_value("", w, cx));
        self.busy = true;
        let task = cx.background_spawn(async move {
            if resume {
                cloud.resume()
            } else {
                cloud.login(email, pass, signup)
            }
        });
        cx.spawn_in(w, async move |this, cx| {
            let result = task.await;
            let _ = this.update_in(cx, |app, w, cx| {
                app.busy = false;
                match result {
                    Ok(Some(session)) => {
                        app.switch(Some(session), w, cx);
                        app.sync(cx)
                    }
                    Ok(None) => {
                        app.status = app
                            .tr(
                                "Check your inbox to confirm.",
                                "Kiểm tra email để xác nhận.",
                            )
                            .into()
                    }
                    Err(_) => {
                        app.status = app
                            .tr(
                                "Sign-in failed. Check your details and connection.",
                                "Không đăng nhập được. Kiểm tra tài khoản và kết nối.",
                            )
                            .into()
                    }
                }
                cx.notify();
            });
        })
        .detach();
        cx.notify();
    }
    fn switch(&mut self, session: Option<cloud::Session>, w: &mut Window, cx: &mut Context<Self>) {
        let user = session.as_ref().map_or("guest", |s| s.owner.as_str());
        match self.store.switch(user.into(), &self.data) {
            Ok(state) => {
                self.session = session;
                self.sync_pending = false;
                self.progress = state;
                self.status.clear();
                self.collapsed.clear();
                self.lesson = self
                    .data
                    .course
                    .iter()
                    .position(|l| l.id == self.progress.prefs.last)
                    .unwrap_or(0);
                self.line = 0;
                self.puzzle = 0;
                self.apply(w, cx);
                self.navigate(Home, w, cx)
            }
            Err(e) => self.problem = e.to_string(),
        }
    }
    fn sync(&mut self, cx: &mut Context<Self>) {
        if self.busy {
            self.sync_pending = self.session.is_some();
            return;
        }
        let (Some(mut session), Some(cloud)) = (self.session.clone(), self.cloud.clone()) else {
            return;
        };
        let path = self.store.path.clone();
        let lessons = self.progress.lessons.clone();
        if let Err(error) = self.store.flush() {
            self.problem = error.to_string();
            return;
        }
        self.busy = true;
        let task = cx.background_spawn(async move {
            let result = cloud.sync(&mut session, &path, lessons);
            (session, result)
        });
        cx.spawn(async move |this, cx| {
            let (session, result) = task.await;
            let _ = this.update(cx, |app, cx| {
                app.busy = false;
                if app.store.owner != session.owner {
                    return;
                }
                app.session = Some(session);
                match result {
                    Ok(rows) => {
                        for (id, step) in rows {
                            if app.data.course.iter().any(|l| l.id == id) {
                                let old = app.progress.lessons.entry(id).or_default();
                                *old = (*old).max(step)
                            }
                        }
                        app.store.write(&app.progress, None);
                        app.status = app.tr("Synced", "Đã đồng bộ").into();
                        if std::mem::take(&mut app.sync_pending) {
                            app.sync(cx);
                        }
                    }
                    Err(_) => {
                        app.sync_pending = false;
                        app.status = app
                            .tr(
                                "Saved locally. Retry sync in Settings.",
                                "Đã lưu trên máy. Thử đồng bộ lại trong cài đặt.",
                            )
                            .into()
                    }
                }
                cx.notify();
            });
        })
        .detach();
        cx.notify();
    }
}

fn main() {
    if let Err(e) = run() {
        rfd::MessageDialog::new()
            .set_title("Tempo Chess")
            .set_description(e.to_string())
            .set_level(rfd::MessageLevel::Error)
            .show();
        std::process::exit(1)
    }
}
fn run() -> anyhow::Result<()> {
    let data = Catalog::load()?;
    let (tx, rx) = async_channel::unbounded();
    let (store, progress) = Store::start(&storage::directory(), tx)?;
    progress.validate(&data)?;
    gpui_platform::application().run(move |cx| {
        use std::borrow::Cow;
        let _ = cx.text_system().add_fonts(vec![
            Cow::Borrowed(include_bytes!("../vendor/Inter.ttf").as_slice()),
            Cow::Borrowed(include_bytes!("../vendor/JetBrainsMono.ttf").as_slice()),
            Cow::Borrowed(include_bytes!("../vendor/SourceSerif4.ttf").as_slice()),
        ]);
        gpui_component::init(cx);
        let (initial, minimum) =
            ui::window_sizes(cx.primary_display().map(|d| d.visible_bounds().size));
        let bounds = Bounds::centered(None, initial, cx);
        let task = cx.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                titlebar: Some(TitlebarOptions {
                    title: Some("Tempo Chess 2".into()),
                    ..Default::default()
                }),
                window_min_size: Some(minimum),
                ..Default::default()
            },
            move |w, cx| {
                let view = cx.new(|cx| Tempo::new(data, store, progress, rx, w, cx));
                cx.new(|cx| Root::new(view, w, cx))
            },
        );
        cx.spawn(async move |cx| {
            if let Err(e) = task.await {
                rfd::MessageDialog::new()
                    .set_title("Tempo Chess")
                    .set_description(format!("Window unavailable: {e}"))
                    .show();
                cx.update(|cx| cx.quit())
            }
        })
        .detach();
        cx.on_window_closed(|cx, _| {
            if cx.windows().is_empty() {
                cx.quit()
            }
        })
        .detach();
        cx.activate(true);
    });
    Ok(())
}

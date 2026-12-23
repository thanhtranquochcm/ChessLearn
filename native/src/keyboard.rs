use gpui::{prelude::*, *};
use std::{cell::RefCell, collections::HashMap};

// A GPUI Div scrolls with the wheel, but doesn't scroll a newly focused
// descendant into view. Track the library separately from the practice pane.
pub struct Pane {
    focus: FocusHandle,
    scroll: ScrollHandle,
}

impl Pane {
    fn new(cx: &App) -> Self {
        Self {
            focus: cx.focus_handle().tab_stop(false),
            scroll: ScrollHandle::new(),
        }
    }

    pub fn wrap(&self, div: Stateful<Div>) -> Stateful<Div> {
        div.track_focus(&self.focus)
            .track_scroll(&self.scroll)
            .overflow_y_scroll()
    }

    pub fn reset(&self) {
        self.scroll.set_offset(Point::default());
    }
}

pub struct Keyboard {
    pub library: Pane,
    pub body: Pane,
    buttons: RefCell<HashMap<ElementId, FocusHandle>>,
    previous: Option<FocusHandle>,
    reveal: Option<(FocusHandle, ScrollHandle)>,
}

impl Keyboard {
    pub fn new(cx: &App) -> Self {
        Self {
            library: Pane::new(cx),
            body: Pane::new(cx),
            buttons: RefCell::default(),
            previous: None,
            reveal: None,
        }
    }

    pub fn button(&self, id: &ElementId, cx: &App) -> FocusHandle {
        self.buttons
            .borrow_mut()
            .entry(id.clone())
            .or_insert_with(|| cx.focus_handle().tab_stop(true))
            .clone()
    }

    pub fn begin_frame(&mut self, w: &Window, cx: &App) {
        self.buttons.get_mut().retain(|_, h| h.is_rendered(w));
        // GPUI Component can handle Tab as an action before a key listener
        // fires. Follow actual focus transitions, including Shift+Tab.
        let current = w.focused(cx);
        if current != self.previous && self.reveal.is_none() {
            self.reveal = [&self.library, &self.body]
                .into_iter()
                .find(|pane| pane.focus.contains_focused(w, cx))
                .and_then(|pane| Some((current.clone()?, pane.scroll.clone())));
        }
        self.previous = current;
    }

    pub fn show_move_entry(&mut self, w: &Window, cx: &App) {
        self.reveal = w.focused(cx).map(|focus| (focus, self.body.scroll.clone()));
    }

    // Measure just the control requested by the keyboard, after layout. A
    // persistent scroll-to-focus would fight subsequent manual scrolling.
    pub fn marker(&self, focus: &FocusHandle) -> Option<impl IntoElement + use<>> {
        let (target, scroll) = self.reveal.as_ref()?;
        if target != focus {
            return None;
        }
        let scroll = scroll.clone();
        Some(
            canvas(
                move |bounds, w, _| {
                    let viewport = scroll.bounds();
                    let delta = if bounds.top() < viewport.top() {
                        viewport.top() - bounds.top() + px(12.)
                    } else if bounds.bottom() > viewport.bottom() {
                        viewport.bottom() - bounds.bottom() - px(12.)
                    } else {
                        return;
                    };
                    w.on_next_frame(move |w, _| {
                        let mut offset = scroll.offset();
                        offset.y += delta;
                        scroll.set_offset(offset);
                        w.refresh();
                    });
                },
                |_, _, _, _| {},
            )
            .absolute()
            .inset_0(),
        )
    }

    pub fn finish_frame(&mut self) {
        self.reveal = None;
    }
}

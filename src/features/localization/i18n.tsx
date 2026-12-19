"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Locale = "en" | "vi";
export type MessageKey = keyof typeof messages.en;

const LOCALE_STORAGE_KEY = "tempo-locale-v1";

const messages = {
  en: {
    language: "Language",
    english: "English",
    vietnamese: "Vietnamese",
    skipToBoard: "Skip to the chessboard",
    tempoHome: "Tempo home",
    mainMenu: "Main menu",
    navLearn: "Learn",
    navPuzzles: "Puzzles",
    navPlay: "Play",
    navOpenings: "Openings",
    lessonList: "Lesson list",
    learningPath: "Learning path",
    resumeLesson: "Resume lesson {number}: {title}",
    matchingLesson: "{count} matching lesson",
    matchingLessons: "{count} matching lessons",
    chapterLessonCount: "{chapters} chapters · {lessons} lessons",
    searchLessons: "Search lessons",
    clearSearch: "Clear search",
    noLessonsFound: "No lessons found.",
    showAllLessons: "Show all lessons",
    puzzleLibrary: "Puzzle library",
    puzzlesCount: "{count} puzzles",
    lichessRatings: "Lichess ratings",
    filterByTheme: "Filter by theme",
    allThemes: "All themes",
    difficulty: "Difficulty",
    previousPuzzlePage: "Previous puzzle page",
    nextPuzzlePage: "Next puzzle page",
    whiteToMove: "White to move",
    blackToMove: "Black to move",
    youPlayed: "You played {move}",
    opponentPlayed: "{side} played {move}",
    opponent: "Opponent",
    checkNotice: "Check!",
    moveSound: "Move sound",
    toMove: "to move",
    rating: "Rating {rating}",
    guestPractice: "Guest practice",
    signOut: "Sign out",
    signIn: "Sign in",
    createAccount: "Create account",
    welcomeBack: "Welcome back",
    confirmEmail: "Check your email to confirm your account.",
    email: "Email",
    password: "Password",
    signUp: "Sign up",
    useExistingAccount: "Use existing account",
    close: "Close",
    profileUnavailable: "Profile unavailable",
    couldNotLoadProgress: "Could not load progress",
    saving: "Saving…",
    saveFailed: "Save failed. Check your connection.",
    saved: "Saved",
    illegalMove: "Illegal move. Try again.",
    legalLessonMove: "That move is legal. {hint}",
    legalTryContinuation: "That move is legal. Try another continuation.",
    lessons: "Lessons",
    puzzleList: "Puzzle list",
    gameMenu: "Game menu",
    playAsWhite: "Play as White",
    practiceGame: "Practice game",
    practiceDescription:
      "Play a game against Stockfish. Choose a strength and practice at your own pace.",
    botDifficulty: "Bot difficulty",
    bestForLearning: "Best for learning",
    moreChallenging: "More challenging",
    strongestOpponent: "Strongest opponent",
    boardSettings: "Board settings",
    showCoordinates: "Show coordinates",
    showLegalMoves: "Show legal moves",
    lessonOf: "Lesson {number} of {count}",
    previousMode: "Previous {mode}",
    nextMode: "Next {mode}",
    goToPuzzles: "Go to puzzles",
    playAgainstStockfish: "Play against Stockfish",
    interactiveChessboard: "Interactive chessboard",
    finished: "Finished",
    studyPosition: "Study position",
    flipBoard: "Flip board",
    practiceInstructions: "Practice instructions",
    lessonProgress: "Lesson progress",
    complete: "Complete",
    stepOf: "Step {step} of {count}",
    lessonComplete: "Lesson complete!",
    checkmatePuzzleSolved: "Checkmate! Puzzle solved.",
    puzzleSolved: "Puzzle solved!",
    youResigned: "You resigned",
    checkmate: "Checkmate",
    draw: "Draw",
    findCheckmate: "Find the checkmate.",
    mateIn: "Mate in {count}.",
    findBestMove: "Find the best move.",
    findBestLine: "Find the best line. You have {count} move(s) left.",
    engineUnavailable: "Engine unavailable.",
    stockfishThinking: "Stockfish is thinking…",
    checkWhiteToMove: "Check! White to move.",
    youPlayWhite: "You play White. Your move.",
    continue: "Continue",
    tryIt: "Try it",
    moveInput: "Move, for example e2e4",
    fromTo: "From → to",
    move: "Move",
    showHint: "Show hint",
    revealMove: "Reveal the move",
    reviewIdea: "Review the idea",
    retry: "Retry",
    newGame: "New game",
    restart: "Restart",
    boardGuide: "Board guide",
    makingAMove: "Making a move",
    unlockBoard: "Select Try it to unlock the board and practice this idea.",
    moveInstructions:
      "Tap a piece, then its destination. You can also drag or type a move like e2e4.",
    aboutLearningPath: "About this learning path",
    courseSources:
      "Its structure was informed by Chess Steps, ChessKid, and Chessable. All lessons and board positions here are original.",
    ratingBeginner: "Beginner",
    ratingEasy: "Easy",
    ratingIntermediate: "Intermediate",
    ratingAdvanced: "Advanced",
    ratingExpert: "Expert",
    themeMate: "Checkmate",
    themeDeflection: "Deflection",
    themeDiscoveredAttack: "Discovered attack",
    themeFork: "Fork",
    themeHangingPiece: "Hanging piece",
    themePin: "Pin",
    themePromotion: "Promotion",
    themeSkewer: "Skewer",
    openingsTitle: "Opening practice",
    openingsSubtitle: "Learn the plans behind 15 essential chess openings.",
    openingCollectionLabel: "Tempo · {count} core openings",
    noOpeningsFound: "No openings match these filters.",
    sideFilter: "Side",
    allSides: "Both sides",
    white: "White",
    black: "Black",
    difficultyFilter: "Difficulty",
    allDifficulties: "All levels",
    masteryFilter: "Minimum mastery",
    practiceOpening: "Practice opening",
    openingCatalog: "Opening catalog",
    backToCatalog: "Back to catalog",
    line: "Line",
    mode: "Mode",
    modeLearn: "Learn",
    modeGuided: "Guided",
    modeDrill: "Drill",
    modeSrsReview: "SRS review",
    hint: "Hint",
    explanation: "Explanation",
    chooseMove: "Choose the move that fits this opening plan.",
    lineComplete: "Opening line complete!",
    noDueReviews:
      "No opening positions are due. Review a line in another mode first.",
    dueCount: "{count} due position(s)",
    openingMastery: "{percent}% mastered",
    of: "of",
  },
  vi: {
    language: "Ngôn ngữ",
    english: "Tiếng Anh",
    vietnamese: "Tiếng Việt",
    skipToBoard: "Chuyển đến bàn cờ",
    tempoHome: "Trang chủ Tempo",
    mainMenu: "Menu chính",
    navLearn: "Học",
    navPuzzles: "Thế cờ",
    navPlay: "Chơi",
    navOpenings: "Khai cuộc",
    lessonList: "Danh sách bài học",
    learningPath: "Lộ trình học",
    resumeLesson: "Tiếp tục bài {number}: {title}",
    matchingLesson: "{count} bài học phù hợp",
    matchingLessons: "{count} bài học phù hợp",
    chapterLessonCount: "{chapters} chương · {lessons} bài học",
    searchLessons: "Tìm bài học",
    clearSearch: "Xóa tìm kiếm",
    noLessonsFound: "Không tìm thấy bài học.",
    showAllLessons: "Hiện tất cả bài học",
    puzzleLibrary: "Thư viện thế cờ",
    puzzlesCount: "{count} thế cờ",
    lichessRatings: "Xếp hạng Lichess",
    filterByTheme: "Lọc theo chủ đề",
    allThemes: "Tất cả chủ đề",
    difficulty: "Độ khó",
    previousPuzzlePage: "Trang thế cờ trước",
    nextPuzzlePage: "Trang thế cờ sau",
    whiteToMove: "Trắng đi",
    blackToMove: "Đen đi",
    youPlayed: "Bạn đã đi {move}",
    opponentPlayed: "{side} đã đi {move}",
    opponent: "Đối thủ",
    checkNotice: "Chiếu!",
    moveSound: "Âm thanh nước đi",
    toMove: "đi",
    rating: "Xếp hạng {rating}",
    guestPractice: "Luyện tập với tư cách khách",
    signOut: "Đăng xuất",
    signIn: "Đăng nhập",
    createAccount: "Tạo tài khoản",
    welcomeBack: "Chào mừng trở lại",
    confirmEmail: "Hãy kiểm tra email để xác nhận tài khoản.",
    email: "Email",
    password: "Mật khẩu",
    signUp: "Đăng ký",
    useExistingAccount: "Dùng tài khoản hiện có",
    close: "Đóng",
    profileUnavailable: "Không thể tải hồ sơ",
    couldNotLoadProgress: "Không thể tải tiến độ",
    saving: "Đang lưu…",
    saveFailed: "Không thể lưu. Hãy kiểm tra kết nối.",
    saved: "Đã lưu",
    illegalMove: "Nước đi không hợp lệ. Hãy thử lại.",
    legalLessonMove: "Nước đi hợp lệ. {hint}",
    legalTryContinuation: "Nước đi hợp lệ. Hãy thử một biến tiếp theo.",
    lessons: "Bài học",
    puzzleList: "Danh sách thế cờ",
    gameMenu: "Menu ván đấu",
    playAsWhite: "Chơi quân Trắng",
    practiceGame: "Luyện tập ván đấu",
    practiceDescription:
      "Đấu với Stockfish. Chọn sức mạnh đối thủ và luyện theo nhịp độ của bạn.",
    botDifficulty: "Độ khó của máy",
    bestForLearning: "Phù hợp để học",
    moreChallenging: "Thử thách hơn",
    strongestOpponent: "Đối thủ mạnh nhất",
    boardSettings: "Cài đặt bàn cờ",
    showCoordinates: "Hiện tọa độ",
    showLegalMoves: "Hiện nước đi hợp lệ",
    lessonOf: "Bài {number} trên {count}",
    previousMode: "{mode} trước",
    nextMode: "{mode} tiếp theo",
    goToPuzzles: "Chuyển đến thế cờ",
    playAgainstStockfish: "Đấu với Stockfish",
    interactiveChessboard: "Bàn cờ tương tác",
    finished: "Đã kết thúc",
    studyPosition: "Xem vị trí",
    flipBoard: "Lật bàn cờ",
    practiceInstructions: "Hướng dẫn luyện tập",
    lessonProgress: "Tiến độ bài học",
    complete: "Hoàn tất",
    stepOf: "Bước {step} trên {count}",
    lessonComplete: "Hoàn thành bài học!",
    checkmatePuzzleSolved: "Chiếu hết! Đã giải thế cờ.",
    puzzleSolved: "Đã giải thế cờ!",
    youResigned: "Bạn đã xin thua",
    checkmate: "Chiếu hết",
    draw: "Hòa",
    findCheckmate: "Tìm nước chiếu hết.",
    mateIn: "Chiếu hết trong {count} nước.",
    findBestMove: "Tìm nước đi tốt nhất.",
    findBestLine: "Tìm biến tốt nhất. Còn {count} nước.",
    engineUnavailable: "Không thể tải máy cờ.",
    stockfishThinking: "Stockfish đang suy nghĩ…",
    checkWhiteToMove: "Chiếu! Trắng đi.",
    youPlayWhite: "Bạn cầm quân Trắng. Đến lượt bạn.",
    continue: "Tiếp tục",
    tryIt: "Thử đi",
    moveInput: "Nước đi, ví dụ e2e4",
    fromTo: "Từ ô → đến ô",
    move: "Đi quân",
    showHint: "Xem gợi ý",
    revealMove: "Xem nước đi",
    reviewIdea: "Ôn lại ý tưởng",
    retry: "Thử lại",
    newGame: "Ván mới",
    restart: "Chơi lại",
    boardGuide: "Hướng dẫn bàn cờ",
    makingAMove: "Thực hiện nước đi",
    unlockBoard: "Chọn Thử đi để mở bàn cờ và thực hành ý tưởng này.",
    moveInstructions:
      "Chạm vào quân rồi chọn ô đến. Bạn cũng có thể kéo quân hoặc nhập nước đi như e2e4.",
    aboutLearningPath: "Về lộ trình học này",
    courseSources:
      "Lộ trình tham khảo Chess Steps, ChessKid và Chessable. Tất cả bài học và thế cờ ở đây đều do Tempo biên soạn.",
    ratingBeginner: "Mới bắt đầu",
    ratingEasy: "Dễ",
    ratingIntermediate: "Trung bình",
    ratingAdvanced: "Nâng cao",
    ratingExpert: "Chuyên gia",
    themeMate: "Chiếu hết",
    themeDeflection: "Lạc hướng quân phòng thủ",
    themeDiscoveredAttack: "Tấn công khám phá",
    themeFork: "Đòn chĩa đôi",
    themeHangingPiece: "Quân bị bỏ treo",
    themePin: "Ghim quân",
    themePromotion: "Phong cấp",
    themeSkewer: "Đòn xiên",
    openingsTitle: "Luyện tập khai cuộc",
    openingsSubtitle: "Học ý tưởng chiến lược trong 15 khai cuộc cốt lõi.",
    openingCollectionLabel: "Tempo · {count} khai cuộc cốt lõi",
    noOpeningsFound: "Không có khai cuộc phù hợp với bộ lọc.",
    sideFilter: "Quân luyện",
    allSides: "Cả hai bên",
    white: "Trắng",
    black: "Đen",
    difficultyFilter: "Độ khó",
    allDifficulties: "Tất cả cấp độ",
    masteryFilter: "Mức thành thạo tối thiểu",
    practiceOpening: "Luyện khai cuộc",
    openingCatalog: "Danh mục khai cuộc",
    backToCatalog: "Về danh mục",
    line: "Biến",
    mode: "Chế độ",
    modeLearn: "Học",
    modeGuided: "Có hướng dẫn",
    modeDrill: "Luyện phản xạ",
    modeSrsReview: "Ôn tập ngắt quãng",
    hint: "Gợi ý",
    explanation: "Giải thích",
    chooseMove: "Chọn nước đi phù hợp với kế hoạch khai cuộc này.",
    lineComplete: "Hoàn thành biến khai cuộc!",
    noDueReviews:
      "Chưa có vị trí khai cuộc nào đến hạn. Hãy luyện một biến ở chế độ khác trước.",
    dueCount: "{count} vị trí đến hạn",
    openingMastery: "Đã thành thạo {percent}%",
    of: "trên",
  },
} as const;

type LocaleContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

function formatMessage(
  message: string,
  values?: Record<string, string | number>,
): string {
  if (!values) return message;
  return message.replace(/\{(\w+)\}/g, (_, key: string) =>
    String(values[key] ?? `{${key}}`),
  );
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>("en");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved === "en" || saved === "vi") setLocale(saved);
    } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {}
  }, [locale]);
  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, values) => formatMessage(messages[locale][key], values),
    }),
    [locale],
  );
  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) throw new Error("useLocale must be used inside LocaleProvider");
  return context;
}

export function LocaleSwitcher() {
  const { locale, setLocale, t } = useLocale();
  return (
    <div className="locale-switch" role="group" aria-label={t("language")}>
      <button
        type="button"
        aria-label={t("english")}
        aria-pressed={locale === "en"}
        onClick={() => setLocale("en")}
      >
        EN
      </button>
      <button
        type="button"
        aria-label={t("vietnamese")}
        aria-pressed={locale === "vi"}
        onClick={() => setLocale("vi")}
      >
        VI
      </button>
    </div>
  );
}

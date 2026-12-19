import { warmups, type Warmup } from "./content";
import data from "./lichess-puzzles.json";
import { themeNames, type Theme } from "./puzzle-levels";

export type Puzzle = Warmup & {
  titleVi: string;
  hintVi: string;
  rating: number;
  theme: Theme;
  sourceId?: string;
  setup?: string;
};

const hints: Record<Theme, string> = {
  mate: "Look for checks that cover escape squares. Can the defender capture the checking piece or block the check?",
  deflection:
    "Identify the defender of a key piece or square. Can a forcing move lure it away?",
  discoveredAttack:
    "Look along the lines of your bishops, rooks and queen. Can a blocking piece move with a threat of its own?",
  fork: "Look for a square where one piece can attack two targets at once. A check can force the reply.",
  hangingPiece:
    "Compare attackers and defenders. Look for an undefended piece, then check whether taking it is safe.",
  pin: "Find a piece shielding a king or a more valuable piece. Can you attack it or exploit its limited movement?",
  promotion:
    "Count how many moves each pawn needs to reach the final rank. Check whether a capture or check can gain a tempo.",
  skewer:
    "Look for two targets on one line. Attack the more valuable piece first so it has to uncover the other.",
};
const hintsVi: Record<Theme, string> = {
  mate: "Tìm các nước chiếu kiểm soát ô thoát. Vua phòng thủ có thể bắt quân chiếu hoặc chặn đường không?",
  deflection: "Xác định quân đang bảo vệ mục tiêu hoặc ô quan trọng. Bạn có thể dụ quân đó rời vị trí không?",
  discoveredAttack: "Nhìn dọc các đường của tượng, xe và hậu. Quân đang chắn đường có thể di chuyển kèm theo đe dọa không?",
  fork: "Tìm ô để một quân tấn công hai mục tiêu cùng lúc. Nước chiếu có thể buộc đối thủ đáp lại.",
  hangingPiece: "So sánh quân tấn công và phòng thủ. Tìm quân không được bảo vệ, rồi kiểm tra xem bắt nó có an toàn không.",
  pin: "Tìm quân đang che vua hoặc quân giá trị hơn. Bạn có thể tấn công hoặc khai thác khả năng di chuyển hạn chế của nó không?",
  promotion: "Đếm số nước mỗi tốt cần để phong cấp. Kiểm tra xem bắt quân hoặc chiếu có giúp giành nhịp không.",
  skewer: "Tìm hai mục tiêu trên cùng một đường. Tấn công quân giá trị hơn trước để nó phải rời đi và để lộ quân phía sau.",
};
const themeTitlesVi: Record<Theme, string> = {
  mate: "Chiếu hết",
  deflection: "Lạc hướng quân phòng thủ",
  discoveredAttack: "Tấn công khám phá",
  fork: "Đòn chĩa đôi",
  hangingPiece: "Quân bị bỏ treo",
  pin: "Ghim quân",
  promotion: "Phong cấp",
  skewer: "Đòn xiên",
};
const warmupTranslations: Record<string, { title: string; hint: string }> = {
  rank: { title: "Chiếu hết hàng cuối", hint: "Tốt Đen chặn mọi ô thoát lên hàng bảy." },
  queen: { title: "Hậu và vua", hint: "Vua của bạn bảo vệ hậu ở g7." },
  ladder: { title: "Chiếu hết cầu thang", hint: "Dùng một xe khóa hàng bảy, rồi dùng xe còn lại chiếu." },
};

// Keep the collection on the server. Only send the chosen solution and menu metadata.
export const puzzles: Puzzle[] = [
  ...warmups.map((p) => ({
    ...p,
    rating: 0,
    theme: "mate" as const,
    titleVi: warmupTranslations[p.id]?.title ?? p.title,
    hintVi: warmupTranslations[p.id]?.hint ?? p.hint,
  })),
  ...data.map(({ id, fen, moves, setup, rating, theme: key }) => {
    const theme = key as Theme;
    const line = moves.split(" ");
    return {
      id: "lichess-" + id,
      sourceId: id,
      fen,
      setup,
      rating,
      theme,
      title:
        theme === "mate"
          ? "Mate in " + Math.ceil(line.length / 2)
        : themeNames[theme],
      titleVi:
        theme === "mate"
          ? "Chiếu hết trong " + Math.ceil(line.length / 2)
          : themeTitlesVi[theme],
      lines: [line],
      hint: hints[theme],
      hintVi: hintsVi[theme],
    };
  }),
];

export const puzzleIndex = puzzles.map(({ id, title, titleVi, rating, theme, fen }) => ({
  id,
  title,
  titleVi,
  rating,
  theme,
  black: fen.split(" ")[1] === "b",
}));
export type PuzzleEntry = (typeof puzzleIndex)[number];

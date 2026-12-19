import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Chess, DEFAULT_POSITION } from "chess.js";
import { applyUci } from "../engine/moveValidator";
import { nodeIdFor, toFenKey } from "../engine/fenUtils";
import type { OpeningLine, OpeningMeta, MoveNode } from "../types/opening.types";

type VariantSeed = { id: string; name: string; moves: string[] };
type Seed = Omit<OpeningMeta, "lineIds" | "nameVi" | "summary" | "summaryVi"> & {
  summary: string;
  setupUci?: string;
  acceptedUci: string;
  mistakeUci: string;
  acceptedFeedback: string;
  mistakeExplanation: string;
  moveNotes: string[];
  variants: VariantSeed[];
};

const seeds: Seed[] = [
  {
    id: "italian-game", name: "Italian Game", side: "white", difficulty: "beginner", eco: "C50–C59",
    summary: "Phát triển nhanh tượng, kiểm soát trung tâm và chuẩn bị nhập thành.",
    acceptedUci: "d2d4", mistakeUci: "a2a3",
    acceptedFeedback: "Đẩy d4 cũng là cách tranh trung tâm hợp lý, nhưng sẽ chuyển sang cấu trúc khác.",
    mistakeExplanation: "Đi tốt biên quá sớm khiến bạn nhường trung tâm. Hãy ưu tiên phát triển quân và kiểm soát e4.",
    moveNotes: ["Chiếm trung tâm và mở đường cho tượng cùng hậu.", "Phát triển mã để kiểm soát các ô trung tâm.", "Đưa tượng ra đường chéo hướng về f7.", "Chuẩn bị phá trung tâm bằng d4 khi quân đã sẵn sàng.", "Mở vị trí để các quân nhẹ hoạt động hiệu quả.", "Hoàn tất phát triển và giữ vua an toàn."],
    variants: [
      { id: "italian-classical", name: "Giuoco Piano", moves: ["e2e4","e7e5","g1f3","b8c6","f1c4","f8c5","c2c3","g8f6","d2d4","e5d4","c3d4","c5b4"] },
      { id: "italian-two-knights", name: "Hai Mã", moves: ["e2e4","e7e5","g1f3","b8c6","f1c4","g8f6","d2d3","f8c5","c2c3","d7d6","e1g1","e8g8"] },
      { id: "italian-evans-gambit", name: "Gambit Evans", moves: ["e2e4","e7e5","g1f3","b8c6","f1c4","f8c5","b2b4","c5b4","c2c3","b4a5","d2d4","e5d4"] },
    ],
  },
  {
    id: "ruy-lopez", name: "Ruy Lopez", side: "white", difficulty: "intermediate", eco: "C60–C99",
    summary: "Gây sức ép lên mã c6 và xây dựng trung tâm bền vững.",
    acceptedUci: "d2d4", mistakeUci: "a2a3",
    acceptedFeedback: "d4 là lựa chọn hợp lệ để tranh trung tâm, dù không đi vào cấu trúc Ruy Lopez.",
    mistakeExplanation: "Đi tốt biên trước khi phát triển quân làm mất nhịp. Hãy tranh trung tâm trước.",
    moveNotes: ["Chiếm trung tâm bằng tốt e.", "Phát triển mã và gây sức ép lên tốt e5.", "Tượng gây áp lực lên mã bảo vệ trung tâm.", "Lùi tượng về ô an toàn mà vẫn duy trì sức ép.", "Nhập thành để kết nối xe và bảo vệ vua.", "Chuẩn bị củng cố trung tâm bằng xe và tốt cánh hậu."],
    variants: [
      { id: "ruy-morphy-defense", name: "Phòng thủ Morphy", moves: ["e2e4","e7e5","g1f3","b8c6","f1b5","a7a6","b5a4","g8f6","e1g1","f8e7","f1e1","b7b5"] },
      { id: "ruy-exchange", name: "Biến đổi quân", moves: ["e2e4","e7e5","g1f3","b8c6","f1b5","a7a6","b5c6","d7c6","d2d4","e5d4","d1d4","d8d4"] },
      { id: "ruy-berlin", name: "Phòng thủ Berlin", moves: ["e2e4","e7e5","g1f3","b8c6","f1b5","g8f6","e1g1","f6e4","d2d4","e4d6","b5c6","d7c6"] },
    ],
  },
  {
    id: "scotch-game", name: "Scotch Game", side: "white", difficulty: "beginner", eco: "C45",
    summary: "Mở trung tâm sớm để tạo thế chủ động và không gian cho quân.",
    acceptedUci: "d2d4", mistakeUci: "a2a3",
    acceptedFeedback: "d4 cũng tranh trung tâm tốt, nhưng tạo thành khai cuộc khác.",
    mistakeExplanation: "Tốt biên chưa giúp tranh trung tâm. Hãy ưu tiên e4 và phát triển quân.",
    moveNotes: ["Chiếm trung tâm và chuẩn bị mở cột d.", "Phát triển mã trước khi đẩy tốt trung tâm.", "Đổi tốt để mở trung tâm sớm.", "Dùng mã lấy lại tốt và chiếm ô trung tâm.", "Phát triển quân nhẹ, đồng thời bảo vệ trung tâm.", "Chọn cách tiếp tục phát triển thay vì đẩy tốt vô cớ."],
    variants: [
      { id: "scotch-main-line", name: "Biến chính", moves: ["e2e4","e7e5","g1f3","b8c6","d2d4","e5d4","f3d4","g8f6","b1c3","d7d5","d4c6","b7c6"] },
      { id: "scotch-gambit", name: "Gambit Scotch", moves: ["e2e4","e7e5","g1f3","b8c6","d2d4","e5d4","f1c4","g8f6","e4e5","d7d5","e5f6","d5c4"] },
      { id: "scotch-steinitz", name: "Biến Steinitz", moves: ["e2e4","e7e5","g1f3","b8c6","d2d4","e5d4","f3d4","d7d6","b1c3","c8d7","c1e3","g8f6"] },
    ],
  },
  {
    id: "queens-gambit", name: "Queen's Gambit", side: "white", difficulty: "beginner", eco: "D30–D69",
    summary: "Dùng tốt c để tranh quyền kiểm soát trung tâm d4–e4.",
    acceptedUci: "e2e4", mistakeUci: "a2a3",
    acceptedFeedback: "e4 là nước mở đầu hoàn toàn tốt; nó chỉ dẫn đến khai cuộc khác.",
    mistakeExplanation: "Đi tốt biên trước khi tranh trung tâm nhường không gian cho Đen.",
    moveNotes: ["Chiếm trung tâm bằng tốt d.", "Thách thức trung tâm bằng tốt c.", "Phát triển mã và hỗ trợ ô d5.", "Phát triển tượng để ghim hoặc gây sức ép lên mã.", "Củng cố trung tâm và mở đường nhập thành.", "Hoàn tất phát triển quân nhẹ."],
    variants: [
      { id: "qg-declined", name: "Queen's Gambit Declined", moves: ["d2d4","d7d5","c2c4","e7e6","b1c3","g8f6","c1g5","f8e7","e2e3","e8g8","g1f3","h7h6"] },
      { id: "qg-slav", name: "Phòng thủ Slav", moves: ["d2d4","d7d5","c2c4","c7c6","g1f3","g8f6","b1c3","d5c4","a2a4","c8f5","e2e3","e7e6"] },
      { id: "qg-accepted", name: "Queen's Gambit Accepted", moves: ["d2d4","d7d5","c2c4","d5c4","e2e3","g8f6","f1c4","e7e6","g1f3","c7c5","e1g1","b8c6"] },
    ],
  },
  {
    id: "london-system", name: "London System", side: "white", difficulty: "beginner", eco: "D00–D09",
    summary: "Phát triển tượng lên f4 và xây dựng hệ thống chắc chắn.",
    acceptedUci: "e2e4", mistakeUci: "a2a3",
    acceptedFeedback: "e4 cũng là cách chiếm trung tâm, nhưng không tạo thành hệ thống London.",
    mistakeExplanation: "Đi tốt biên trước khi phát triển làm mất nhịp quan trọng của khai cuộc.",
    moveNotes: ["Chiếm trung tâm bằng tốt d.", "Đưa tượng c1 ra ngoài chuỗi tốt.", "Củng cố trung tâm và mở đường cho tượng f1.", "Xây dựng cấu trúc tốt hỗ trợ tượng f4.", "Đưa mã đến ô phát triển tự nhiên.", "Tiếp tục hoàn thiện thế trận trước khi mở trung tâm."],
    variants: [
      { id: "london-classical", name: "Biến cổ điển", moves: ["d2d4","d7d5","c1f4","g8f6","e2e3","e7e6","f1d3","c7c5","c2c3","b8c6","b1d2","f8d6"] },
      { id: "london-kings-indian", name: "Fianchetto King's Indian", moves: ["d2d4","g8f6","c1f4","g7g6","e2e3","f8g7","c2c3","e8g8","b1d2","d7d6","g1f3","c7c5"] },
      { id: "london-queenside", name: "Đòn cánh hậu", moves: ["d2d4","d7d5","c1f4","c7c5","e2e3","b8c6","c2c3","d8b6","d1b3","c5c4","b3c2","c8f5"] },
    ],
  },
  {
    id: "vienna-game", name: "Vienna Game", side: "white", difficulty: "intermediate", eco: "C25–C29",
    summary: "Phát triển mã c3 linh hoạt và có thể hỗ trợ đòn f-pawn.",
    acceptedUci: "d2d4", mistakeUci: "a2a3",
    acceptedFeedback: "d4 là cách mở trung tâm tốt, nhưng sẽ chuyển sang khai cuộc khác.",
    mistakeExplanation: "Tốt biên không gây sức ép lên trung tâm. Hãy phát triển hoặc chiếm không gian.",
    moveNotes: ["Chiếm trung tâm và mở đường phát triển.", "Phát triển mã đến c3, hỗ trợ các ô trung tâm.", "Chuẩn bị mở cánh vua bằng tốt f.", "Phát triển quân và giữ trung tâm vững.", "Đưa tượng ra vị trí chủ động.", "Củng cố trung tâm trước khi triển khai kế hoạch tiếp theo."],
    variants: [
      { id: "vienna-falkbeer", name: "Biến Falkbeer", moves: ["e2e4","e7e5","b1c3","b8c6","f2f4","f8c5","g1f3","d7d6","f1c4","g8f6","d2d3","c8g4"] },
      { id: "vienna-two-knights", name: "Hai Mã", moves: ["e2e4","e7e5","b1c3","g8f6","f1c4","f6e4","d1h5","e4d6","c4b3","b8c6","g1f3","f8e7"] },
      { id: "vienna-fianchetto", name: "Gambit Vienna", moves: ["e2e4","e7e5","b1c3","b8c6","f2f4","e5f4","g1f3","g7g5","d2d4","g5g4","c1f4","g8f6"] },
    ],
  },
  {
    id: "english-opening", name: "English Opening", side: "white", difficulty: "intermediate", eco: "A10–A39",
    summary: "Kiểm soát ô d5 từ cánh và chuyển thế linh hoạt vào trung cuộc.",
    acceptedUci: "d2d4", mistakeUci: "a2a3",
    acceptedFeedback: "d4 là lựa chọn trung tâm mạnh, nhưng không còn là English Opening.",
    mistakeExplanation: "Tốt biên chưa giúp kiểm soát d5. Hãy phát triển thế trận từ trung tâm hoặc cánh.",
    moveNotes: ["Kiểm soát d5 từ cánh thay vì chiếm trung tâm ngay.", "Phát triển mã để tăng sức ép lên trung tâm.", "Chuẩn bị fianchetto và kiểm soát đường chéo dài.", "Mở cột c hoặc d để quân hoạt động.", "Đưa tượng lên đường chéo dài.", "Hoàn thiện phát triển và giữ các lựa chọn linh hoạt."],
    variants: [
      { id: "english-symmetrical", name: "Đối xứng", moves: ["c2c4","c7c5","b1c3","b8c6","g2g3","g7g6","f1g2","f8g7","g1f3","g8f6","e1g1","e8g8"] },
      { id: "english-reversed-sicilian", name: "Sicilian đảo màu", moves: ["c2c4","e7e5","b1c3","g8f6","g2g3","d7d5","c4d5","f6d5","f1g2","d5b6","g1f3","b8c6"] },
      { id: "english-queens-indian", name: "Chuyển thế Queen's Indian", moves: ["c2c4","e7e6","b1c3","d7d5","c4d5","e6d5","d2d4","g8f6","g1f3","f8e7","c1g5","e8g8"] },
    ],
  },
  {
    id: "kings-gambit", name: "King's Gambit", side: "white", difficulty: "advanced", eco: "C30–C39",
    summary: "Hy sinh tốt f để mở cột f và giành nhịp phát triển.",
    acceptedUci: "d2d4", mistakeUci: "a2a3",
    acceptedFeedback: "d4 là nước mở trung tâm hợp lý, nhưng không dẫn đến King's Gambit.",
    mistakeExplanation: "Đi tốt biên không tạo được đòn tấn công. Hãy ưu tiên trung tâm và phát triển quân.",
    moveNotes: ["Chiếm trung tâm để mở đường cho gambit.", "Đẩy tốt f để đổi lợi thế vật chất lấy nhịp phát triển.", "Phát triển mã và chuẩn bị nhập thành nhanh.", "Mở cột h hoặc d để tạo sức ép.", "Đưa quân tấn công đến các ô hoạt động.", "Tiếp tục phát triển và giữ thế chủ động."],
    variants: [
      { id: "kings-gambit-kings-knight", name: "Biến quân Mã", moves: ["e2e4","e7e5","f2f4","e5f4","g1f3","g7g5","h2h4","g5g4","f3e5","g8f6","f1c4","d7d5"] },
      { id: "kings-gambit-bishops", name: "Gambit Bishop", moves: ["e2e4","e7e5","f2f4","d7d5","e4d5","e5e4","d2d3","g8f6","d3e4","f6e4","g1f3","f8c5"] },
      { id: "kings-gambit-falkbeer", name: "Phản gambit Falkbeer", moves: ["e2e4","e7e5","f2f4","e5f4","g1f3","d7d6","d2d4","g7g5","h2h4","g5g4","f3g5","h7h6"] },
    ],
  },
  {
    id: "sicilian-defense", name: "Sicilian Defense", side: "black", difficulty: "intermediate", eco: "B20–B99",
    summary: "Phản công cánh hậu và tạo thế bất đối xứng ngay từ đầu.", setupUci: "e2e4",
    acceptedUci: "e7e5", mistakeUci: "a7a6",
    acceptedFeedback: "...e5 là lựa chọn hợp lệ, nhưng tạo cấu trúc mở khác với Sicilian.",
    mistakeExplanation: "...a6 chưa tranh trung tâm. Hãy phản công ngay bằng tốt c.",
    moveNotes: ["Phản công trung tâm từ cánh hậu.", "Phát triển mã và tăng sức ép lên d4.", "Chuẩn bị đổi tốt trung tâm vào thời điểm thuận lợi.", "Phát triển mã đến ô trung tâm mạnh.", "Củng cố cánh hậu hoặc chuẩn bị đẩy ...e5.", "Mở trung tâm khi quân đã sẵn sàng."],
    variants: [
      { id: "sicilian-najdorf", name: "Najdorf", moves: ["c7c5","g1f3","d7d6","d2d4","c5d4","f3d4","g8f6","b1c3","a7a6","c1e3","e7e5"] },
      { id: "sicilian-dragon", name: "Dragon", moves: ["c7c5","g1f3","d7d6","d2d4","c5d4","f3d4","g8f6","b1c3","g7g6","c1e3","f8g7"] },
      { id: "sicilian-sveshnikov", name: "Sveshnikov", moves: ["c7c5","g1f3","b8c6","d2d4","c5d4","f3d4","g8f6","b1c3","e7e5","d4b5","d7d6"] },
    ],
  },
  {
    id: "french-defense", name: "French Defense", side: "black", difficulty: "beginner", eco: "C00–C19",
    summary: "Xây dựng chuỗi tốt trung tâm và phản công bằng ...c5.", setupUci: "e2e4",
    acceptedUci: "c7c6", mistakeUci: "a7a6",
    acceptedFeedback: "...c6 là nước chắc chắn nhưng dẫn đến cấu trúc Caro-Kann.",
    mistakeExplanation: "...a6 không thách thức trung tâm. Hãy hỗ trợ ...d5 bằng ...e6.",
    moveNotes: ["Chuẩn bị thách thức trung tâm bằng ...d5.", "Đặt tốt vào trung tâm để tạo chuỗi tốt.", "Phát triển quân và gây sức ép lên trung tâm Trắng.", "Chuẩn bị phản công bằng ...c5.", "Phát triển quân nhẹ và giữ cấu trúc tốt.", "Đổi quân trung tâm khi có lợi."],
    variants: [
      { id: "french-classical", name: "Classical", moves: ["e7e6","d2d4","d7d5","b1c3","g8f6","c1g5","f8b4","e4e5","h7h6","g5d2","b4c3","b2c3"] },
      { id: "french-advance", name: "Advance", moves: ["e7e6","d2d4","d7d5","e4e5","c7c5","c2c3","b8c6","g1f3","d8b6","f1d3","c5d4"] },
      { id: "french-winawer", name: "Winawer", moves: ["e7e6","d2d4","d7d5","b1c3","f8b4","e4e5","c7c5","a2a3","b4c3","b2c3","b8c6"] },
    ],
  },
  {
    id: "caro-kann", name: "Caro-Kann Defense", side: "black", difficulty: "beginner", eco: "B10–B19",
    summary: "Hỗ trợ ...d5 bằng tốt c6 và phát triển thế trận vững chắc.", setupUci: "e2e4",
    acceptedUci: "e7e6", mistakeUci: "a7a6",
    acceptedFeedback: "...e6 là cách phòng thủ chắc chắn, nhưng hình thành French Defense.",
    mistakeExplanation: "...a6 không tranh trung tâm. Hãy chuẩn bị ...d5 bằng ...c6.",
    moveNotes: ["Hỗ trợ ...d5 mà không khóa tượng c8.", "Thách thức tốt trung tâm của Trắng.", "Phát triển quân nhẹ và giữ cấu trúc tốt vững.", "Đưa tượng ra ngoài chuỗi tốt trước khi đóng vị trí.", "Tạo sức ép lên trung tâm bằng ...c5 hoặc ...e6.", "Hoàn tất phát triển trước khi đổi quân."],
    variants: [
      { id: "caro-classical", name: "Classical", moves: ["c7c6","d2d4","d7d5","b1c3","d5e4","c3e4","c8f5","e4g3","f5g6","h2h4","h7h6"] },
      { id: "caro-advance", name: "Advance", moves: ["c7c6","d2d4","d7d5","e4e5","c8f5","g1f3","e7e6","f1e2","c6c5","e1g1","b8c6"] },
      { id: "caro-exchange", name: "Exchange", moves: ["c7c6","d2d4","d7d5","e4d5","c6d5","c2c4","g8f6","b1c3","e7e6","g1f3","f8b4"] },
    ],
  },
  {
    id: "scandinavian-defense", name: "Scandinavian Defense", side: "black", difficulty: "beginner", eco: "B01",
    summary: "Thách thức trung tâm ngay lập tức bằng ...d5.", setupUci: "e2e4",
    acceptedUci: "c7c6", mistakeUci: "a7a6",
    acceptedFeedback: "...c6 vẫn là nước hợp lệ, nhưng tạo cấu trúc Caro-Kann thay vì Scandinavian.",
    mistakeExplanation: "...a6 bỏ lỡ cơ hội thách thức tốt e4 ngay lập tức.",
    moveNotes: ["Thách thức tốt e4 ngay bằng ...d5.", "Dùng hậu hoặc mã để lấy lại tốt trung tâm.", "Phát triển mã và gây sức ép lên trung tâm.", "Chiếm không gian hoặc phát triển quân nhẹ.", "Tạo cấu trúc tốt chắc chắn.", "Hoàn tất phát triển và chuẩn bị nhập thành."],
    variants: [
      { id: "scandi-queen", name: "Hệ hậu ...Qa5", moves: ["d7d5","e4d5","d8d5","b1c3","d5a5","d2d4","g8f6","g1f3","c7c6","f1c4","c8f5"] },
      { id: "scandi-modern", name: "Hệ thống hiện đại", moves: ["d7d5","e4d5","g8f6","d2d4","f6d5","g1f3","g7g6","c2c4","d5b6","b1c3","f8g7"] },
      { id: "scandi-icelandic", name: "Hệ chắc chắn", moves: ["d7d5","e4d5","d8d5","g1f3","g8f6","d2d4","c8g4","f1e2","b8c6","e1g1","g4f3"] },
    ],
  },
  {
    id: "kings-indian-defense", name: "King's Indian Defense", side: "black", difficulty: "intermediate", eco: "E60–E99",
    summary: "Cho đối thủ chiếm trung tâm rồi chuẩn bị phản công bằng ...e5 hoặc ...c5.", setupUci: "d2d4",
    acceptedUci: "d7d5", mistakeUci: "a7a6",
    acceptedFeedback: "...d5 là cách tranh trung tâm tốt, nhưng dẫn đến cấu trúc khai cuộc khác.",
    mistakeExplanation: "...a6 không phát triển quân và không phản công trung tâm. Hãy bắt đầu bằng ...Nf6.",
    moveNotes: ["Phát triển mã và kiểm soát e4.", "Chuẩn bị fianchetto tượng cánh vua.", "Đưa tượng lên đường chéo dài.", "Hỗ trợ trung tâm bằng ...d6.", "Nhập thành để bảo vệ vua.", "Phản công trung tâm bằng ...e5 hoặc ...c5."],
    variants: [
      { id: "kid-classical", name: "Classical", moves: ["g8f6","c2c4","g7g6","b1c3","f8g7","e2e4","d7d6","g1f3","e8g8","f1e2","e7e5"] },
      { id: "kid-samisch", name: "Sämisch", moves: ["g8f6","c2c4","g7g6","b1c3","f8g7","e2e4","d7d6","f2f3","e8g8","c1e3","c7c5"] },
      { id: "kid-four-pawns", name: "Four Pawns Attack", moves: ["g8f6","c2c4","g7g6","b1c3","f8g7","e2e4","d7d6","f2f4","e8g8","g1f3","c7c5"] },
    ],
  },
  {
    id: "nimzo-indian-defense", name: "Nimzo-Indian Defense", side: "black", difficulty: "advanced", eco: "E20–E59",
    summary: "Ghim mã c3 và đổi lợi thế cặp tượng lấy cấu trúc tốt của Trắng.", setupUci: "d2d4",
    acceptedUci: "e7e6", mistakeUci: "a7a6",
    acceptedFeedback: "...e6 là nước phát triển hợp lý, nhưng chưa ghim mã c3 như Nimzo-Indian.",
    mistakeExplanation: "...a6 không khai thác thế đứng của mã c3. Hãy phát triển mã và ghim quân đối phương.",
    moveNotes: ["Phát triển mã và kiểm soát e4.", "Mở đường cho tượng c8 và hỗ trợ ...Bb4.", "Ghim mã c3 để gây sức ép lên trung tâm.", "Chọn cấu trúc phù hợp trước khi đổi tượng.", "Phản công trung tâm bằng ...d5 hoặc ...c5.", "Hoàn tất phát triển quân trước khi mở vị trí."],
    variants: [
      { id: "nimzo-classical", name: "Classical", moves: ["g8f6","c2c4","e7e6","b1c3","f8b4","e2e3","d7d5","f1d3","c7c5","g1f3","c5d4"] },
      { id: "nimzo-rubinstein", name: "Rubinstein", moves: ["g8f6","c2c4","e7e6","b1c3","f8b4","a2a3","b4c3","b2c3","d7d5","e2e3","c7c5"] },
      { id: "nimzo-4qc2", name: "4.Qc2", moves: ["g8f6","c2c4","e7e6","b1c3","f8b4","d1c2","d7d5","c4d5","e6d5","c1d2","b4e7"] },
    ],
  },
  {
    id: "slav-defense", name: "Slav Defense", side: "black", difficulty: "intermediate", eco: "D10–D19",
    summary: "Bảo vệ tốt d5 bằng ...c6 mà vẫn mở đường phát triển tượng c8.", setupUci: "d2d4",
    acceptedUci: "g8f6", mistakeUci: "a7a6",
    acceptedFeedback: "...Nf6 là nước phát triển tốt, nhưng chưa tạo cấu trúc Slav.",
    mistakeExplanation: "...a6 chưa bảo vệ trung tâm. Hãy xây dựng thế trận bằng ...d5 và ...c6.",
    moveNotes: ["Chiếm trung tâm bằng ...d5.", "Bảo vệ tốt d5 mà vẫn mở đường cho tượng c8.", "Phát triển mã đến ô tự nhiên.", "Phát triển quân trước khi lấy tốt c4.", "Chuẩn bị phát triển tượng c8 ra ngoài chuỗi tốt.", "Chọn thời điểm thích hợp để đổi hoặc giữ trung tâm."],
    variants: [
      { id: "slav-main-line", name: "Biến chính", moves: ["d7d5","c2c4","c7c6","g1f3","g8f6","b1c3","d5c4","a2a4","c8f5","e2e3","e7e6"] },
      { id: "slav-semi-slav", name: "Semi-Slav", moves: ["d7d5","c2c4","c7c6","b1c3","g8f6","e2e3","e7e6","g1f3","b8d7","f1d3","d5c4"] },
      { id: "slav-exchange", name: "Biến đổi quân", moves: ["d7d5","c2c4","c7c6","g1f3","g8f6","e2e3","c8f5","b1c3","e7e6","f3h4","f5g6"] },
    ],
  },
];

const openingNamesVi: Record<string, string> = {
  "italian-game": "Khai cuộc Ý", "ruy-lopez": "Khai cuộc Ruy Lopez", "scotch-game": "Khai cuộc Scotch",
  "queens-gambit": "Gambit Hậu", "london-system": "Hệ thống London", "vienna-game": "Khai cuộc Vienna",
  "english-opening": "Khai cuộc Anh", "kings-gambit": "Gambit Vua", "sicilian-defense": "Phòng thủ Sicilian",
  "french-defense": "Phòng thủ Pháp", "caro-kann": "Phòng thủ Caro-Kann", "scandinavian-defense": "Phòng thủ Scandinavian",
  "kings-indian-defense": "Phòng thủ Ấn Độ của Vua", "nimzo-indian-defense": "Phòng thủ Nimzo-Ấn Độ", "slav-defense": "Phòng thủ Slav",
};

const openingSummariesEn: Record<string, string> = {
  "italian-game": "Develop the bishop quickly, control the center, and prepare to castle.",
  "ruy-lopez": "Pressure the c6-knight and build a durable central position.",
  "scotch-game": "Open the center early to gain initiative and room for your pieces.",
  "queens-gambit": "Use the c-pawn to contest the d4–e4 center.",
  "london-system": "Develop the c1-bishop to f4 and build a reliable setup.",
  "vienna-game": "Develop the knight to c3 and keep the option of supporting an f-pawn advance.",
  "english-opening": "Control d5 from the flank and keep a flexible route into the middlegame.",
  "kings-gambit": "Offer the f-pawn to open the f-file and gain development tempi.",
  "sicilian-defense": "Counterattack on the queenside and create an unbalanced game from the start.",
  "french-defense": "Build a central pawn chain and prepare the ...c5 counterattack.",
  "caro-kann": "Support ...d5 with ...c6 and develop into a solid position.",
  "scandinavian-defense": "Challenge the center immediately with ...d5.",
  "kings-indian-defense": "Let White occupy the center, then prepare ...e5 or ...c5.",
  "nimzo-indian-defense": "Pin the c3-knight and trade the bishop pair for structural targets.",
  "slav-defense": "Support d5 with ...c6 while keeping the c8-bishop free to develop.",
};

const lineTitles: Record<string, { en: string; vi: string }> = {
  "italian-classical": { en: "Giuoco Piano", vi: "Giuoco Piano" },
  "italian-two-knights": { en: "Two Knights", vi: "Hai Mã" },
  "italian-evans-gambit": { en: "Evans Gambit", vi: "Gambit Evans" },
  "ruy-morphy-defense": { en: "Morphy Defense", vi: "Phòng thủ Morphy" },
  "ruy-exchange": { en: "Exchange Variation", vi: "Biến đổi quân" },
  "ruy-berlin": { en: "Berlin Defense", vi: "Phòng thủ Berlin" },
  "scotch-main-line": { en: "Main Line", vi: "Biến chính" },
  "scotch-gambit": { en: "Scotch Gambit", vi: "Gambit Scotch" },
  "scotch-steinitz": { en: "Steinitz Variation", vi: "Biến Steinitz" },
  "qg-declined": { en: "Queen's Gambit Declined", vi: "Từ chối Gambit Hậu" },
  "qg-slav": { en: "Slav Defense", vi: "Phòng thủ Slav" },
  "qg-accepted": { en: "Queen's Gambit Accepted", vi: "Chấp nhận Gambit Hậu" },
  "london-classical": { en: "Classical Setup", vi: "Biến cổ điển" },
  "london-kings-indian": { en: "King's Indian Fianchetto", vi: "Fianchetto kiểu Ấn Độ của Vua" },
  "london-queenside": { en: "Queenside Pressure", vi: "Sức ép cánh hậu" },
  "vienna-falkbeer": { en: "Falkbeer Variation", vi: "Biến Falkbeer" },
  "vienna-two-knights": { en: "Two Knights", vi: "Hai Mã" },
  "vienna-fianchetto": { en: "Vienna Gambit", vi: "Gambit Vienna" },
  "english-symmetrical": { en: "Symmetrical", vi: "Đối xứng" },
  "english-reversed-sicilian": { en: "Reversed Sicilian", vi: "Sicilian đảo màu" },
  "english-queens-indian": { en: "Queen's Indian Transposition", vi: "Chuyển thế Queen's Indian" },
  "kings-gambit-kings-knight": { en: "King's Knight Gambit", vi: "Gambit Mã Vua" },
  "kings-gambit-bishops": { en: "Bishop's Gambit", vi: "Gambit Tượng" },
  "kings-gambit-falkbeer": { en: "Falkbeer Countergambit", vi: "Phản gambit Falkbeer" },
  "sicilian-najdorf": { en: "Najdorf", vi: "Najdorf" },
  "sicilian-dragon": { en: "Dragon", vi: "Dragon" },
  "sicilian-sveshnikov": { en: "Sveshnikov", vi: "Sveshnikov" },
  "french-classical": { en: "Classical", vi: "Classical" },
  "french-advance": { en: "Advance", vi: "Advance" },
  "french-winawer": { en: "Winawer", vi: "Winawer" },
  "caro-classical": { en: "Classical", vi: "Classical" },
  "caro-advance": { en: "Advance", vi: "Advance" },
  "caro-exchange": { en: "Exchange", vi: "Exchange" },
  "scandi-queen": { en: "Queen System (...Qa5)", vi: "Hệ hậu (...Qa5)" },
  "scandi-modern": { en: "Modern System", vi: "Hệ thống hiện đại" },
  "scandi-icelandic": { en: "Solid System", vi: "Hệ thống chắc chắn" },
  "kid-classical": { en: "Classical", vi: "Classical" },
  "kid-samisch": { en: "Sämisch", vi: "Sämisch" },
  "kid-four-pawns": { en: "Four Pawns Attack", vi: "Tấn công Bốn Tốt" },
  "nimzo-classical": { en: "Classical", vi: "Classical" },
  "nimzo-rubinstein": { en: "Rubinstein", vi: "Rubinstein" },
  "nimzo-4qc2": { en: "4.Qc2", vi: "4.Qc2" },
  "slav-main-line": { en: "Main Line", vi: "Biến chính" },
  "slav-semi-slav": { en: "Semi-Slav", vi: "Semi-Slav" },
  "slav-exchange": { en: "Exchange Variation", vi: "Biến đổi quân" },
};

function englishMoveReason(move: { san: string; piece: string }, lineName: string): string {
  if (move.san === "O-O" || move.san === "O-O-O") return `${move.san} secures the king and connects the rooks.`;
  const reason = move.piece === "n"
    ? "Develop the knight toward the center and increase its influence."
    : move.piece === "b"
      ? "Develop the bishop onto an active diagonal."
      : move.piece === "p"
        ? "Use the pawn to contest or reinforce central squares."
        : "Improve the piece while keeping the position coordinated.";
  return `${reason} The ${lineName} line shows one way to carry out this plan.`;
}

function moveOrThrow(game: Chess, uci: string, context: string) {
  const move = applyUci(game, uci);
  if (!move) throw new Error(`Illegal move ${uci} in ${context} (${game.fen()})`);
  return move;
}

const dataDir = resolve(process.cwd(), "src/features/opening-practice/data");
const lineDir = join(dataDir, "lines");
mkdirSync(lineDir, { recursive: true });
const index: OpeningMeta[] = [];
const generated: OpeningLine[] = [];

for (const seed of seeds) {
  const { setupUci, acceptedUci, mistakeUci, acceptedFeedback, mistakeExplanation, moveNotes, variants } = seed;
  index.push({
    id: seed.id,
    name: seed.name,
    nameVi: openingNamesVi[seed.id],
    side: seed.side,
    difficulty: seed.difficulty,
    eco: seed.eco,
    summary: openingSummariesEn[seed.id],
    summaryVi: seed.summary,
    lineIds: variants.map((variant) => variant.id),
  });
  for (const variant of variants) {
    const lineTitle = lineTitles[variant.id] ?? { en: variant.name, vi: variant.name };
    const game = new Chess(DEFAULT_POSITION);
    if (setupUci) moveOrThrow(game, setupUci, `${seed.id} setup`);
    const startingFen = game.fen();
    const nodes: MoveNode[] = [];
    let ply = 0;
    let learnerMove = 0;
    while (ply < variant.moves.length) {
      if (game.turn() !== (seed.side === "white" ? "w" : "b")) {
        throw new Error(`Unexpected side to move at ${seed.id}/${variant.id}, ply ${ply}`);
      }
      const fenKey = toFenKey(game.fen());
      const expectedUci = variant.moves[ply];
      const expected = moveOrThrow(game, expectedUci, `${seed.id}/${variant.id}`);
      const nodeId = nodeIdFor(seed.id, fenKey);
      const opponentReplies: MoveNode["opponentReplies"] = [];
      if (ply + 1 < variant.moves.length) {
        const replyFenKey = toFenKey(game.fen());
        const replyUci = variant.moves[ply + 1];
        moveOrThrow(game, replyUci, `${seed.id}/${variant.id} reply`);
        const nextNodeId = ply + 2 < variant.moves.length
          ? nodeIdFor(seed.id, game.fen())
          : undefined;
        opponentReplies.push({
          afterUci: expectedUci,
          fenKey: replyFenKey,
          uci: replyUci,
          weight: 1,
          lineId: variant.id,
          ...(nextNodeId ? { nextNodeId } : {}),
        });
      }
      const firstLearnerMove = learnerMove === 0;
      const moveText = `Nước ${expected.san}: `;
      nodes.push({
        id: nodeId,
        openingId: seed.id,
        lineId: variant.id,
        fenKey,
        expectedUci,
        expectedByLine: { [variant.id]: expectedUci },
        ...(opponentReplies[0]?.nextNodeId ? { nextNodeId: opponentReplies[0].nextNodeId } : {}),
        acceptedAlternatives: firstLearnerMove
          ? [{
              uci: acceptedUci,
              feedback: {
                en: "This is a sound legal move, but it leads to a different opening structure.",
                vi: acceptedFeedback,
              },
            }]
          : [],
        commonMistakes: firstLearnerMove
          ? [{
              uci: mistakeUci,
              explanation: {
                en: "This flank pawn does little to contest the center. Develop a piece or challenge the center first.",
                vi: mistakeExplanation,
              },
            }]
          : [],
        opponentReplies,
        explanation: {
          en: `${expected.san}: ${englishMoveReason(expected, lineTitle.en)}`,
          vi: `${moveText}${moveNotes[learnerMove % moveNotes.length]} ${lineTitle.vi} là một cách tiếp tục phổ biến.`,
        },
        arrows: [{ from: expectedUci.slice(0, 2), to: expectedUci.slice(2, 4), color: "#d9a84e" }],
        highlights: [expectedUci.slice(0, 2), expectedUci.slice(2, 4)],
      });
      ply += opponentReplies.length ? 2 : 1;
      learnerMove += 1;
    }

    const line: OpeningLine = {
      id: variant.id,
      openingId: seed.id,
      name: lineTitle.en,
      nameVi: lineTitle.vi,
      fullMoves: 6,
      startingFen,
      rootNodeId: nodes[0].id,
      nodes,
    };
    generated.push(line);
    writeFileSync(join(lineDir, `${variant.id}.json`), `${JSON.stringify(line, null, 2)}\n`, "utf8");
  }
}

writeFileSync(join(dataDir, "openings-index.json"), `${JSON.stringify(index, null, 2)}\n`, "utf8");
const imports = generated.map((line, i) => `import line${i} from "./lines/${line.id}.json";`).join("\n");
const registry = [
  'import index from "./openings-index.json";',
  'import type { OpeningLine, OpeningMeta } from "../types/opening.types";',
  imports,
  "",
  "export const openings = index as OpeningMeta[];",
  `export const openingLines: Record<string, OpeningLine> = { ${generated.map((line, i) => `"${line.id}": line${i} as OpeningLine`).join(", ")} };`,
  "export const allOpeningLines = Object.values(openingLines);",
  "",
].join("\n");
writeFileSync(join(dataDir, "openingData.ts"), registry, "utf8");
console.log(`Generated ${index.length} openings and ${generated.length} six-move lines.`);

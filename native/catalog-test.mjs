// Generate Windows UI Automation actions from the same content used for the build.
// chess.js predicts the square labels independently of the native rules engine.
import { execFileSync } from 'node:child_process';
import { Chess } from 'chess.js';

const data = JSON.parse(execFileSync(process.execPath, [
  '../node_modules/tsx/dist/cli.mjs', 'catalog.mts',
], { cwd: new URL('.', import.meta.url), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));
const pieces = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };

function sequence(fen, moves) {
  const board = new Chess(fen);
  function label(square) {
    const piece = board.get(square);
    if (!piece) return square;
    return `${square} ${piece.color === 'w' ? 'White' : 'Black'} ${pieces[piece.type]}`;
  }
  function play(uci) {
    board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  }
  const actions = [];
  for (let i = 0; i < moves.length; i += 2) {
    const move = moves[i];
    const origin = move.slice(0, 2);
    const from = label(origin);
    const to = label(move.slice(2, 4));
    play(move);
    if (moves[i + 1]) play(moves[i + 1]);
    actions.push({ from, to, promotion: pieces[move[4]], after: label(origin) });
  }
  return actions;
}

const learn = data.course.map(lesson => ({
  id: lesson.id, ready: lesson.task.en, actions: sequence(lesson.fen, [lesson.expected]),
}));
const openings = data.variations.map(line => {
  const root = data.graph[line.rootNodeId];
  const moves = [];
  for (const id of line.nodes) {
    const node = data.graph[id];
    const move = node.expectedByLine?.[line.id] ?? node.expectedUci;
    moves.push(move);
    const reply = node.opponentReplies.find(r => r.lineId === line.id && r.afterUci === move);
    if (reply) moves.push(reply.uci);
  }
  return { id: line.id, ready: root.explanation.en, actions: sequence(`${root.fenKey} 0 1`, moves) };
});
const puzzles = data.tactics.map((puzzle, i) => ({
  id: puzzle.id,
  ready: `#${String(i + 1).padStart(4, '0')}   /   ${puzzle.rating || 'Warm-up'}`,
  actions: sequence(puzzle.fen, puzzle.lines[0]),
}));
// PowerShell may read a child process with the current OEM code page. Preserve
// non-ASCII punctuation in the exact names used by Windows UI Automation.
const json = JSON.stringify({ learn, openings, puzzles });
process.stdout.write(json.replace(/[^\x00-\x7f]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`));

import { h, clear } from '../dom';
import { Board, posFromFen, fenOf, uciToSan, parseUci, INITIAL_FEN, type Color } from '../chess';
import { engine, whiteCp, winPct } from '../engine';
import { explorer } from '../lichess';
import { settings } from '../store';
import { queueReview } from './review';
import { coachPanel, type CoachPanel } from '../coachPanel';

let board: Board;
let history: { fen: string; uci: string; san: string }[] = [];
let userColor: Color = 'white';
let rating = 1650;
let over = false;
let thinking = false;
let log: HTMLElement;
let status: HTMLElement;
let movesEl: HTMLElement;
let coach: CoachPanel;
let token = 0; // invalidates in-flight opponent moves after new game / takeback

export function mountPlay(el: HTMLElement) {
  const boardEl = h('div', { class: 'cg-wrap' });
  const colorSel = h('select', {}, h('option', { value: 'white' }, 'Play White'), h('option', { value: 'black' }, 'Play Black'), h('option', { value: 'random' }, 'Random colour'));
  const ratingIn = h('input', { type: 'number', min: 600, max: 2500, step: 50, value: String(settings.rating) });
  status = h('div', { class: 'status' });
  log = h('div', { class: 'log' });
  movesEl = h('div', { class: 'moves' });
  coach = coachPanel({ getFen: () => fenOf(board.pos), student: () => userColor, showArrows: a => board.arrows(a) });
  clear(el).append(
    h('div', { class: 'layout' },
      h('div', { class: 'boardcol' }, h('div', { class: 'boardrow' }, boardEl), status),
      h('div', { class: 'side' },
        h('h2', {}, 'Play a human-like opponent'),
        h('p', { class: 'muted' }, 'In the opening the bot plays the moves real Lichess players at your level actually chose (Lichess opening explorer, weighted by popularity). After that it uses Stockfish but picks among several candidate moves the way a human of the chosen rating tends to, so it makes believable mistakes instead of perfect moves.'),
        h('div', { class: 'row' }, colorSel, h('label', {}, 'Opponent rating ', ratingIn)),
        h('div', { class: 'row' },
          h('button', { class: 'primary', onclick: () => newGame(colorSel.value, +ratingIn.value) }, 'New game'),
          h('button', { onclick: takeback }, 'Takeback'),
          h('button', { onclick: hint }, 'Hint'),
          h('button', { onclick: resign }, 'Resign'),
        ),
        movesEl,
        coach.el,
        h('h3', {}, 'Opponent\'s thinking'),
        log,
        h('p', { class: 'small muted' }, 'Want the real Maia neural network? Challenge the Maia bots on Lichess: ',
          h('a', { href: 'https://lichess.org/@/maia1', target: '_blank' }, 'maia1'), ', ',
          h('a', { href: 'https://lichess.org/@/maia5', target: '_blank' }, 'maia5'), ', ',
          h('a', { href: 'https://lichess.org/@/maia9', target: '_blank' }, 'maia9'), ', then review that game here.'),
      ),
    ),
  );
  board = new Board(boardEl, { onMove: onUserMove });
  newGame('white', settings.rating);
}

function newGame(color: string, r: number) {
  token++;
  userColor = color === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : (color as Color);
  rating = r || 1650;
  history = [];
  over = false;
  thinking = false;
  board.playable = userColor;
  board.cg.set({ orientation: userColor });
  board.setFen(INITIAL_FEN);
  board.arrows([]);
  clear(log);
  renderMoves();
  setStatus(`New game. You play ${userColor}. Opponent ≈ ${rating}.`);
  if (userColor === 'black') opponentMove();
}

function setStatus(s: string) {
  status.textContent = s;
}

function renderMoves() {
  coach.reset();
  clear(movesEl);
  history.forEach((m, i) => {
    if (i % 2 === 0) movesEl.append(h('span', { class: 'mvnum' }, `${i / 2 + 1}.`));
    movesEl.append(h('span', { class: 'mv' }, m.san));
  });
  movesEl.scrollTop = movesEl.scrollHeight;
}

function apply(uci: string) {
  const fen = fenOf(board.pos);
  const san = uciToSan(board.pos, uci);
  history.push({ fen, uci, san });
  board.play(uci);
  board.arrows([]);
  renderMoves();
  checkEnd();
}

function onUserMove(uci: string) {
  if (over || thinking || board.pos.turn !== userColor) return;
  apply(uci);
  if (!over) opponentMove();
}

function checkEnd() {
  const pos = board.pos;
  if (!pos.isEnd()) return;
  over = true;
  board.playable = 'none';
  board.sync(history.at(-1)?.uci);
  const o = pos.outcome();
  const msg = !o?.winner ? 'Draw.' : o.winner === userColor ? 'Checkmate. You won!' : 'Checkmate. You lost.';
  endGame(msg);
}

function endGame(msg: string) {
  setStatus(msg);
  status.append(' ', h('button', { class: 'primary', onclick: reviewThis }, 'Review this game'));
}

function reviewThis() {
  queueReview({ id: `play-${Date.now()}`, label: `You vs bot (${rating})`, sans: history.map(m => m.san), userColor });
  window.dispatchEvent(new CustomEvent('nav', { detail: 'review' }));
}

function resign() {
  if (over || !history.length) return;
  over = true;
  token++;
  board.playable = 'none';
  board.sync(history.at(-1)?.uci);
  endGame('You resigned.');
}

function takeback() {
  if (!history.length) return;
  token++;
  thinking = false;
  over = false;
  // undo back to the last position where it's the user's turn
  let last = history.pop()!;
  if (posFromFen(last.fen).turn !== userColor && history.length) last = history.pop()!;
  board.playable = userColor;
  board.setFen(last.fen, history.at(-1)?.uci);
  renderMoves();
  setStatus('Move taken back.');
  if (board.pos.turn !== userColor) opponentMove();
}

async function hint() {
  if (over || board.pos.turn !== userColor) return;
  const a = await engine().analyse(fenOf(board.pos), 12);
  board.arrows([{ uci: a.bestmove, brush: 'blue' }]);
}

function logLine(text: string) {
  log.prepend(h('div', {}, text));
}

async function opponentMove() {
  const my = ++token;
  thinking = true;
  setStatus('Opponent is thinking…');
  const fen = fenOf(board.pos);
  const started = Date.now();
  const choice = await chooseHumanMove(fen, history.length, rating);
  const wait = 350 + Math.random() * 700 - (Date.now() - started);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  if (my !== token) return;
  thinking = false;
  logLine(`${Math.floor(history.length / 2) + 1}${history.length % 2 ? '…' : '.'} ${uciToSan(board.pos, choice.uci)}: ${choice.note}`);
  apply(choice.uci);
  if (!over) setStatus('Your move.');
}

/** Weighted random pick. */
function sample<T>(items: T[], weight: (t: T) => number): T {
  const ws = items.map(weight);
  let r = Math.random() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) if ((r -= ws[i]) <= 0) return items[i];
  return items[items.length - 1];
}

export async function chooseHumanMove(fen: string, ply: number, r: number): Promise<{ uci: string; note: string }> {
  // 1. Opening book from real games of players near this rating.
  let bookNote = '';
  if (ply < 30) {
    try {
      const ex = await explorer(fen, r);
      const total = ex.moves.reduce((s, m) => s + m.white + m.draws + m.black, 0);
      const pos = posFromFen(fen);
      const legal = ex.moves.filter(m => {
        const mv = parseUci(m.uci);
        return mv && pos.isLegal(mv);
      });
      if (total >= 25 && legal.length) {
        const games = (m: (typeof legal)[number]) => m.white + m.draws + m.black;
        const pick = sample(legal.filter(m => games(m) / total >= 0.01), games);
        const pct = Math.round((100 * games(pick)) / total);
        return { uci: pick.uci, note: `book move, chosen by ${pct}% of ${total.toLocaleString()} Lichess players near ${r}${ex.opening ? ` (${ex.opening.name})` : ''}` };
      }
    } catch {
      // The Lichess opening explorer needs a (free) Lichess token since 2025; fall back to the engine.
      bookNote = settings.lichessToken ? ' (opening book unavailable right now)' : ' (add a Lichess token in Settings to enable the human opening book)';
    }
  }
  // 2. Engine candidates, chosen with a rating-dependent error model.
  const pos = posFromFen(fen);
  const depth = r < 1200 ? 6 : r < 1600 ? 8 : r < 2000 ? 10 : 12;
  const a = await engine().analyse(fen, depth, 5);
  const white = pos.turn === 'white';
  const cands = a.lines.filter(l => l.pv[0]).map(l => {
    const cp = whiteCp(l, white);
    return { uci: l.pv[0], win: winPct(white ? cp : -cp) };
  });
  if (!cands.length) return { uci: a.bestmove, note: 'only move' + bookNote };
  const best = Math.max(...cands.map(c => c.win));
  const temp = Math.max(0.8, Math.min(12, (2500 - r) / 120)); // ≈7 win% at 1650
  const pick = sample(cands, c => Math.exp(-(best - c.win) / temp));
  const loss = Math.round(best - pick.win);
  const rank = cands.indexOf(pick) + 1;
  return { uci: pick.uci, note: (rank === 1 ? 'engine’s top choice' : `candidate #${rank} (${loss > 0 ? `−${loss}% vs best` : 'as good as best'}), a human-style choice`) + bookNote };
}

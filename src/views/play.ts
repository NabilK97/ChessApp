import { h, clear } from '../dom';
import { Board, posFromFen, fenOf, uciToSan, parseUci, INITIAL_FEN, type Color } from '../chess';
import { engine, whiteCp, winPct } from '../engine';
import { explorer } from '../lichess';
import { settings } from '../store';
import { queueReview } from './review';
import { maia, bookMoves, openingName, eloLabel } from '../maia';

let board: Board;
let history: { fen: string; uci: string; san: string }[] = [];
let userColor: Color = 'white';
let rating = 1650;
let over = false;
let thinking = false;
let log: HTMLElement;
let status: HTMLElement;
let movesEl: HTMLElement;
let maiaEl: HTMLElement;
let unsubMaia: (() => void) | undefined;
let style: 'natural' | 'top' = 'natural';
let token = 0; // invalidates in-flight opponent moves after new game / takeback

export function mountPlay(el: HTMLElement) {
  const boardEl = h('div', { class: 'cg-wrap' });
  const colorSel = h('select', {}, h('option', { value: 'white' }, 'Play White'), h('option', { value: 'black' }, 'Play Black'), h('option', { value: 'random' }, 'Random colour'));
  const styleSel = h('select', { title: 'How the bot picks among the moves Maia predicts', onchange: () => (style = styleSel.value as typeof style) },
    h('option', { value: 'natural' }, 'Natural variety'),
    h('option', { value: 'top' }, 'Always the most likely human move'),
  );
  styleSel.value = style;
  const ratingIn = h('input', { type: 'number', min: 600, max: 2500, step: 50, value: String(settings.rating) });
  status = h('div', { class: 'status' });
  log = h('div', { class: 'log' });
  movesEl = h('div', { class: 'moves' });
  maiaEl = h('div', { class: 'small muted' });
  clear(el).append(
    h('div', { class: 'layout' },
      h('div', { class: 'boardcol' }, h('div', { class: 'boardrow' }, boardEl), status),
      h('div', { class: 'side' },
        h('h2', {}, 'Play a human-like opponent'),
        h('p', { class: 'muted' }, 'The opponent is Maia-2, a neural network trained on millions of Lichess games to play the move a human of the chosen rating would play, mistakes included. It runs entirely in your browser. In the first moves it plays real opening choices of Lichess players at that level (opening explorer, needs a Lichess token in Settings) or common opening theory.'),
        maiaEl,
        h('div', { class: 'row' }, colorSel, h('label', {}, 'Opponent rating ', ratingIn), styleSel),
        h('div', { class: 'row' },
          h('button', { class: 'primary', onclick: () => newGame(colorSel.value, +ratingIn.value) }, 'New game'),
          h('button', { onclick: takeback }, 'Takeback'),
          h('button', { onclick: hint }, 'Hint'),
          h('button', { onclick: resign }, 'Resign'),
        ),
        movesEl,
        h('h3', {}, 'Opponent\'s thinking'),
        log,
        h('p', { class: 'small muted' }, 'Maia-2 by the ', h('a', { href: 'https://www.maiachess.com/', target: '_blank' }, 'CSSLab at the University of Toronto'), '. It knows rating levels from under 1100 up to 2000+; ratings outside that range play like the nearest level.'),
      ),
    ),
  );
  board = new Board(boardEl, { onMove: onUserMove });
  unsubMaia?.();
  unsubMaia = maia.onChange(renderMaia);
  renderMaia();
  maia.load().catch(() => undefined); // start the one-time download straight away
  newGame('white', settings.rating);
}

function renderMaia() {
  if (maia.status === 'ready') maiaEl.textContent = '✓ Maia-2 human model loaded.';
  else if (maia.status === 'loading')
    maiaEl.textContent = `Loading the Maia-2 human model (about 40 MB, only the first time)… ${Math.round(maia.progress * 100)}%. Until it is ready the bot uses Stockfish with a human-style error model.`;
  else if (maia.status === 'error') {
    maiaEl.textContent = `Could not load Maia-2 (${maia.error}). The bot uses Stockfish with a human-style error model instead. `;
    maiaEl.append(h('button', { onclick: () => maia.load().catch(() => undefined) }, 'Retry'));
  }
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
  setStatus(`New game. You play ${userColor}. Opponent: Maia-2 at ${eloLabel(rating)}.`);
  if (userColor === 'black') opponentMove();
}

function setStatus(s: string) {
  status.textContent = s;
}

function renderMoves() {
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
  const choice = await chooseHumanMove(fen, history.length, rating, history.at(-1)?.uci);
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

export async function chooseHumanMove(fen: string, ply: number, r: number, lastUci?: string): Promise<{ uci: string; note: string }> {
  // 1. Opening: what Lichess players near this rating actually played here (needs a Lichess token).
  if (ply < 20 && settings.lichessToken) {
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
        return { uci: pick.uci, note: `opening move chosen by ${pct}% of ${total.toLocaleString()} Lichess players near ${r}${ex.opening ? ` (${ex.opening.name})` : ''}` };
      }
    } catch {
      // explorer unavailable: fall through to the book / Maia
    }
  }
  // 2. Maia-2 was not trained on the first moves of a game, so cover them with opening theory.
  if (ply < 10) {
    const book = (await bookMoves(fen)).filter(m => m.share >= 0.03);
    if (book.length) {
      const pick = sample(book, m => m.share);
      const p = posFromFen(fen);
      p.play(parseUci(pick.uci)!);
      const name = await openingName(fenOf(p));
      return { uci: pick.uci, note: `opening theory${name ? ` (${name})` : ''}` };
    }
  }
  // 3. Maia-2: sample the move a human at this rating would play, against a player of your rating.
  if (maia.status === 'ready') {
    try {
      const pred = await maia.predict(fen, r, settings.rating, lastUci);
      // Sampling Maia's full distribution plays weaker than the target rating (the long tail adds up)
      // and always taking the top move plays stronger and the same every game. "Natural" sharpens the
      // distribution (p²) and drops rare moves; early on, only moves Maia is confident about.
      const floor = ply < 10 ? 0.1 : 0.05;
      const cands = pred.moves.filter(m => m.p >= floor);
      const pick = style === 'top' || !cands.length ? pred.moves[0] : sample(cands, m => m.p * m.p);
      const pos = posFromFen(fen);
      const alts = pred.moves
        .filter(m => m !== pick)
        .slice(0, 2)
        .map(m => `${uciToSan(pos, m.uci)} ${Math.round(m.p * 100)}%`)
        .join(', ');
      return { uci: pick.uci, note: `Maia-2 (${eloLabel(r)}): ${Math.round(pick.p * 100)}% of players at this level play this${alts ? `; others: ${alts}` : ''}` };
    } catch {
      // model failed: fall back to the engine below
    }
  }
  return stockfishHumanMove(fen, r);
}

/** Fallback while Maia is loading or unavailable: Stockfish MultiPV with a rating-dependent error model. */
async function stockfishHumanMove(fen: string, r: number): Promise<{ uci: string; note: string }> {
  const pos = posFromFen(fen);
  const depth = r < 1200 ? 6 : r < 1600 ? 8 : r < 2000 ? 10 : 12;
  const a = await engine().analyse(fen, depth, 5);
  const white = pos.turn === 'white';
  const cands = a.lines.filter(l => l.pv[0]).map(l => {
    const cp = whiteCp(l, white);
    return { uci: l.pv[0], win: winPct(white ? cp : -cp) };
  });
  if (!cands.length) return { uci: a.bestmove, note: 'Stockfish fallback: only move' };
  const best = Math.max(...cands.map(c => c.win));
  const temp = Math.max(0.8, Math.min(12, (2500 - r) / 120)); // ≈7 win% at 1650
  const pick = sample(cands, c => Math.exp(-(best - c.win) / temp));
  const rank = cands.indexOf(pick) + 1;
  return { uci: pick.uci, note: `Stockfish fallback (Maia not loaded yet): candidate #${rank}` };
}

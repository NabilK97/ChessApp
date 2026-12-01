import { h, clear } from '../dom';
import { Board, posFromFen, fenOf, uciToSan, parseUci, INITIAL_FEN, type Color } from '../chess';
import { engine, whiteCp, winPct } from '../engine';
import { nextPuzzle, puzzleUrl, type LichessPuzzle } from '../lichess';
import { allMistakes, updateMistake, weakThemes, THEME_LABELS, type Mistake } from '../store';
import { parsePgn, startingPosition } from 'chessops/pgn';
import { parseSan, makeSan } from 'chessops/san';

let board: Board;
let side: HTMLElement;
let feedback: HTMLElement;
let onMove: (uci: string) => void = () => {};

export function mountPuzzles(el: HTMLElement) {
  const boardEl = h('div', { class: 'cg-wrap' });
  side = h('div', { class: 'side' });
  feedback = h('div', { class: 'status' });
  clear(el).append(h('div', { class: 'layout' }, h('div', { class: 'boardcol' }, h('div', { class: 'boardrow' }, boardEl), feedback), side));
  board = new Board(boardEl, { onMove: u => onMove(u) });
  board.playable = 'none';
  board.sync();
  renderMenu();
}

function renderMenu() {
  const weak = weakThemes().filter(w => !['opening', 'middlegame', 'endgame', 'short'].includes(w.theme));
  const mine = allMistakes().filter(m => m.kind !== 'inaccuracy');
  const themeSel = h('select', {},
    ...[...new Set([...weak.map(w => w.theme), 'fork', 'hangingPiece', 'mateIn2', 'pin', 'skewer', 'discoveredAttack', 'endgame', 'advantage', 'defensiveMove'])]
      .map(t => h('option', { value: t }, THEME_LABELS[t] ?? t)));
  clear(side).append(
    h('h2', {}, 'Puzzles'),
    h('h3', {}, 'Your weak spots'),
    weak.length
      ? h('ul', { class: 'weak' }, ...weak.slice(0, 5).map(w => h('li', {}, h('b', {}, THEME_LABELS[w.theme] ?? w.theme), h('span', { class: 'muted' }, ` · ${w.count} mistakes, ${Math.round(w.loss)}% winning chances lost`))))
      : h('p', { class: 'muted' }, 'Review a few of your games first and your weak themes will show up here.'),
    h('h3', {}, 'Learn from your own mistakes'),
    h('p', { class: 'muted' }, `${mine.length} positions from your games where you went wrong. Find the move you missed.`),
    h('button', { class: 'primary', disabled: !mine.length, onclick: () => ownPuzzle() }, 'Start'),
    h('h3', {}, 'Lichess puzzles by theme'),
    h('p', { class: 'muted' }, 'Real puzzles from the Lichess puzzle database, picked from the theme you choose (your weakest theme is first).'),
    h('div', { class: 'row' }, themeSel, h('button', { class: 'primary', onclick: () => lichessPuzzle(themeSel.value) }, 'Start')),
  );
  feedback.textContent = '';
}

// ---------- own mistakes ----------

function pickOwn(): Mistake | undefined {
  const ms = allMistakes().filter(m => m.kind !== 'inaccuracy');
  if (!ms.length) return undefined;
  // spaced-repetition-ish: prefer failed / unseen / big losses
  return ms.sort((a, b) => score(b) - score(a) + (Math.random() - 0.5) * 20)[0];
}
const score = (m: Mistake) => m.lossPct + 25 * m.failedCount - 30 * m.solvedCount;

function ownPuzzle() {
  const m = pickOwn();
  if (!m) return renderMenu();
  const color = m.color as Color;
  board.playable = color;
  board.cg.set({ orientation: color });
  board.setFen(m.fen);
  board.arrows([]);
  feedback.textContent = `${color === 'white' ? 'White' : 'Black'} to move. In your game you played ${m.playedSan}. Find something better.`;
  let tries = 0;
  const reveal = h('button', { onclick: () => done(false, true) }, 'Show solution');
  const next = h('button', { class: 'primary', onclick: ownPuzzle }, 'Next puzzle');
  clear(side).append(
    h('h2', {}, 'Your mistakes'),
    h('p', { class: 'muted' }, m.gameLabel),
    h('div', { class: 'tags' }, ...m.themes.map(t => h('span', { class: 'tag' }, THEME_LABELS[t] ?? t))),
    h('div', { class: 'row' }, reveal, next, h('button', { onclick: renderMenu }, 'Menu')),
  );
  const done = (ok: boolean, revealed = false) => {
    board.playable = 'none';
    board.setFen(m.fen);
    board.arrows([{ uci: m.best, brush: 'green' }, { uci: m.played, brush: 'red' }]);
    updateMistake(m.id, ok ? { solvedCount: m.solvedCount + 1 } : { failedCount: m.failedCount + 1 });
    feedback.textContent = ok ? '✅ Correct!' : revealed ? 'Solution shown.' : '❌ Not quite.';
    side.append(h('p', {}, h('b', {}, 'Best line: '), m.bestLine), h('p', {}, m.coach ?? m.hint));
  };
  onMove = async uci => {
    if (uci === m.best) return done(true);
    // accept other moves that are nearly as good
    board.play(uci);
    board.playable = 'none';
    feedback.textContent = 'Checking…';
    const p = posFromFen(m.fen);
    const white = p.turn === 'white';
    const [a, b] = await Promise.all([engine().analyse(m.fen, 12), engine().analyse(fenOf(board.pos), 11)]);
    const bestWin = winPct((white ? 1 : -1) * whiteCp(a.lines[0], white));
    const yourWin = winPct((white ? 1 : -1) * whiteCp(b.lines[0], !white));
    if (bestWin - yourWin <= 4) return done(true);
    tries++;
    if (tries >= 2) return done(false);
    board.playable = m.color as Color;
    board.setFen(m.fen);
    feedback.textContent = `${uciToSan(p, uci)} isn't it. Try once more.`;
  };
}

// ---------- Lichess puzzles ----------

async function lichessPuzzle(theme: string) {
  feedback.textContent = 'Loading puzzle from Lichess…';
  let pz: LichessPuzzle;
  try {
    pz = await nextPuzzle(theme);
  } catch (e) {
    feedback.textContent = `Couldn't load a puzzle: ${(e as Error).message}`;
    return;
  }
  // Replay the game PGN to the puzzle start
  const game = parsePgn(pz.game.pgn)[0];
  const pos = startingPosition(game?.headers ?? new Map()).unwrap();
  let lastUci: string | undefined;
  for (const node of game.moves.mainline()) {
    const m = parseSan(pos, node.san);
    if (!m) break;
    lastUci = 'from' in m ? fenSquare(m.from) + fenSquare(m.to) : undefined;
    pos.play(m);
  }
  const color = pos.turn;
  const startFen = fenOf(pos);
  const sol = pz.puzzle.solution;
  let step = 0;
  board.playable = color;
  board.cg.set({ orientation: color });
  board.setFen(startFen, lastUci);
  board.arrows([]);
  feedback.textContent = `${color === 'white' ? 'White' : 'Black'} to move. Find the best move.`;
  const finish = (ok: boolean) => {
    board.playable = 'none';
    board.sync();
    const pretty = sanLine(startFen, sol);
    feedback.textContent = ok ? '✅ Solved!' : `Solution: ${pretty}`;
  };
  clear(side).append(
    h('h2', {}, `${THEME_LABELS[theme] ?? theme}`),
    h('p', { class: 'muted' }, `Puzzle rating ${pz.puzzle.rating} · `, h('a', { href: puzzleUrl(pz.puzzle.id), target: '_blank' }, 'open on Lichess ↗')),
    h('details', {}, h('summary', {}, 'Themes'), h('div', { class: 'tags' }, ...pz.puzzle.themes.map(t => h('span', { class: 'tag' }, THEME_LABELS[t] ?? t)))),
    h('div', { class: 'row' },
      h('button', { onclick: () => finish(false) }, 'Show solution'),
      h('button', { class: 'primary', onclick: () => lichessPuzzle(theme) }, 'Next puzzle'),
      h('button', { onclick: renderMenu }, 'Menu')),
  );
  onMove = uci => {
    const expected = sol[step];
    const mate = (() => { const p = board.pos.clone(); p.play(parseUci(uci)!); return p.isCheckmate(); })();
    if (uci !== expected && !mate) {
      feedback.textContent = '❌ Not the move. Try again.';
      board.sync(lastUci);
      return;
    }
    board.play(uci);
    step++;
    if (mate || step >= sol.length) return finish(true);
    board.playable = 'none';
    board.sync(uci);
    feedback.textContent = '✔ Good, keep going…';
    setTimeout(() => {
      const reply = sol[step++];
      board.playable = color;
      board.play(reply);
      lastUci = reply;
      if (step >= sol.length) finish(true);
    }, 400);
  };
}

const fenSquare = (sq: number) => 'abcdefgh'[sq & 7] + String((sq >> 3) + 1);

function sanLine(fen: string, ucis: string[]): string {
  const p = posFromFen(fen);
  return ucis.map(u => { const m = parseUci(u)!; const s = makeSan(p, m); p.play(m); return s; }).join(' ');
}

void INITIAL_FEN;

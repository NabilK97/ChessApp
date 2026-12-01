// Free analysis board: set up any position (moves or FEN) and ask the coach about it.
import { h, clear } from '../dom';
import { Board, fenOf, uciToSan, posFromFen, INITIAL_FEN, type Color } from '../chess';
import { coachPanel, type CoachPanel } from '../coachPanel';

let pending: { fen: string; orientation: Color } | undefined;

/** Jump to the analysis tab with a given position (used from Review). */
export function openInAnalysis(fen: string, orientation: Color = 'white') {
  pending = { fen, orientation };
  window.dispatchEvent(new CustomEvent('nav', { detail: 'analyse' }));
}

export function mountAnalyse(el: HTMLElement) {
  const boardEl = h('div', { class: 'cg-wrap' });
  const movesEl = h('div', { class: 'moves' });
  const fenIn = h('input', { class: 'fen', placeholder: 'Paste a FEN and press Enter' });
  const msg = h('p', { class: 'small muted' });
  let startFen = INITIAL_FEN;
  let history: { fen: string; uci: string; san: string }[] = [];
  let orientation: Color = 'white';
  let board: Board;
  let coach: CoachPanel;

  const refresh = () => {
    clear(movesEl);
    history.forEach((m, i) => movesEl.append(h('span', { class: 'mv' }, m.san), (i + 1) % 2 === 0 ? ' ' : ''));
    if (!history.length) movesEl.append(h('span', { class: 'muted' }, 'Move pieces for both sides, or paste a FEN.'));
    fenIn.value = fenOf(board.pos);
    coach.reset();
  };
  const load = (fen: string) => {
    try {
      posFromFen(fen);
    } catch {
      msg.textContent = 'That FEN is not a legal position.';
      return;
    }
    msg.textContent = '';
    startFen = fen;
    history = [];
    board.setFen(fen);
    board.arrows([]);
    refresh();
  };
  const undo = () => {
    const last = history.pop();
    if (!last) return;
    board.setFen(last.fen, history.at(-1)?.uci);
    board.arrows([]);
    refresh();
  };

  coach = coachPanel({ getFen: () => fenOf(board.pos), showArrows: a => board.arrows(a) });
  fenIn.addEventListener('keydown', e => e.key === 'Enter' && load(fenIn.value.trim()));
  clear(el).append(
    h('div', { class: 'layout' },
      h('div', { class: 'boardcol' }, h('div', { class: 'boardrow' }, boardEl)),
      h('div', { class: 'side' },
        h('h2', {}, 'Analysis board'),
        h('p', { class: 'muted' }, 'Set up any position and ask the coach to explain it: who is better and why, the plans for each side, and the weaknesses in both camps.'),
        h('div', { class: 'row' },
          h('button', { onclick: undo }, '↶ Undo'),
          h('button', { onclick: () => { orientation = orientation === 'white' ? 'black' : 'white'; board.cg.set({ orientation }); } }, '⇅ Flip'),
          h('button', { onclick: () => load(INITIAL_FEN) }, 'Start position'),
          h('button', { onclick: () => load(startFen) }, 'Reset'),
        ),
        fenIn,
        msg,
        movesEl,
        coach.el,
      ),
    ),
  );
  board = new Board(boardEl, {
    onMove: uci => {
      history.push({ fen: fenOf(board.pos), uci, san: uciToSan(board.pos, uci) });
      board.play(uci);
      board.arrows([]);
      refresh();
    },
  });
  if (pending) {
    orientation = pending.orientation;
    board.cg.set({ orientation });
    load(pending.fen);
    pending = undefined;
  } else load(INITIAL_FEN);
}

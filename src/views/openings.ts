// Openings tab: learn the repertoire move by move with the ideas behind it, drill it with spaced
// repetition, spar against a human-like opponent, and (optionally) ask Claude about any position.
import '../openings/openings.css';
import { h, clear } from '../dom';
import { Board, posFromFen, fenOf, uciToSan, parseUci, INITIAL_FEN, type Color } from '../chess';
import type { Key } from 'chessground/types';
import { explorer } from '../lichess';
import { settings } from '../store';
import { maia } from '../maia';
import { chooseHumanMove } from './play';
import { queueReview } from './review';
import { OPENINGS, bookFor, posKey, movesText, playSans, sideName, tokenize, type Opening, type Line, type LineMove, type BookEntry } from '../openings/model';
import { recordDrill, lineState, dueLabel, progressOf, resetProgress, type LineState } from '../openings/progress';
import { openingChat, coachReady, type CoachContext } from '../openings/coach';

let board: Board;
let side: HTMLElement;
let status: HTMLElement;
let onMove: (uci: string) => void = () => {};
let session = 0; // bumps on every screen change, so stale timers and requests do nothing

const STATE_LABEL: Record<LineState, string> = { new: 'New', due: 'Due', learning: 'Learning', known: 'Known' };

export function mountOpenings(el: HTMLElement) {
  const boardEl = h('div', { class: 'cg-wrap' });
  side = h('div', { class: 'side op-side' });
  status = h('div', { class: 'status' });
  clear(el).append(h('div', { class: 'layout' }, h('div', { class: 'boardcol' }, h('div', { class: 'boardrow' }, boardEl), status), side));
  board = new Board(boardEl, { onMove: u => onMove(u) });
  menu();
}

function reset(orientation: Color = 'white', fen = INITIAL_FEN) {
  session++;
  onMove = () => {};
  board.playable = 'none';
  board.cg.set({ orientation });
  board.setFen(fen);
  board.arrows([]);
  status.textContent = '';
}

const stillHere = (s: number) => s === session;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------- menu

function menu() {
  reset();
  const card = (o: Opening) => {
    const states = o.lines.map(l => lineState(l.id));
    const known = states.filter(s => s === 'known').length;
    const due = states.filter(s => s === 'due').length;
    const fresh = states.filter(s => s === 'new').length;
    return h('button', { class: 'op-card', onclick: () => openingPage(o) },
      h('div', { class: 'op-card-title' }, o.name),
      h('div', { class: 'small muted' }, o.tagline),
      h('div', { class: 'op-card-stats small' },
        h('span', {}, `${o.lines.length} lines`),
        known ? h('span', { class: 'green' }, `${known} known`) : null,
        due ? h('span', { class: 'op-due' }, `${due} due`) : null,
        fresh ? h('span', { class: 'muted' }, `${fresh} new`) : null,
      ),
    );
  };
  const due = OPENINGS.flatMap(o => o.lines).filter(l => lineState(l.id) === 'due');
  clear(side).append(
    h('h2', {}, 'Opening coach'),
    h('p', { class: 'muted' }, 'Your repertoire, explained move by move: the plans, pawn breaks and traps behind each line. Learn a line, drill it until it sticks (lines come back on a schedule, sooner when you make mistakes), then spar against a human-like opponent who will leave your preparation the way real players do.'),
    h('div', {}, due.length ? h('button', { class: 'primary', onclick: () => drillQueue(due) }, `Drill ${due.length} due line${due.length > 1 ? 's' : ''}`) : null),
    h('h3', {}, 'With White'),
    h('div', { class: 'op-cards' }, ...OPENINGS.filter(o => o.side === 'white').map(card)),
    h('h3', {}, 'With Black'),
    h('div', { class: 'op-cards' }, ...OPENINGS.filter(o => o.side === 'black').map(card)),
    h('p', { class: 'small muted' }, coachReady() ? 'Claude coach is on: you can ask questions about any position.' : 'Everything here works without an API key. Add an Anthropic API key in Settings to also ask Claude questions about any position.'),
  );
}

// ---------------------------------------------------------------- opening overview

function entryFen(o: Opening): string {
  const moves = playSans(tokenize(o.entry).map(t => t.san));
  return moves.at(-1)?.fenAfter ?? INITIAL_FEN;
}

function openingPage(o: Opening) {
  reset(o.side, entryFen(o));
  const list = (items: string[]) => h('ul', { class: 'op-list' }, ...items.map(t => h('li', {}, t)));
  const lineRow = (l: Line) => {
    const st = lineState(l.id);
    return h('div', { class: 'op-line' },
      h('div', { class: 'op-line-main' },
        h('div', {}, h('b', {}, l.name), ' ', h('span', { class: `op-badge op-${st}` }, STATE_LABEL[st])),
        h('div', { class: 'small muted op-mono' }, movesText(l.moves)),
        h('div', { class: 'small muted' }, dueLabel(l.id)),
      ),
      h('div', { class: 'op-line-btns' },
        h('button', { onclick: () => learn(l) }, 'Learn'),
        h('button', { class: 'primary', onclick: () => drillQueue([l]) }, 'Drill'),
      ),
    );
  };
  clear(side).append(
    h('div', { class: 'op-crumbs' }, h('button', { class: 'linklike', onclick: menu }, '← Openings')),
    h('h2', {}, o.name),
    h('p', { class: 'muted small' }, `${sideName(o.side)} · ${o.eco}`),
    h('p', {}, o.idea),
    h('details', { open: true }, h('summary', {}, 'Pawn structure'), h('p', {}, o.structure)),
    h('details', {}, h('summary', {}, 'Your plans'), list(o.plans)),
    h('details', {}, h('summary', {}, 'What your opponent wants'), list(o.theirPlans)),
    h('details', {}, h('summary', {}, 'Traps and common mistakes'), list(o.pitfalls)),
    h('h3', {}, 'Lines'),
    ...o.lines.map(lineRow),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: () => drillQueue(drillOrder(o.lines)) }, 'Drill the whole opening'),
      h('button', { onclick: () => spar(o) }, 'Spar vs human-like bot'),
    ),
    h('p', { class: 'small muted' }, 'Drill puts due and new lines first. Spar plays a full game from the opening against Maia-2 at your rating and tells you the moment you or your opponent leave the prepared lines.'),
    h('button', { class: 'small linklike', onclick: () => { if (confirm(`Reset drill progress for ${o.name}?`)) { resetProgress(o.lines.map(l => l.id)); openingPage(o); } } }, 'Reset progress'),
  );
}

function drillOrder(lines: Line[]): Line[] {
  const rank: Record<LineState, number> = { due: 0, new: 1, learning: 2, known: 3 };
  return [...lines].sort((a, b) => rank[lineState(a.id)] - rank[lineState(b.id)] || (progressOf(a.id)?.due ?? 0) - (progressOf(b.id)?.due ?? 0));
}

// ---------------------------------------------------------------- shared panels

function noteBox(): HTMLElement {
  return h('div', { class: 'op-note' });
}

function showNote(box: HTMLElement, m: LineMove | undefined, prefix?: string) {
  clear(box);
  if (!m) {
    box.append(h('span', { class: 'muted' }, prefix ?? 'Start position.'));
    return;
  }
  const num = `${Math.floor(m.ply / 2) + 1}${m.ply % 2 ? '…' : '.'}`;
  box.append(
    h('div', { class: 'op-note-head' }, h('b', {}, `${num}${m.san}`), ' ', h('span', { class: `op-who ${m.mine ? 'mine' : 'theirs'}` }, m.mine ? 'your move' : 'their move')),
    h('div', {}, m.comment || h('span', { class: 'muted' }, m.mine ? 'Part of your standard setup.' : 'A normal move for your opponent. Now it is your turn: what does your setup call for?')),
  );
  if (prefix) box.prepend(h('div', { class: 'op-note-prefix' }, prefix));
}

/** What Lichess players near your rating play in this position (needs a Lichess token). */
function humanPanel() {
  const el = h('div', { class: 'op-human small' });
  let req = 0;
  const update = async (fen: string, book: BookEntry | undefined) => {
    const my = ++req;
    if (!settings.lichessToken) {
      clear(el).append(h('span', { class: 'muted' }, 'Add a Lichess token in Settings to see what players at your level play here.'));
      return;
    }
    clear(el).append(h('span', { class: 'muted' }, 'Loading Lichess games…'));
    try {
      const ex = await explorer(fen, settings.rating);
      if (my !== req) return;
      const total = ex.moves.reduce((s, m) => s + m.white + m.draws + m.black, 0);
      if (!total) {
        clear(el).append(h('span', { class: 'muted' }, 'No Lichess games at your level reach this position.'));
        return;
      }
      const pos = posFromFen(fen);
      const ours = (uci: string) => book?.mine?.uci === uci || book?.theirs.has(uci);
      clear(el).append(
        h('div', { class: 'muted' }, `Lichess players near ${settings.rating} (${total.toLocaleString()} games):`),
        ...ex.moves.slice(0, 5).map(m => {
          const n = m.white + m.draws + m.black;
          const pct = Math.round((100 * n) / total);
          const score = pos.turn === 'white' ? (m.white + m.draws / 2) / n : (m.black + m.draws / 2) / n;
          return h('div', { class: 'op-hrow' },
            h('span', { class: 'op-hsan' }, m.san),
            h('span', { class: 'op-hbar' }, h('span', { style: `width:${pct}%` })),
            h('span', {}, `${pct}%`),
            h('span', { class: 'muted' }, `scores ${Math.round(score * 100)}%`),
            ours(m.uci) ? h('span', { class: 'green', title: 'Covered by your repertoire' }, '✓ prepared') : null,
          );
        }),
      );
    } catch {
      if (my === req) clear(el).append(h('span', { class: 'muted' }, 'Lichess explorer unavailable right now.'));
    }
  };
  return { el, update };
}

/** "Ask the coach" box. Context is read when a question is asked, so it always matches the board. */
function coachPanel(getCtx: () => CoachContext) {
  const out = h('div', { class: 'coach' });
  const input = h('input', { class: 'op-ask', placeholder: 'e.g. Why not take on d5? What is my plan here?' });
  const btn = h('button', {}, 'Ask');
  const quick = h('button', {}, 'Explain the plans here');
  let chat: ReturnType<typeof openingChat> | undefined;
  let chatFen = '';
  const ask = async (q: string) => {
    if (!q.trim()) return;
    const ctx = getCtx();
    if (!chat || chatFen !== ctx.fen) {
      chat = openingChat(ctx);
      chatFen = ctx.fen;
      out.textContent = '';
    }
    btn.disabled = quick.disabled = true;
    out.append(h('div', { class: 'op-q' }, q));
    const answer = h('div', {});
    out.append(answer);
    input.value = '';
    try {
      await chat.ask(q, d => (answer.textContent += d));
    } catch (e) {
      answer.textContent = `Coach error: ${(e as Error).message}`;
    } finally {
      btn.disabled = quick.disabled = false;
    }
  };
  btn.onclick = () => ask(input.value);
  quick.onclick = () => ask('Explain the plans and ideas for both sides in this position, and what I should aim for next.');
  input.addEventListener('keydown', e => { if (e.key === 'Enter') ask(input.value); });
  const el = coachReady()
    ? h('details', { class: 'op-coach' }, h('summary', {}, 'Ask the coach (Claude)'), h('div', { class: 'row' }, quick), h('div', { class: 'row' }, input, btn), out)
    : h('p', { class: 'small muted' }, 'Want to ask follow-up questions? Add your Anthropic API key in Settings to chat with the Claude coach about any position.');
  return el;
}

// ---------------------------------------------------------------- learn

function learn(l: Line) {
  reset(l.opening.side);
  const s = session;
  const book = bookFor(l.opening);
  let idx = 0; // number of moves played on the board
  const note = noteBox();
  const movesEl = h('div', { class: 'moves' });
  const human = humanPanel();
  const planBox = h('div', {});
  const fenAt = (i: number) => (i === 0 ? INITIAL_FEN : l.moves[i - 1].fenAfter);
  const go = (i: number) => {
    if (!stillHere(s)) return;
    idx = Math.max(0, Math.min(l.moves.length, i));
    const m = l.moves[idx - 1];
    board.setFen(fenAt(idx), m?.uci);
    board.arrows(m?.arrows ?? []);
    showNote(note, m, idx === 0 ? 'Press → (or the arrow keys) to step through the line.' : undefined);
    movesEl.querySelectorAll('.mv').forEach((b, j) => b.classList.toggle('cur', j === idx - 1));
    clear(planBox);
    if (idx === l.moves.length) planBox.append(h('div', { class: 'op-plan' }, h('b', {}, 'Where this leads: '), l.plan));
    const next = l.moves[idx];
    status.textContent = next ? `${next.mine ? 'Your' : 'Their'} next move: think about it, then press →.` : 'End of the line.';
    human.update(fenAt(idx), book.get(posKey(fenAt(idx))));
  };
  l.moves.forEach((m, i) => {
    if (i % 2 === 0) movesEl.append(h('span', { class: 'mvnum' }, `${i / 2 + 1}.`));
    movesEl.append(h('button', { class: `mv ${m.mine ? 'op-mine' : ''}`, onclick: () => go(i + 1) }, m.san));
  });
  // You can also play the moves on the board yourself.
  board.playable = 'both';
  onMove = uci => {
    const next = l.moves[idx];
    if (next && uci === next.uci) go(idx + 1);
    else {
      board.setFen(fenAt(idx), l.moves[idx - 1]?.uci);
      status.textContent = next ? `Not the move in this line. Here it is ${next.san}.` : 'End of the line.';
    }
  };
  const keys = (e: KeyboardEvent) => {
    if (!stillHere(s)) return document.removeEventListener('keydown', keys);
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'ArrowRight') go(idx + 1);
    else if (e.key === 'ArrowLeft') go(idx - 1);
  };
  document.addEventListener('keydown', keys);
  clear(side).append(
    h('div', { class: 'op-crumbs' }, h('button', { class: 'linklike', onclick: menu }, '← Openings'), ' / ', h('button', { class: 'linklike', onclick: () => openingPage(l.opening) }, l.opening.name)),
    h('h2', {}, l.name),
    movesEl,
    h('div', { class: 'navbtns op-nav' },
      h('button', { onclick: () => go(0) }, '⏮'),
      h('button', { onclick: () => go(idx - 1) }, '◀'),
      h('button', { onclick: () => go(idx + 1) }, '▶'),
      h('button', { onclick: () => go(l.moves.length) }, '⏭'),
    ),
    note,
    planBox,
    human.el,
    coachPanel(() => ({
      opening: l.opening,
      lineName: l.name,
      movesSoFar: movesText(l.moves, idx),
      fen: fenAt(idx),
      inBook: true,
      note: l.moves[idx - 1]?.comment,
      repertoireMove: l.moves[idx]?.mine ? l.moves[idx].san : undefined,
    })),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => drillQueue([l]) }, 'Drill this line')),
  );
  go(0);
}

// ---------------------------------------------------------------- drill

function drillQueue(queue: Line[]) {
  const [l, ...rest] = queue;
  if (!l) return menu();
  drill(l, rest);
}

function drill(l: Line, rest: Line[]) {
  const o = l.opening;
  reset(o.side);
  const s = session;
  let idx = 0;
  let mistakes = 0;
  let wrongHere = 0;
  const note = noteBox();
  const endBox = h('div', {});
  const progress = h('div', { class: 'small muted' });
  const fenAt = (i: number) => (i === 0 ? INITIAL_FEN : l.moves[i - 1].fenAfter);

  const advance = async () => {
    while (stillHere(s) && idx < l.moves.length && !l.moves[idx].mine) {
      board.playable = 'none';
      status.textContent = 'Opponent is moving…';
      await wait(idx === 0 ? 300 : 550);
      if (!stillHere(s)) return;
      const m = l.moves[idx];
      board.setFen(m.fenAfter, m.uci);
      board.arrows([]);
      idx++;
      showNote(note, m);
    }
    if (!stillHere(s)) return;
    progress.textContent = `Move ${Math.min(idx + 1, l.moves.length)} of ${l.moves.length} · mistakes: ${mistakes}`;
    if (idx >= l.moves.length) return finish();
    wrongHere = 0;
    board.playable = o.side;
    board.sync(l.moves[idx - 1]?.uci);
    status.textContent = `Your move. What does your repertoire play here?`;
  };

  const finish = () => {
    board.playable = 'none';
    const p = recordDrill(l.id, mistakes);
    status.textContent = mistakes ? `Line finished with ${mistakes} mistake${mistakes > 1 ? 's' : ''}. It will come back soon.` : '✅ Perfect! Line completed without mistakes.';
    clear(endBox).append(
      h('div', { class: 'op-plan' }, h('b', {}, 'Where this leads: '), l.plan),
      h('p', { class: 'small muted' }, mistakes ? 'You will drill this line again this session.' : `Next drill in ${p.interval} day${p.interval === 1 ? '' : 's'}.`),
      h('div', { class: 'row' },
        mistakes ? h('button', { class: 'primary', onclick: () => drill(l, rest) }, 'Try it again') : null,
        rest.length ? h('button', { class: mistakes ? '' : 'primary', onclick: () => drillQueue(rest) }, `Next line (${rest.length} left)`) : null,
        h('button', { onclick: () => learn(l) }, 'Review with notes'),
        h('button', { onclick: () => openingPage(o) }, 'Back to opening'),
      ),
    );
  };

  onMove = uci => {
    const want = l.moves[idx];
    if (!want || board.pos.turn !== o.side) return;
    if (uci === want.uci) {
      board.setFen(want.fenAfter, want.uci);
      board.arrows(want.arrows);
      showNote(note, want, wrongHere ? undefined : '✓ Correct.');
      idx++;
      void advance();
      return;
    }
    // Wrong move: show it was wrong, then hint (first time) or show the answer (second time).
    if (!wrongHere) mistakes++;
    wrongHere++;
    const pos = posFromFen(fenAt(idx));
    const theirSan = uciToSan(pos, uci);
    board.setFen(fenAt(idx), l.moves[idx - 1]?.uci);
    if (wrongHere === 1) {
      status.textContent = `${theirSan} is not your repertoire move here. Try again (hint: the highlighted piece).`;
      board.cg.setAutoShapes([{ orig: want.uci.slice(0, 2) as Key, brush: 'yellow' }]);
    } else {
      status.textContent = `The repertoire move is ${want.san}. Play it on the board.`;
      board.arrows([{ uci: want.uci, brush: 'green' }]);
      showNote(note, want, `Why ${want.san}:`);
    }
    progress.textContent = `Move ${idx + 1} of ${l.moves.length} · mistakes: ${mistakes}`;
  };

  clear(side).append(
    h('div', { class: 'op-crumbs' }, h('button', { class: 'linklike', onclick: menu }, '← Openings'), ' / ', h('button', { class: 'linklike', onclick: () => openingPage(o) }, o.name)),
    h('h2', {}, `Drill: ${l.name}`),
    h('p', { class: 'muted small' }, `You play ${sideName(o.side)}. Play your repertoire moves from memory; the opponent's replies come automatically. Read each note: the goal is to know why, not just what.`),
    progress,
    note,
    endBox,
    coachPanel(() => ({
      opening: o,
      lineName: l.name,
      movesSoFar: movesText(l.moves, idx),
      fen: fenAt(idx),
      inBook: true,
      note: l.moves[idx - 1]?.comment,
    })),
  );
  showNote(note, undefined, `Drill ${o.name}: ${l.name}.`);
  void advance();
}

// ---------------------------------------------------------------- spar

function spar(o: Opening) {
  reset(o.side);
  const s = session;
  const book = bookFor(o);
  const entry = tokenize(o.entry).map(t => t.san);
  const history: { fen: string; uci: string; san: string }[] = [];
  let inBook = true;
  let lastNote: string | undefined;
  let busy = false;
  const note = noteBox();
  const log = h('div', { class: 'op-log' });
  const movesEl = h('div', { class: 'moves' });
  const human = humanPanel();
  const fen = () => fenOf(board.pos);
  maia.load().catch(() => undefined);

  const say = (text: string | Node, cls = '') => log.prepend(h('div', { class: `op-logrow ${cls}` }, text));
  const renderMoves = () => {
    clear(movesEl);
    history.forEach((m, i) => {
      if (i % 2 === 0) movesEl.append(h('span', { class: 'mvnum' }, `${i / 2 + 1}.`));
      movesEl.append(h('span', { class: 'mv' }, m.san));
    });
  };
  const apply = (uci: string) => {
    const before = fen();
    const san = uciToSan(board.pos, uci);
    board.play(uci);
    history.push({ fen: before, uci, san });
    renderMoves();
    return { before, san };
  };
  const gameOver = () => {
    if (!board.pos.isEnd()) return false;
    const out = board.pos.outcome();
    status.textContent = !out?.winner ? 'Draw.' : out.winner === o.side ? 'Checkmate. You won!' : 'Checkmate. You lost.';
    board.playable = 'none';
    return true;
  };
  const leaveBook = (who: 'you' | 'they', san: string) => {
    inBook = false;
    const box = h('div', {},
      h('b', {}, who === 'they' ? `Out of book: your opponent played ${san}.` : `You left your prepared lines with ${san}.`),
      h('div', {}, who === 'they' ? 'This move is not in your lines. Do not panic: use the plans of your opening.' : 'That is fine in a real game, but here are the ideas to keep in mind:'),
      h('ul', { class: 'op-list' }, ...o.plans.slice(0, 3).map(p => h('li', {}, p))),
    );
    clear(note).append(box);
    say(`Left the book at move ${Math.ceil(history.length / 2)} (${san}).`, 'op-warn');
  };

  const opponent = async () => {
    if (!stillHere(s) || gameOver()) return;
    busy = true;
    board.playable = 'none';
    status.textContent = 'Opponent is thinking…';
    const f = fen();
    const ply = history.length;
    let uci: string | undefined;
    let why = '';
    if (ply < entry.length) {
      try {
        const [m] = playSans([entry[ply]], f);
        uci = m.uci;
        why = 'forced to enter your opening';
      } catch {
        uci = undefined;
      }
    }
    if (!uci) {
      const choice = await chooseHumanMove(f, ply, settings.rating, history.at(-1)?.uci);
      uci = choice.uci;
      why = choice.note;
    }
    await wait(300);
    if (!stillHere(s)) return;
    const entryHere = inBook ? book.get(posKey(f)) : undefined;
    const { san } = apply(uci);
    say(`${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'} ${san}: ${why}`, 'muted');
    if (inBook) {
      const prepared = entryHere?.theirs.get(uci);
      if (prepared) {
        showNote(note, prepared);
        lastNote = prepared.comment;
      } else leaveBook('they', san);
    }
    busy = false;
    if (gameOver()) return;
    board.playable = o.side;
    board.sync(uci);
    const mine = inBook ? book.get(posKey(fen()))?.mine : undefined;
    status.textContent = inBook ? (mine ? 'Your move. You have this position prepared.' : 'Your move. Your prepared line ends here: time to use the plans.') : 'Your move.';
    if (inBook && !mine) inBook = false;
    human.update(fen(), inBook ? book.get(posKey(fen())) : undefined);
  };

  onMove = uci => {
    if (busy || board.pos.turn !== o.side) return;
    const f = fen();
    const mine = inBook ? book.get(posKey(f))?.mine : undefined;
    const { san } = apply(uci);
    if (inBook && mine) {
      if (mine.uci === uci) {
        showNote(note, mine, '✓ Repertoire move.');
        board.arrows(mine.arrows);
        lastNote = mine.comment;
      } else {
        leaveBook('you', san);
        clear(note).prepend(
          h('div', { class: 'op-note-prefix' }, `Your repertoire move here was ${mine.san}.`),
          h('div', {}, mine.comment),
          h('div', { class: 'row' }, h('button', { onclick: takeback }, `Take back and play ${mine.san}`)),
        );
      }
    }
    void opponent();
  };

  const takeback = () => {
    if (busy || !history.length) return;
    let last = history.pop()!;
    if (posFromFen(last.fen).turn !== o.side && history.length) last = history.pop()!;
    board.setFen(last.fen, history.at(-1)?.uci);
    board.playable = o.side;
    board.arrows([]);
    renderMoves();
    // Recompute whether we are still in book.
    inBook = true;
    const p = posFromFen(INITIAL_FEN);
    for (const m of history) {
      const e = book.get(posKey(fenOf(p)));
      if (!e || !(e.mine?.uci === m.uci || e.theirs.has(m.uci))) { inBook = false; break; }
      p.play(parseUci(m.uci)!);
    }
    status.textContent = 'Move taken back. Your move.';
    if (board.pos.turn !== o.side) void opponent();
  };

  const review = () => {
    if (!history.length) return;
    queueReview({ id: `spar-${Date.now()}`, label: `${o.name} spar vs bot (${settings.rating})`, sans: history.map(m => m.san), userColor: o.side });
    window.dispatchEvent(new CustomEvent('nav', { detail: 'review' }));
  };

  clear(side).append(
    h('div', { class: 'op-crumbs' }, h('button', { class: 'linklike', onclick: menu }, '← Openings'), ' / ', h('button', { class: 'linklike', onclick: () => openingPage(o) }, o.name)),
    h('h2', {}, `Spar: ${o.name}`),
    h('p', { class: 'muted small' }, `You play ${sideName(o.side)} against a human-like opponent rated about ${settings.rating} (change it in Settings). It plays real Lichess choices at your level when you have a Lichess token, otherwise opening theory, then Maia-2. You will be told as soon as either side leaves your prepared lines.`),
    note,
    h('div', { class: 'row' },
      h('button', { onclick: takeback }, 'Takeback'),
      h('button', { onclick: () => spar(o) }, 'New game'),
      h('button', { onclick: review }, 'Review this game'),
    ),
    movesEl,
    human.el,
    coachPanel(() => ({
      opening: o,
      movesSoFar: movesText(history),
      fen: fen(),
      inBook,
      note: lastNote,
      repertoireMove: inBook ? book.get(posKey(fen()))?.mine?.san : undefined,
    })),
    h('h3', {}, 'Game log'),
    log,
  );
  showNote(note, undefined, 'Game started. Play your opening!');
  board.playable = o.side;
  board.sync();
  if (o.side === 'black') void opponent();
  else {
    status.textContent = 'Your move.';
    human.update(fen(), book.get(posKey(fen())));
  }
}

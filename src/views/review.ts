import { h, clear } from '../dom';
import { Board, INITIAL_FEN } from '../chess';
import { fetchUserGames, gameUrl, type LichessGame } from '../lichess';
import { reviewGame, type GameInput, type GameReview, type PlyInfo } from '../analysis';
import { settings, saveSettings, saveMistake, updateMistake, THEME_LABELS, type Mistake } from '../store';
import { explainMistake, coachAvailable } from '../coach';
import { fmtEval, winPct } from '../engine';
import { parsePgn, startingPosition } from 'chessops/pgn';
import { coachPanel } from '../coachPanel';
import { openInAnalysis } from './analyse';
import { makeSanAndPlay, parseSan } from 'chessops/san';

let root: HTMLElement;
let board: Board;
let review: GameReview | undefined;
let cursor = -1; // index into review.plies; -1 = start position
let side: HTMLElement;
let detail: HTMLElement;
let evalBar: HTMLElement;
let pendingGame: GameInput | undefined;
let reviewColor: 'white' | 'black' | 'both' = 'white';

export function mountReview(el: HTMLElement) {
  root = el;
  const boardEl = h('div', { class: 'cg-wrap' });
  evalBar = h('div', { class: 'evalbar' }, h('div', { class: 'evalfill' }));
  detail = h('div', { class: 'detail' });
  side = h('div', { class: 'side' });
  clear(root).append(
    h('div', { class: 'layout' },
      h('div', { class: 'boardcol' },
        h('div', { class: 'boardrow' }, evalBar, boardEl),
        h('div', { class: 'navbtns' },
          h('button', { onclick: () => go(-1) , title: 'Start' }, '⏮'),
          h('button', { onclick: () => go(cursor - 1), title: 'Previous (←)' }, '◀'),
          h('button', { onclick: () => go(cursor + 1), title: 'Next (→)' }, '▶'),
          h('button', { onclick: () => review && go(review.plies.length - 1), title: 'End' }, '⏭'),
        ),
        detail,
      ),
      side,
    ),
  );
  board = new Board(boardEl, { viewOnly: true });
  document.addEventListener('keydown', e => {
    if (!root.isConnected || root.hidden) return;
    if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowLeft') go(cursor - 1);
    if (e.key === 'ArrowRight') go(cursor + 1);
  });
  renderPicker();
  if (pendingGame) {
    const g = pendingGame;
    pendingGame = undefined;
    runReview(g);
  }
}

/** Called from Play when a game ends. */
export function queueReview(g: GameInput) {
  pendingGame = g;
}

function renderPicker() {
  const user = h('input', { placeholder: 'Lichess username', value: settings.lichessUser });
  const status = h('div', { class: 'muted' });
  const list = h('div', { class: 'gamelist' });
  const load = async () => {
    const name = user.value.trim();
    if (!name) return;
    settings.lichessUser = name;
    saveSettings();
    status.textContent = 'Loading your recent games from Lichess…';
    clear(list);
    try {
      const games = await fetchUserGames(name, 25);
      status.textContent = games.length ? 'Pick a game to review. Games with ⚡ already have Lichess computer analysis, so the review is instant.' : 'No standard games found.';
      for (const g of games) list.append(gameRow(g, name));
    } catch (e) {
      status.textContent = `Couldn't load games: ${(e as Error).message}`;
    }
  };
  user.addEventListener('keydown', e => e.key === 'Enter' && load());

  const pgn = h('textarea', { placeholder: 'Or paste a PGN from any site…', rows: 4 });
  const pgnColor = h('select', {}, h('option', { value: 'white' }, 'I was White'), h('option', { value: 'black' }, 'I was Black'), h('option', { value: 'both' }, 'Review both sides'));
  const loadPgn = () => {
    const games = parsePgn(pgn.value);
    if (!games.length) return (status.textContent = 'Could not read that PGN.');
    const g = games[0];
    const pos = startingPosition(g.headers);
    if (pos.isErr) return (status.textContent = 'Unsupported starting position.');
    const p = pos.unwrap();
    const sans: string[] = [];
    for (const node of g.moves.mainline()) {
      const m = parseSan(p, node.san);
      if (!m) break;
      sans.push(makeSanAndPlay(p, m));
    }
    const label = `${g.headers.get('White') ?? '?'} vs ${g.headers.get('Black') ?? '?'}`;
    runReview({ id: `pgn-${Date.now()}`, label, sans, userColor: pgnColor.value as GameInput['userColor'] });
  };

  clear(side).append(
    h('h2', {}, 'Review my games'),
    h('p', { class: 'muted' }, 'Import your recent Lichess games. Every move is checked with Stockfish; your inaccuracies, mistakes and blunders are explained and saved as personal puzzles.'),
    h('div', { class: 'row' }, user, h('button', { class: 'primary', onclick: load }, 'Load games')),
    status,
    list,
    h('details', {}, h('summary', {}, 'Paste a PGN instead'), pgn, h('div', { class: 'row' }, pgnColor, h('button', { onclick: loadPgn }, 'Review PGN'))),
  );
  if (settings.lichessUser) load();
}

function gameRow(g: LichessGame, me: string): HTMLElement {
  const isWhite = g.players.white.user?.name.toLowerCase() === me.toLowerCase();
  const color = isWhite ? 'white' : 'black';
  const opp = g.players[isWhite ? 'black' : 'white'];
  const oppName = opp.user?.name ?? (opp.aiLevel ? `Stockfish level ${opp.aiLevel}` : 'Anonymous');
  const result = !g.winner ? '½' : g.winner === color ? 'Won' : 'Lost';
  const date = new Date(g.createdAt).toLocaleDateString();
  const label = `vs ${oppName} (${opp.rating ?? '?'}) · ${g.speed} · ${date}`;
  return h('button', {
    class: 'gamerow',
    onclick: () => runReview({ id: g.id, label, sans: g.moves.split(' '), userColor: color, lichessAnalysis: g.analysis }),
  },
    h('span', { class: `res res-${result[0]}` }, result),
    h('span', {}, `${isWhite ? '⚪' : '⚫'} vs ${oppName} `, h('small', { class: 'muted' }, `${opp.rating ?? ''}`)),
    h('small', { class: 'muted' }, `${g.opening?.name ?? ''}`),
    h('small', { class: 'muted' }, `${g.speed} · ${date} ${g.analysis ? '⚡' : ''}`),
  );
}

async function runReview(g: GameInput) {
  reviewColor = g.userColor;
  board.cg.set({ orientation: g.userColor === 'black' ? 'black' : 'white' });
  const bar = h('progress', { max: 100, value: 0 });
  clear(side).append(h('h2', {}, g.label), h('p', {}, 'Analysing with Stockfish…'), bar);
  clear(detail);
  review = await reviewGame(g, (d, t) => (bar.value = Math.round((100 * d) / t)));
  for (const m of review.mistakes) saveMistake(m);
  renderReview(g);
  const first = review.plies.findIndex(p => p.mistake && p.mistake.kind !== 'inaccuracy');
  go(first >= 0 ? first : -1);
}

function renderReview(g: GameInput) {
  if (!review) return;
  const r = review;
  const counts = (c: 'white' | 'black') => {
    const ms = r.plies.filter(p => p.mistake && p.mistake.color === c).map(p => p.mistake!);
    const k = (x: string) => ms.filter(m => m.kind === x).length;
    return `${k('inaccuracy')} inaccuracies · ${k('mistake')} mistakes · ${k('blunder')} blunders`;
  };
  const moves = h('div', { class: 'moves' });
  r.plies.forEach((p, i) => {
    if (i % 2 === 0) moves.append(h('span', { class: 'mvnum' }, `${i / 2 + 1}.`));
    const k = p.mistake?.kind;
    moves.append(h('button', { class: `mv ${k ?? ''}`, 'data-i': i, onclick: () => go(i) }, p.san + (k === 'blunder' ? '??' : k === 'mistake' ? '?' : k === 'inaccuracy' ? '?!' : '')));
  });
  const sides: ('white' | 'black')[] = g.userColor === 'both' ? ['white', 'black'] : [g.userColor];
  clear(side).append(
    h('h2', {}, g.label),
    !g.id.startsWith('pgn-') && !g.id.startsWith('play-') ? h('a', { href: gameUrl(g.id), target: '_blank' }, 'Open on Lichess ↗') : '',
    ...sides.map(c => h('p', {}, h('b', {}, `${c === 'white' ? 'White' : 'Black'} accuracy ${r.accuracy[c]}%`), h('br'), h('small', { class: 'muted' }, counts(c)))),
    moves,
    h('button', { onclick: () => renderPicker() }, '← Back to games'),
  );
}

function go(i: number) {
  if (!review) return;
  cursor = Math.max(-1, Math.min(review.plies.length - 1, i));
  side.querySelectorAll('.mv').forEach(b => b.classList.toggle('cur', Number((b as HTMLElement).dataset.i) === cursor));
  side.querySelector('.mv.cur')?.scrollIntoView({ block: 'nearest' });
  const p = cursor >= 0 ? review.plies[cursor] : undefined;
  setEval(p ? p.evalAfter : 20);
  if (p?.mistake) {
    // show the position BEFORE the mistake, with what you played (red) and what was best (green)
    board.setFen(p.fenBefore, cursor > 0 ? review.plies[cursor - 1].uci : undefined);
    board.arrows([{ uci: p.uci, brush: 'red' }, { uci: p.mistake.best, brush: 'green' }]);
    renderMistake(p);
  } else {
    board.setFen(p ? p.fenAfter : review.plies[0]?.fenBefore ?? INITIAL_FEN, p?.uci);
    board.arrows([]);
    clear(detail).append(p ? h('p', { class: 'muted' }, `${p.san} · eval ${fmtEval(p.evalAfter)}`) : h('p', { class: 'muted' }, 'Use ◀ ▶ or the arrow keys. Coloured moves are your mistakes.'));
  }
  const fen = p?.mistake ? p.fenBefore : p ? p.fenAfter : review.plies[0]?.fenBefore ?? INITIAL_FEN;
  const panel = coachPanel({
    getFen: () => fen,
    student: () => (reviewColor === 'both' ? undefined : reviewColor),
    showArrows: a => board.arrows(a),
  });
  detail.append(
    h('hr'),
    panel.el,
    h('button', { class: 'small', onclick: () => openInAnalysis(fen, reviewColor === 'black' ? 'black' : 'white') }, '♟ Open this position on the analysis board'),
  );
}

function setEval(cpWhite: number) {
  const fill = evalBar.firstElementChild as HTMLElement;
  fill.style.height = `${winPct(cpWhite)}%`;
  evalBar.title = fmtEval(cpWhite);
}

function renderMistake(p: PlyInfo) {
  const m = p.mistake!;
  const coachBox = h('div', { class: 'coach' }, m.coach ?? '');
  const askBtn = h('button', { class: 'primary', onclick: () => ask(m, coachBox, askBtn) }, m.coach ? 'Ask again' : '🎓 Explain this (Claude coach)');
  if (!coachAvailable()) askBtn.title = 'Add your Anthropic API key in Settings';
  clear(detail).append(
    h('div', { class: `badge ${m.kind}` }, `${m.kind[0].toUpperCase()}${m.kind.slice(1)}: ${m.playedSan}`, h('span', { class: 'muted' }, ` (−${m.lossPct}% winning chances)`)),
    h('p', {}, h('span', { class: 'red' }, '■ '), `You played ${m.playedSan}. `, h('span', { class: 'green' }, '■ '), `Best was ${m.bestSan}.`),
    h('p', { class: 'small' }, h('b', {}, 'Best line: '), m.bestLine),
    m.replyLine ? h('p', { class: 'small' }, h('b', {}, 'Their best reply to your move: '), m.replyLine) : '',
    h('p', {}, m.hint),
    h('div', { class: 'tags' }, ...m.themes.map(t => h('span', { class: 'tag' }, THEME_LABELS[t] ?? t))),
    askBtn,
    coachBox,
  );
}

async function ask(m: Mistake, box: HTMLElement, btn: HTMLButtonElement) {
  btn.disabled = true;
  box.textContent = 'Thinking…';
  try {
    m.coach = await explainMistake(m);
    updateMistake(m.id, { coach: m.coach });
    box.textContent = m.coach;
  } catch (e) {
    box.textContent = (e as Error).message;
  } finally {
    btn.disabled = false;
  }
}

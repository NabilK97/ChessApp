// Turns a game into a list of classified, theme-tagged mistakes.
import { engine, whiteCp, winPct, fmtEval, type Analysis } from './engine';
import { posFromFen, fenOf, sanToUci, uciToSan, pvToSan, formatLine, forkTargets, phaseOf, parseUci, VALUE, INITIAL_FEN } from './chess';
import { attacks } from 'chessops';
import type { Mistake, MistakeKind } from './store';
import type { LichessAnalysisEntry } from './lichess';

export interface GameInput {
  id: string;
  label: string;
  sans: string[];
  userColor: 'white' | 'black' | 'both';
  lichessAnalysis?: LichessAnalysisEntry[];
}

export interface PlyInfo {
  ply: number;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  evalAfter: number; // white cp
  mistake?: Mistake;
}

export interface GameReview {
  plies: PlyInfo[];
  mistakes: Mistake[];
  accuracy: Record<'white' | 'black', number>;
}

const DEPTH = 13;

function kindFor(loss: number): MistakeKind | undefined {
  if (loss >= 30) return 'blunder';
  if (loss >= 20) return 'mistake';
  if (loss >= 10) return 'inaccuracy';
  return undefined;
}

/** Lichess-style move accuracy from win% before/after (mover POV). */
const moveAccuracy = (before: number, after: number) =>
  Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, before - after)) - 3.1669));

export async function reviewGame(g: GameInput, onProgress?: (done: number, total: number) => void): Promise<GameReview> {
  // 1. replay moves
  const fens = [INITIAL_FEN];
  const ucis: string[] = [];
  const pos = posFromFen(INITIAL_FEN);
  for (const san of g.sans) {
    const uci = sanToUci(pos, san);
    if (!uci) break;
    ucis.push(uci);
    pos.play(parseUci(uci)!);
    fens.push(fenOf(pos));
  }
  const n = ucis.length;

  // 2. evaluation of every position (White POV). Use Lichess server analysis when present.
  const evals: number[] = new Array(n + 1);
  const la = g.lichessAnalysis;
  if (la && la.length >= n) {
    evals[0] = 20;
    for (let i = 0; i < n; i++) {
      const e = la[i];
      evals[i + 1] = e.mate !== undefined ? (e.mate > 0 ? 10000 - e.mate : -10000 - e.mate) : e.eval ?? 0;
    }
    onProgress?.(n, n);
  } else {
    const eng = engine();
    let done = 0;
    await Promise.all(
      fens.map(async (fen, i) => {
        const p = posFromFen(fen);
        if (p.isEnd()) {
          evals[i] = p.isCheckmate() ? (p.turn === 'white' ? -10000 : 10000) : 0;
        } else {
          const a = await eng.analyse(fen, DEPTH);
          evals[i] = whiteCp(a.lines[0], p.turn === 'white');
        }
        onProgress?.(++done, fens.length);
      }),
    );
  }

  // 3. classify moves
  const plies: PlyInfo[] = [];
  const mistakes: Mistake[] = [];
  const accSum = { white: 0, black: 0 };
  const accN = { white: 0, black: 0 };
  for (let i = 0; i < n; i++) {
    const color = i % 2 === 0 ? 'white' : 'black';
    const sign = color === 'white' ? 1 : -1;
    const before = winPct(sign * evals[i]);
    const after = winPct(sign * evals[i + 1]);
    const loss = before - after;
    accSum[color] += moveAccuracy(before, after);
    accN[color]++;
    const info: PlyInfo = { ply: i, san: g.sans[i], uci: ucis[i], fenBefore: fens[i], fenAfter: fens[i + 1], evalAfter: evals[i + 1] };
    plies.push(info);
    const kind = kindFor(loss);
    if (kind && (g.userColor === 'both' || g.userColor === color)) {
      const m = await buildMistake(g, i, color, fens[i], ucis[i], evals[i], evals[i + 1], loss, kind);
      info.mistake = m;
      mistakes.push(m);
    }
  }
  const acc = (c: 'white' | 'black') => (accN[c] ? Math.round(accSum[c] / accN[c]) : 0);
  return { plies, mistakes, accuracy: { white: acc('white'), black: acc('black') } };
}

async function buildMistake(
  g: GameInput, ply: number, color: 'white' | 'black', fen: string, played: string,
  evalBefore: number, evalAfter: number, lossPct: number, kind: MistakeKind,
): Promise<Mistake> {
  const eng = engine();
  const [best, reply] = await Promise.all([eng.analyse(fen, DEPTH + 2, 2), eng.analyse(fenAfter(fen, played), DEPTH + 1)]);
  const bestUci = best.lines[0]?.pv[0] ?? best.bestmove;
  const bestSans = pvToSan(fen, best.lines[0]?.pv ?? [bestUci]);
  const afterFen = fenAfter(fen, played);
  const replySans = pvToSan(afterFen, reply.lines[0]?.pv ?? []);
  const { themes, hint } = describe(fen, played, bestUci, best, reply, evalBefore, evalAfter, color);
  return {
    id: `${g.id}:${ply}`,
    gameId: g.id,
    gameLabel: g.label,
    ply,
    color,
    fen,
    played,
    playedSan: uciToSan(posFromFen(fen), played),
    best: bestUci,
    bestSan: bestSans[0] ?? bestUci,
    bestLine: formatLine(fen, bestSans),
    replyLine: formatLine(afterFen, replySans),
    evalBefore,
    evalAfter,
    lossPct: Math.round(lossPct),
    kind,
    themes,
    hint,
    solvedCount: 0,
    failedCount: 0,
  };
}

function fenAfter(fen: string, uci: string): string {
  const p = posFromFen(fen);
  p.play(parseUci(uci)!);
  return fenOf(p);
}

const ROLE_NAME: Record<string, string> = { pawn: 'pawn', knight: 'knight', bishop: 'bishop', rook: 'rook', queen: 'queen', king: 'king' };

/** Rule-based tagging + a short plain-language explanation. */
function describe(
  fen: string, played: string, bestUci: string, best: Analysis, reply: Analysis,
  evalBefore: number, evalAfter: number, color: 'white' | 'black',
): { themes: string[]; hint: string } {
  const pos = posFromFen(fen);
  const themes = new Set<string>();
  const notes: string[] = [];
  const bestLine = best.lines[0];
  const replyLine = reply.lines[0];
  const bestSan = uciToSan(pos, bestUci);
  const playedSan = uciToSan(pos, played);

  // Missed mate
  if (bestLine?.mate !== undefined && bestLine.mate > 0) {
    themes.add('mate');
    if (bestLine.mate === 1) themes.add('mateIn1');
    if (bestLine.mate === 2) themes.add('mateIn2');
    notes.push(`You had a forced mate in ${bestLine.mate} starting with ${bestSan}.`);
  }
  // Allowed mate
  if (replyLine?.mate !== undefined && replyLine.mate > 0) {
    themes.add('mate');
    themes.add('defensiveMove');
    notes.push(`After ${playedSan} your opponent has a forced mate in ${replyLine.mate}. Always check your king's safety before moving.`);
  }

  // What does the best move do?
  const bm = parseUci(bestUci);
  if (bm && 'from' in bm) {
    const captured = pos.board.get(bm.to);
    const afterBest = pos.clone();
    afterBest.play(bm);
    if (captured && captured.color !== color) {
      const mover = pos.board.get(bm.from)!;
      const defended = isDefended(fen, bm.to);
      if (!defended || VALUE[captured.role] > VALUE[mover.role]) {
        themes.add('hangingPiece');
        notes.push(`${bestSan} wins material: the ${ROLE_NAME[captured.role]} on ${bestUci.slice(2, 4)} was ${defended ? 'worth more than the attacker' : 'undefended'}.`);
      }
    }
    const targets = forkTargets(afterBest, bm.to);
    if (targets.length >= 2) {
      themes.add('fork');
      notes.push(`${bestSan} attacks two targets at once (${targets.map(r => ROLE_NAME[r]).join(' and ')}): a fork.`);
    }
    if (afterBest.isCheck() && !themes.has('mate')) notes.push(`${bestSan} comes with check, which forces your opponent's reply.`);
  }

  // What does the opponent's best reply do after the played move?
  const rp = replyLine?.pv[0] ? parseUci(replyLine.pv[0]) : undefined;
  if (rp && 'from' in rp) {
    const afterPlayed = posFromFen(fenAfter(fen, played));
    const victim = afterPlayed.board.get(rp.to);
    const replySan = uciToSan(afterPlayed, replyLine!.pv[0]);
    if (victim && victim.color === color && VALUE[victim.role] >= 3) {
      themes.add('hangingPiece');
      notes.push(`After ${playedSan}, your ${ROLE_NAME[victim.role]} on ${replyLine!.pv[0].slice(2, 4)} can be taken with ${replySan}. Before each move, ask "what is left undefended?"`);
    } else {
      const ap = afterPlayed.clone();
      ap.play(rp);
      const t = forkTargets(ap, rp.to);
      if (t.length >= 2) {
        themes.add('fork');
        notes.push(`After ${playedSan}, ${replySan} forks your ${t.map(r => ROLE_NAME[r]).join(' and ')}.`);
      } else if (!themes.has('mate')) {
        notes.push(`Your opponent's strongest answer is ${replySan}.`);
      }
    }
  }

  if (!themes.size) themes.add(Math.abs(evalBefore) > 150 ? 'advantage' : 'short');
  themes.add(phaseOf(pos));

  const sign = color === 'white' ? 1 : -1;
  notes.unshift(`${playedSan} changed the evaluation from ${fmtEval(evalBefore)} to ${fmtEval(evalAfter)} (${sign * evalAfter < sign * evalBefore ? 'worse for you' : 'about the same'}). Best was ${bestSan}.`);
  return { themes: [...themes], hint: notes.join(' ') };
}

function isDefended(fen: string, sq: number): boolean {
  // Is the piece on sq defended by another piece of its own side?
  const pos = posFromFen(fen);
  const victim = pos.board.get(sq);
  if (!victim) return false;
  const owner = victim.color;
  for (const from of pos.board[owner]) {
    if (from === sq) continue;
    const p = pos.board.get(from)!;
    const occ = pos.board.occupied;
    if (attacksSq(p, from, occ, sq)) return true;
  }
  return false;
}

const attacksSq = (p: Parameters<typeof attacks>[0], from: number, occ: Parameters<typeof attacks>[2], sq: number) => attacks(p, from, occ).has(sq);


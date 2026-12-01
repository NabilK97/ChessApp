// Full position report: Stockfish evaluation + best lines + the opponent's threat (null move)
// + rule-based positional features. Used by the coach panel and as grounding for Claude.
import { engine, whiteCp, winPct, fmtEval } from './engine';
import { posFromFen, pvToSan, formatLine, uciToSan, sanToUci, parseUci } from './chess';
import { positionFeatures, type PositionFeatures } from './positional';
import { parseFen, makeFen } from 'chessops/fen';
import { Chess, type Color } from 'chessops';

export interface CandidateMove {
  uci: string;
  san: string;
  evalWhite: number;
  line: string; // formatted SAN line
}

export interface Threat {
  by: Color;
  uci: string;
  san: string;
  line: string;
  serious: boolean; // ignoring it would cost real winning chances
}

export interface PositionReport {
  fen: string;
  turn: Color;
  evalWhite: number;
  verdict: string;
  candidates: CandidateMove[];
  threat?: Threat;
  features: PositionFeatures;
}

const DEPTH = 14;
const cache = new Map<string, Promise<PositionReport>>();

export function verdict(cpWhite: number): string {
  const side = cpWhite > 0 ? 'White' : 'Black';
  const a = Math.abs(cpWhite);
  if (a >= 9000) return `${side} has a forced mate`;
  if (a < 35) return 'The position is roughly equal';
  if (a < 90) return `${side} is slightly better`;
  if (a < 200) return `${side} is clearly better`;
  if (a < 500) return `${side} is winning`;
  return `${side} is completely winning`;
}

/** Same position with the other side to move (only valid when the side to move is not in check). */
function nullMoveFen(fen: string): string | undefined {
  const setup = parseFen(fen).unwrap();
  setup.turn = setup.turn === 'white' ? 'black' : 'white';
  setup.epSquare = undefined;
  const pos = Chess.fromSetup(setup);
  return pos.isOk ? makeFen(pos.unwrap().toSetup()) : undefined;
}

export function analysePosition(fen: string): Promise<PositionReport> {
  let p = cache.get(fen);
  if (!p) {
    p = build(fen);
    cache.set(fen, p);
    p.catch(() => cache.delete(fen));
  }
  return p;
}

async function build(fen: string): Promise<PositionReport> {
  const pos = posFromFen(fen);
  const features = positionFeatures(pos);
  const white = pos.turn === 'white';
  if (pos.isEnd()) {
    const o = pos.outcome();
    const ev = !o?.winner ? 0 : o.winner === 'white' ? 10000 : -10000;
    return { fen, turn: pos.turn, evalWhite: ev, verdict: o?.winner ? `Checkmate: ${o.winner === 'white' ? 'White' : 'Black'} has won` : 'The game is drawn', candidates: [], features };
  }
  const a = await engine().analyse(fen, DEPTH, 3);
  const candidates = a.lines.filter(l => l.pv.length).map(l => {
    const sans = pvToSan(fen, l.pv, 8);
    return { uci: l.pv[0], san: sans[0] ?? l.pv[0], evalWhite: whiteCp(l, white), line: formatLine(fen, sans) };
  });
  const evalWhite = candidates[0]?.evalWhite ?? 0;

  let threat: Threat | undefined;
  const nf = !pos.isCheck() ? nullMoveFen(fen) : undefined;
  if (nf) {
    const t = await engine().analyse(nf, DEPTH - 2, 1);
    const l = t.lines[0];
    if (l?.pv.length) {
      const by: Color = white ? 'black' : 'white';
      const tWhite = whiteCp(l, !white);
      // how much the opponent would gain (their win%) if the side to move "passed"
      const gain = by === 'white' ? winPct(tWhite) - winPct(evalWhite) : winPct(evalWhite) - winPct(tWhite);
      const sans = pvToSan(nf, l.pv, 6);
      threat = { by, uci: l.pv[0], san: sans[0] ?? uciToSan(posFromFen(nf), l.pv[0]), line: formatLine(nf, sans), serious: gain >= 12 };
    }
  }
  return { fen, turn: pos.turn, evalWhite, verdict: verdict(evalWhite), candidates, threat, features };
}

/** Evaluate specific moves from a position (used by Claude's tool and follow-up questions). */
export async function checkMoves(fen: string, sans: string[]): Promise<string> {
  const out: string[] = [];
  for (const san of sans.slice(0, 5)) {
    const pos = posFromFen(fen);
    const uci = sanToUci(pos, san.trim());
    if (!uci) {
      out.push(`${san}: illegal or unreadable move in this position.`);
      continue;
    }
    const moveSan = uciToSan(pos, uci);
    pos.play(parseUci(uci)!);
    const after = makeFen(pos.toSetup());
    if (pos.isEnd()) {
      const o = pos.outcome();
      out.push(`${moveSan}: ${o?.winner ? 'checkmate' : 'draw (stalemate or insufficient material)'}.`);
      continue;
    }
    const a = await engine().analyse(after, DEPTH - 1, 1);
    const l = a.lines[0];
    const ev = whiteCp(l, pos.turn === 'white');
    const reply = formatLine(after, pvToSan(after, l?.pv ?? [], 6));
    out.push(`${moveSan}: eval after it ${fmtEval(ev)} (White's view; ${verdict(ev).toLowerCase()}). Best play continues: ${reply || '(none)'}`);
  }
  return out.join('\n');
}

export { fmtEval };

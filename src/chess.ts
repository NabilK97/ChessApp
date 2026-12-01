// Chess helpers built on chessops + a chessground board factory.
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import { Chess, makeUci, parseUci, parseSquare, opposite, attacks, type Position, type Color, type Role, type NormalMove } from 'chessops';
import { parseFen, makeFen, INITIAL_FEN } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { chessgroundDests } from 'chessops/compat';

export { INITIAL_FEN };

export const posFromFen = (fen: string): Chess => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
export const fenOf = (pos: Position) => makeFen(pos.toSetup());

/** UCI in standard form (castling as e1g1, not chessops' king-takes-rook e1h1). */
export function stdUci(pos: Position, m: NormalMove): string {
  const piece = pos.board.get(m.from);
  const own = pos.board.get(m.to);
  if (piece?.role === 'king' && own?.role === 'rook' && own.color === piece.color) {
    const to = (m.to & 7) > (m.from & 7) ? (m.from & ~7) + 6 : (m.from & ~7) + 2;
    return makeUci({ from: m.from, to });
  }
  return makeUci(m);
}

export function sanToUci(pos: Position, san: string): string | undefined {
  const m = parseSan(pos, san);
  return m && 'from' in m ? stdUci(pos, m) : undefined;
}

export function uciToSan(pos: Position, uci: string): string {
  const m = parseUci(uci);
  return m ? makeSan(pos, m) : uci;
}

/** SAN for a sequence of UCI moves starting from fen (stops at first illegal). */
export function pvToSan(fen: string, pv: string[], max = 6): string[] {
  const pos = posFromFen(fen);
  const out: string[] = [];
  for (const u of pv.slice(0, max)) {
    const m = parseUci(u);
    if (!m || !pos.isLegal(m)) break;
    out.push(makeSan(pos, m));
    pos.play(m);
  }
  return out;
}

export function formatLine(fen: string, sans: string[]): string {
  const pos = posFromFen(fen);
  let n = pos.fullmoves;
  let white = pos.turn === 'white';
  const parts: string[] = [];
  sans.forEach((s, i) => {
    if (white) parts.push(`${n}.${s}`);
    else parts.push(i === 0 ? `${n}...${s}` : s);
    if (!white) n++;
    white = !white;
  });
  return parts.join(' ');
}

export const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

export function material(pos: Position, color: Color): number {
  let sum = 0;
  for (const sq of pos.board[color]) sum += VALUE[pos.board.getRole(sq)!];
  return sum;
}

/** Squares attacked by `color` pieces. */
function attackedBy(pos: Position, color: Color, sq: number): boolean {
  for (const from of pos.board[color]) {
    const p = pos.board.get(from)!;
    if (attacks(p, from, pos.board.occupied).has(sq)) return true;
  }
  return false;
}

/** Valuable enemy pieces (or king) attacked by the piece on `sq` after it moved there. */
export function forkTargets(pos: Position, sq: number): Role[] {
  const p = pos.board.get(sq);
  if (!p) return [];
  const targets: Role[] = [];
  for (const t of attacks(p, sq, pos.board.occupied)) {
    const victim = pos.board.get(t);
    if (victim && victim.color !== p.color && (victim.role === 'king' || VALUE[victim.role] > VALUE[p.role] || !attackedBy(pos, victim.color, sq) && VALUE[victim.role] >= 3))
      targets.push(victim.role);
  }
  return targets;
}

export type Phase = 'opening' | 'middlegame' | 'endgame';
export function phaseOf(pos: Position): Phase {
  const nonPawn = (c: Color) => material(pos, c) - pos.board.pieces(c, 'pawn').size();
  if (pos.fullmoves <= 12) return 'opening';
  if (nonPawn('white') + nonPawn('black') <= 26) return 'endgame';
  return 'middlegame';
}

export { opposite, parseUci, makeUci, parseSquare };
export type { Color, NormalMove };

// ---------- Board ----------

export interface BoardOpts {
  orientation?: Color;
  onMove?: (uci: string) => void;
  viewOnly?: boolean;
}

export class Board {
  cg: Api;
  pos: Chess;
  private onMove?: (uci: string) => void;
  playable: Color | 'both' | 'none' = 'both';

  constructor(el: HTMLElement, opts: BoardOpts = {}) {
    this.pos = Chess.default();
    this.onMove = opts.onMove;
    this.cg = Chessground(el, {
      orientation: opts.orientation ?? 'white',
      viewOnly: opts.viewOnly,
      animation: { duration: 180 },
      movable: { free: false, showDests: true, events: { after: (o, d) => this.userMove(o, d) } },
      premovable: { enabled: false },
      drawable: { enabled: true },
    });
    this.setFen(INITIAL_FEN);
  }

  private userMove(orig: Key, dest: Key) {
    const from = parseSquare(orig)!;
    const to = parseSquare(dest)!;
    const piece = this.pos.board.get(from);
    let uci = orig + dest;
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) uci += 'q';
    // chessground shows castling as king -> rook square; chessops accepts both, normalise via parse
    const m = parseUci(uci) as NormalMove;
    if (!this.pos.isLegal(m)) {
      this.sync();
      return;
    }
    void to;
    this.onMove?.(stdUci(this.pos, m));
  }

  setFen(fen: string, lastMove?: string) {
    this.pos = posFromFen(fen);
    this.sync(lastMove);
  }

  play(uci: string) {
    const m = parseUci(uci)!;
    this.pos.play(m);
    this.sync(uci);
  }

  sync(lastMove?: string) {
    const turn = this.pos.turn;
    const canMove = this.playable === 'both' || this.playable === turn;
    this.cg.set({
      fen: fenOf(this.pos),
      turnColor: turn,
      check: this.pos.isCheck(),
      lastMove: lastMove ? ([lastMove.slice(0, 2), lastMove.slice(2, 4)] as Key[]) : undefined,
      movable: { color: canMove ? turn : undefined, dests: canMove ? (chessgroundDests(this.pos) as Map<Key, Key[]>) : new Map() },
    });
  }

  arrows(list: { uci: string; brush: string }[]) {
    this.cg.setAutoShapes(list.map(a => ({ orig: a.uci.slice(0, 2) as Key, dest: a.uci.slice(2, 4) as Key, brush: a.brush })));
  }
}

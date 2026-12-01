// Maia-2 (CSSLab, University of Toronto): a neural network trained on millions of Lichess games
// to predict the move a human of a given rating would play. https://github.com/CSSLab/maia2
// The weights run in the browser (src/maia/worker.ts); this file encodes positions exactly like
// the reference Python code (maia2/utils.py: board_to_tensor, mirror for Black, move list).
import { parseUci, type Role } from 'chessops';
import { posFromFen, stdUci } from '../chess';
import ALL_MOVES from './moves.json';
import type { MaiaRequest, MaiaResponse } from './worker';

const MOVE_INDEX = new Map<string, number>((ALL_MOVES as string[]).map((m, i) => [m, i]));
const ROLE_CH: Record<Role, number> = { pawn: 0, knight: 1, bishop: 2, rook: 3, queen: 4, king: 5 };

/** Maia-2 rating buckets: 0 = under 1100, 1..9 = 1100-1199 … 1900-1999, 10 = 2000+. */
export function eloCategory(elo: number): number {
  if (elo < 1100) return 0;
  if (elo >= 2000) return 10;
  return Math.floor((elo - 1100) / 100) + 1;
}

export function eloLabel(elo: number): string {
  const c = eloCategory(elo);
  if (c === 0) return 'under 1100';
  if (c === 10) return '2000+';
  const lo = 1100 + (c - 1) * 100;
  return `${lo}–${lo + 99}`;
}

const flipSq = (sq: number) => sq ^ 56; // mirror rank, keep file
const flipUci = (u: string) => u[0] + (9 - +u[1]) + u[2] + (9 - +u[3]) + u.slice(4);
const sqIndex = (name: string) => name.charCodeAt(0) - 97 + 8 * (+name[1] - 1);

/**
 * 18×8×8 input planes. Black to move is mirrored (python-chess `board.mirror()`) so the
 * network always sees the side to move as White.
 * `lastUci` lets us set the en-passant plane after any double pawn push, as python-chess
 * does during training (FENs only carry it when the capture is legal).
 */
export function encode(fen: string, lastUci?: string): { planes: Float32Array; mirrored: boolean } {
  const pos = posFromFen(fen);
  const mirrored = pos.turn === 'black';
  const t = new Float32Array(18 * 64);
  for (const sq of pos.board.occupied) {
    const p = pos.board.get(sq)!;
    const white = (p.color === 'white') !== mirrored;
    const s = mirrored ? flipSq(sq) : sq;
    t[(ROLE_CH[p.role] + (white ? 0 : 6)) * 64 + s] = 1;
  }
  const fill = (ch: number) => t.fill(1, ch * 64, ch * 64 + 64);
  fill(12); // side to move is White after mirroring
  const castling = fen.split(' ')[2] ?? '-';
  const rights = mirrored ? ['k', 'q', 'K', 'Q'] : ['K', 'Q', 'k', 'q'];
  rights.forEach((r, i) => castling.includes(r) && fill(13 + i));
  let ep: number | undefined;
  const fenEp = fen.split(' ')[3];
  if (fenEp && fenEp !== '-') ep = sqIndex(fenEp);
  else if (lastUci && lastUci.length >= 4) {
    const from = sqIndex(lastUci.slice(0, 2));
    const to = sqIndex(lastUci.slice(2, 4));
    if (pos.board.get(to)?.role === 'pawn' && Math.abs(to - from) === 16) ep = (from + to) / 2;
  }
  if (ep !== undefined) t[17 * 64 + (mirrored ? flipSq(ep) : ep)] = 1;
  return { planes: t, mirrored };
}

export interface MaiaMove {
  uci: string;
  p: number; // probability a human at this level plays it
}
export interface MaiaPrediction {
  moves: MaiaMove[]; // legal moves, most likely first
  whiteWin: number; // Maia's expected score for White, 0..1
}

type Status = 'idle' | 'loading' | 'ready' | 'error';

class Maia {
  status: Status = 'idle';
  error = '';
  progress = 0; // 0..1 while downloading
  private worker?: Worker;
  private loading?: Promise<void>;
  private nextId = 1;
  private pending = new Map<number, { resolve: (r: { logits: Float32Array; value: number }) => void; reject: (e: Error) => void }>();
  private listeners = new Set<() => void>();

  /** Subscribe to status/progress changes. Returns an unsubscribe function. */
  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach(f => f());
  }

  load(): Promise<void> {
    if (this.loading) return this.loading;
    this.status = 'loading';
    this.emit();
    this.loading = new Promise((resolve, reject) => {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      this.worker = w;
      w.onmessage = (e: MessageEvent<MaiaResponse>) => {
        const m = e.data;
        if (m.type === 'progress') {
          this.progress = m.loaded / m.total;
          this.emit();
        } else if (m.type === 'ready') {
          this.status = 'ready';
          this.progress = 1;
          this.emit();
          resolve();
        } else if (m.type === 'result') {
          this.pending.get(m.id)?.resolve(m);
          this.pending.delete(m.id);
        } else if (m.type === 'error') {
          if (m.id !== undefined) {
            this.pending.get(m.id)?.reject(new Error(m.message));
            this.pending.delete(m.id);
          } else {
            this.fail(m.message);
            reject(new Error(m.message));
          }
        }
      };
      w.onerror = e => {
        this.fail(e.message || 'Maia worker crashed');
        reject(new Error(this.error));
      };
      const url = new URL(`${import.meta.env.BASE_URL}maia/maia2-rapid.onnx`, location.href).href;
      w.postMessage({ type: 'load', url } satisfies MaiaRequest);
    });
    return this.loading;
  }

  private fail(message: string) {
    this.status = 'error';
    this.error = message;
    this.loading = undefined; // allow a retry
    this.worker?.terminate();
    this.worker = undefined;
    this.emit();
  }

  /**
   * Move probabilities for the side to move, as played by humans rated `elo`
   * against an opponent rated `oppElo` (Maia-2 is conditioned on both).
   */
  async predict(fen: string, elo: number, oppElo = elo, lastUci?: string): Promise<MaiaPrediction> {
    await this.load();
    const { planes, mirrored } = encode(fen, lastUci);
    const id = this.nextId++;
    const out = await new Promise<{ logits: Float32Array; value: number }>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ type: 'infer', id, board: planes, eloSelf: eloCategory(elo), eloOppo: eloCategory(oppElo) } satisfies MaiaRequest, [planes.buffer]);
    });
    const pos = posFromFen(fen);
    const legal: { uci: string; logit: number }[] = [];
    for (const [from, dests] of pos.allDests()) {
      for (const to of dests) {
        const base = stdUci(pos, { from, to });
        const isPromo = pos.board.get(from)?.role === 'pawn' && (to >> 3 === 7 || to >> 3 === 0);
        for (const uci of isPromo ? ['q', 'r', 'b', 'n'].map(p => base + p) : [base]) {
          const m = parseUci(uci);
          if (!m || !pos.isLegal(m)) continue;
          const idx = MOVE_INDEX.get(mirrored ? flipUci(uci) : uci);
          if (idx !== undefined && !legal.some(l => l.uci === uci)) legal.push({ uci, logit: out.logits[idx] });
        }
      }
    }
    const max = Math.max(...legal.map(l => l.logit));
    const exps = legal.map(l => Math.exp(l.logit - max));
    const sum = exps.reduce((a, b) => a + b, 0);
    const moves = legal.map((l, i) => ({ uci: l.uci, p: exps[i] / sum })).sort((a, b) => b.p - a.p);
    let win = Math.max(0, Math.min(1, out.value / 2 + 0.5)); // side to move
    if (mirrored) win = 1 - win;
    return { moves, whiteWin: win };
  }
}

export const maia = new Maia();

// ---------- Opening book ----------
// Maia-2 was not trained on the first moves of games, so its opening play is odd (1.Nh3, 1.Na3…).
// When the Lichess opening explorer is unavailable we fall back to this book, built from the
// public-domain Lichess opening list (github.com/lichess-org/chess-openings): each move is
// weighted by how many named lines continue with it.

interface Book {
  moves: Record<string, Record<string, number>>;
  names: Record<string, string>;
}
let book: Promise<Book | undefined> | undefined;
const loadBook = () =>
  (book ??= fetch(`${import.meta.env.BASE_URL}maia/opening-book.json`)
    .then(r => (r.ok ? (r.json() as Promise<Book>) : undefined))
    .catch(() => undefined));

const bookKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/** Book moves for this position (share of named lines), most common first. */
export async function bookMoves(fen: string): Promise<{ uci: string; share: number }[]> {
  const entry = (await loadBook())?.moves[bookKey(fen)];
  if (!entry) return [];
  const total = Object.values(entry).reduce((a, c) => a + c, 0);
  return Object.entries(entry)
    .map(([uci, c]) => ({ uci, share: c / total }))
    .sort((a, b) => b.share - a.share);
}

/** Name of the opening reached in this position, if it is a named line. */
export async function openingName(fen: string): Promise<string | undefined> {
  return (await loadBook())?.names[bookKey(fen)];
}

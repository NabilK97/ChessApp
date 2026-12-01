// Thin UCI wrapper around Stockfish 19 (lite, single-threaded WASM) running in a Web Worker.

export interface EngineLine {
  multipv: number;
  depth: number;
  cp?: number; // centipawns from the side to move
  mate?: number; // mate in N from the side to move (negative = getting mated)
  pv: string[]; // UCI moves
}

export interface Analysis {
  fen: string;
  lines: EngineLine[]; // sorted by multipv
  bestmove: string;
}

type Job = { fen: string; depth: number; multipv: number; resolve: (a: Analysis) => void };

export class Engine {
  private worker: Worker;
  private ready: Promise<void>;
  private queue: Job[] = [];
  private current?: Job;
  private lines = new Map<number, EngineLine>();
  private lastMultiPv = 1;

  constructor(url = `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`) {
    this.worker = new Worker(url);
    let onReady!: () => void;
    this.ready = new Promise(r => (onReady = r));
    this.worker.onmessage = e => this.onLine(String(e.data), onReady);
    this.send('uci');
    this.send('setoption name Hash value 32');
    this.send('isready');
  }

  private send(cmd: string) {
    this.worker.postMessage(cmd);
  }

  private onLine(line: string, onReady: () => void) {
    if (line === 'readyok') onReady();
    if (line.startsWith('info') && line.includes(' pv ') && this.current) {
      const t = line.split(' ');
      const get = (k: string) => t[t.indexOf(k) + 1];
      const l: EngineLine = {
        multipv: t.includes('multipv') ? +get('multipv') : 1,
        depth: +get('depth'),
        pv: t.slice(t.indexOf('pv') + 1),
      };
      const si = t.indexOf('score');
      if (t[si + 1] === 'cp') l.cp = +t[si + 2];
      else if (t[si + 1] === 'mate') l.mate = +t[si + 2];
      this.lines.set(l.multipv, l);
    }
    if (line.startsWith('bestmove') && this.current) {
      const job = this.current;
      this.current = undefined;
      const lines = [...this.lines.values()].sort((a, b) => a.multipv - b.multipv);
      job.resolve({ fen: job.fen, lines, bestmove: line.split(' ')[1] });
      this.next();
    }
  }

  private async next() {
    if (this.current || !this.queue.length) return;
    await this.ready;
    if (this.current) return;
    const job = (this.current = this.queue.shift()!);
    this.lines.clear();
    if (job.multipv !== this.lastMultiPv) {
      this.send(`setoption name MultiPV value ${job.multipv}`);
      this.lastMultiPv = job.multipv;
    }
    this.send(`position fen ${job.fen}`);
    this.send(`go depth ${job.depth}`);
  }

  analyse(fen: string, depth = 12, multipv = 1): Promise<Analysis> {
    return new Promise(resolve => {
      this.queue.push({ fen, depth, multipv, resolve });
      this.next();
    });
  }

  /** Drop queued (not yet started) jobs. */
  clearQueue() {
    this.queue = [];
  }
}

let shared: Engine | undefined;
export const engine = () => (shared ??= new Engine());

/** Score of a line in centipawns from White's point of view (mates mapped to ±10000). */
export function whiteCp(line: EngineLine | undefined, whiteToMove: boolean): number {
  if (!line) return 0;
  let cp = line.mate !== undefined ? (line.mate > 0 ? 10000 - line.mate : -10000 - line.mate) : line.cp ?? 0;
  if (line.mate === 0) cp = -10000; // side to move is mated
  return whiteToMove ? cp : -cp;
}

/** Lichess "winning chances" mapped to 0..100 (White's win %). */
export function winPct(cpWhite: number): number {
  const cp = Math.max(-1000, Math.min(1000, cpWhite));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function fmtEval(cpWhite: number): string {
  if (Math.abs(cpWhite) >= 9000) {
    const n = 10000 - Math.abs(cpWhite);
    return `${cpWhite > 0 ? '' : '-'}M${n}`;
  }
  const v = cpWhite / 100;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}

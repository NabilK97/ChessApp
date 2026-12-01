// Lichess public API helpers (all called from the browser; Lichess allows CORS).
import { settings } from './store';

const LICHESS = 'https://lichess.org';
const EXPLORER = 'https://explorer.lichess.ovh';

function headers(accept = 'application/json'): HeadersInit {
  const h: Record<string, string> = { Accept: accept };
  if (settings.lichessToken) h.Authorization = `Bearer ${settings.lichessToken}`;
  return h;
}

export interface LichessAnalysisEntry {
  eval?: number;
  mate?: number;
  best?: string;
  variation?: string;
  judgment?: { name: string; comment: string };
}

export interface LichessGame {
  id: string;
  rated: boolean;
  variant: string;
  speed: string;
  perf: string;
  createdAt: number;
  status: string;
  winner?: 'white' | 'black';
  moves: string;
  initialFen?: string;
  opening?: { eco: string; name: string; ply: number };
  players: Record<'white' | 'black', { user?: { name: string }; rating?: number; aiLevel?: number }>;
  analysis?: LichessAnalysisEntry[];
}

export async function fetchUserGames(username: string, max = 20): Promise<LichessGame[]> {
  const params = new URLSearchParams({ max: String(max), evals: 'true', opening: 'true', moves: 'true', clocks: 'false', perfType: 'bullet,blitz,rapid,classical,correspondence' });
  const res = await fetch(`${LICHESS}/api/games/user/${encodeURIComponent(username)}?${params}`, { headers: headers('application/x-ndjson') });
  if (res.status === 404) throw new Error(`Lichess user "${username}" not found.`);
  if (res.status === 429) throw new Error('Lichess is rate-limiting requests. Wait a minute and try again.');
  if (!res.ok) throw new Error(`Lichess returned ${res.status}.`);
  const text = await res.text();
  return text
    .split('\n')
    .filter(l => l.trim())
    .map(l => JSON.parse(l) as LichessGame)
    .filter(g => g.variant === 'standard' && !g.initialFen && g.moves);
}

export async function fetchUserRating(username: string): Promise<number | undefined> {
  const res = await fetch(`${LICHESS}/api/user/${encodeURIComponent(username)}`, { headers: headers() });
  if (!res.ok) return undefined;
  const u = await res.json();
  const p = u.perfs ?? {};
  return p.rapid?.rating ?? p.blitz?.rating ?? p.classical?.rating;
}

export interface ExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
}
export interface ExplorerResult {
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMove[];
  opening?: { eco: string; name: string };
}

const BUCKETS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];

/** Lichess games played by humans near `rating` from this position. */
export async function explorer(fen: string, rating: number): Promise<ExplorerResult> {
  let i = BUCKETS.findIndex(b => b > rating) - 1;
  if (i < 0) i = BUCKETS.length - 1;
  const ratings = [BUCKETS[i], BUCKETS[Math.min(i + 1, BUCKETS.length - 1)]];
  const params = new URLSearchParams({ variant: 'standard', fen, ratings: [...new Set(ratings)].join(','), speeds: 'blitz,rapid,classical', moves: '12' });
  const res = await fetch(`${EXPLORER}/lichess?${params}`, { headers: headers() });
  if (!res.ok) throw new Error(`Explorer returned ${res.status}`);
  return res.json();
}

export interface LichessPuzzle {
  game: { id: string; pgn: string };
  puzzle: { id: string; rating: number; solution: string[]; themes: string[]; initialPly: number };
}

export async function nextPuzzle(theme: string): Promise<LichessPuzzle> {
  const params = new URLSearchParams({ angle: theme });
  const res = await fetch(`${LICHESS}/api/puzzle/next?${params}`, { headers: headers() });
  if (!res.ok) throw new Error(`Lichess puzzles returned ${res.status}`);
  return res.json();
}

export const gameUrl = (id: string) => `${LICHESS}/${id}`;
export const puzzleUrl = (id: string) => `${LICHESS}/training/${id}`;

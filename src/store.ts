// Tiny localStorage-backed persistence for settings and the mistakes you've made.

export interface Settings {
  lichessUser: string;
  lichessToken: string;
  anthropicKey: string;
  rating: number;
}

export type MistakeKind = 'inaccuracy' | 'mistake' | 'blunder';

export interface Mistake {
  id: string; // gameId:ply
  gameId: string;
  gameLabel: string;
  ply: number; // ply index of the move (0 = White's first move)
  color: 'white' | 'black';
  fen: string; // position before the move
  played: string; // uci
  playedSan: string;
  best: string; // uci
  bestSan: string;
  bestLine: string; // formatted SAN line
  replyLine: string; // what the opponent can do after your move
  evalBefore: number; // white cp
  evalAfter: number; // white cp
  lossPct: number; // win% lost, mover's POV
  kind: MistakeKind;
  themes: string[]; // Lichess puzzle theme keys
  hint: string; // rule-based explanation
  coach?: string; // Claude explanation
  solvedCount: number;
  failedCount: number;
}

const KEY_SETTINGS = 'cc.settings';
const KEY_MISTAKES = 'cc.mistakes';

const defaults: Settings = { lichessUser: '', lichessToken: '', anthropicKey: '', rating: 1650 };

export const settings: Settings = { ...defaults, ...JSON.parse(localStorage.getItem(KEY_SETTINGS) || '{}') };
export const saveSettings = () => localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings));

let mistakes: Record<string, Mistake> = JSON.parse(localStorage.getItem(KEY_MISTAKES) || '{}');
const persist = () => localStorage.setItem(KEY_MISTAKES, JSON.stringify(mistakes));

export const allMistakes = () => Object.values(mistakes);
export const getMistake = (id: string) => mistakes[id];
export function saveMistake(m: Mistake) {
  const prev = mistakes[m.id];
  mistakes[m.id] = prev ? { ...m, coach: m.coach ?? prev.coach, solvedCount: prev.solvedCount, failedCount: prev.failedCount } : m;
  persist();
}
export function updateMistake(id: string, patch: Partial<Mistake>) {
  if (!mistakes[id]) return;
  mistakes[id] = { ...mistakes[id], ...patch };
  persist();
}
export function clearMistakes() {
  mistakes = {};
  persist();
}

export const THEME_LABELS: Record<string, string> = {
  mate: 'Checkmate patterns',
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  fork: 'Forks',
  hangingPiece: 'Hanging pieces',
  pin: 'Pins',
  skewer: 'Skewers',
  discoveredAttack: 'Discovered attacks',
  defensiveMove: 'Defence',
  advantage: 'Converting an advantage',
  crushing: 'Crushing blows',
  opening: 'Opening',
  middlegame: 'Middlegame',
  endgame: 'Endgames',
  short: 'Short tactics',
};

/** Themes ranked by how much win% you've lost to them (phase themes excluded). */
export function weakThemes(): { theme: string; count: number; loss: number }[] {
  const agg = new Map<string, { count: number; loss: number }>();
  for (const m of allMistakes()) {
    if (m.kind === 'inaccuracy') continue;
    for (const t of m.themes) {
      const a = agg.get(t) ?? { count: 0, loss: 0 };
      a.count++;
      a.loss += m.lossPct;
      agg.set(t, a);
    }
  }
  return [...agg.entries()].map(([theme, a]) => ({ theme, ...a })).sort((a, b) => b.loss - a.loss);
}

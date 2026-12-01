// Spaced repetition for repertoire lines, stored in this browser (localStorage).
const KEY = 'cc.openings';
const DAY = 86_400_000;

export interface LineProgress {
  due: number; // timestamp when the line should be drilled again
  interval: number; // days
  reps: number; // successful drills in a row
  attempts: number;
  perfect: number; // drills without a mistake
  lastAt: number;
}

let data: Record<string, LineProgress> = {};
try {
  data = JSON.parse(localStorage.getItem(KEY) || '{}');
} catch {
  data = {};
}
const persist = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // storage full or blocked: progress is kept for this visit only
  }
};

export const progressOf = (lineId: string): LineProgress | undefined => data[lineId];

/** Record a drill. mistakes = wrong moves before finding the repertoire move. */
export function recordDrill(lineId: string, mistakes: number): LineProgress {
  const now = Date.now();
  const p = data[lineId] ?? { due: now, interval: 0, reps: 0, attempts: 0, perfect: 0, lastAt: 0 };
  p.attempts++;
  p.lastAt = now;
  if (mistakes === 0) {
    p.perfect++;
    p.reps++;
    p.interval = p.reps === 1 ? 1 : p.reps === 2 ? 3 : Math.round(p.interval * 2.5);
  } else {
    p.reps = 0;
    p.interval = 0; // drill again this session
  }
  p.due = now + p.interval * DAY;
  data[lineId] = p;
  persist();
  return p;
}

export type LineState = 'new' | 'due' | 'learning' | 'known';

export function lineState(lineId: string): LineState {
  const p = data[lineId];
  if (!p) return 'new';
  if (p.due <= Date.now()) return 'due';
  return p.reps >= 3 ? 'known' : 'learning';
}

export function resetProgress(lineIds: string[]) {
  for (const id of lineIds) delete data[id];
  persist();
}

export function dueLabel(lineId: string): string {
  const p = data[lineId];
  if (!p) return 'not drilled yet';
  const days = Math.ceil((p.due - Date.now()) / DAY);
  if (days <= 0) return 'due now';
  return days === 1 ? 'next drill tomorrow' : `next drill in ${days} days`;
}

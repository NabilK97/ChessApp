// Turns the hand-written repertoire into playable lines and a position index.
import { Chess } from 'chessops';
import { parseSan, makeSan } from 'chessops/san';
import { INITIAL_FEN, fenOf, posFromFen, stdUci } from '../chess';
import { REPERTOIRE, type OpeningDef, type LineDef, type Side } from './repertoire';

export interface Arrow { uci: string; brush: string }

export interface LineMove {
  ply: number; // 0 = White's first move
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  comment: string;
  arrows: Arrow[];
  mine: boolean; // played by the side that owns the repertoire
}

export interface Line extends LineDef {
  opening: Opening;
  moves: LineMove[];
}

export interface Opening extends Omit<OpeningDef, 'lines'> {
  lines: Line[];
}

/** FEN without the move counters, so transpositions share a key. */
export const posKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

const BRUSH: Record<string, string> = { G: 'green', R: 'red', B: 'blue', Y: 'yellow' };

interface Token { san: string; comment: string }

/** Minimal movetext parser: move numbers are dropped, {comments} attach to the previous move. */
export function tokenize(pgn: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < pgn.length) {
    const c = pgn[i];
    if (c === '{') {
      const end = pgn.indexOf('}', i);
      if (end < 0) throw new Error('Unclosed comment');
      const text = pgn.slice(i + 1, end).trim();
      if (!out.length) throw new Error('Comment before the first move');
      out[out.length - 1].comment = [out[out.length - 1].comment, text].filter(Boolean).join(' ');
      i = end + 1;
    } else if (/\s/.test(c)) i++;
    else {
      let j = i;
      while (j < pgn.length && !/[\s{]/.test(pgn[j])) j++;
      const word = pgn.slice(i, j).replace(/^\d+\.(\.\.)?/, '');
      if (word) out.push({ san: word, comment: '' });
      i = j;
    }
  }
  return out;
}

function splitComment(raw: string): { text: string; arrows: Arrow[] } {
  const arrows: Arrow[] = [];
  const text = raw
    .replace(/\[%cal ([^\]]+)\]/g, (_, list: string) => {
      for (const a of list.split(',').map(s => s.trim())) {
        if (/^[GRBY][a-h][1-8][a-h][1-8]$/.test(a)) arrows.push({ uci: a.slice(1), brush: BRUSH[a[0]] });
      }
      return '';
    })
    .replace(/\s+/g, ' ')
    .trim();
  return { text, arrows };
}

/** Plays a SAN sequence from the start. Throws on an illegal move. */
export function playSans(sans: string[], startFen = INITIAL_FEN): { san: string; uci: string; fenBefore: string; fenAfter: string }[] {
  const pos: Chess = posFromFen(startFen);
  return sans.map(raw => {
    const fenBefore = fenOf(pos);
    const m = parseSan(pos, raw);
    if (!m || !('from' in m)) throw new Error(`Illegal move ${raw} in position ${fenBefore}`);
    const san = makeSan(pos, m);
    const uci = stdUci(pos, m);
    pos.play(m);
    return { san, uci, fenBefore, fenAfter: fenOf(pos) };
  });
}

function buildLine(o: Opening, def: LineDef): Line {
  const tokens = tokenize(def.pgn);
  const played = playSans(tokens.map(t => t.san));
  const moves = played.map((p, ply) => {
    const { text, arrows } = splitComment(tokens[ply].comment);
    return { ...p, ply, comment: text, arrows, mine: (ply % 2 === 0) === (o.side === 'white') };
  });
  return { ...def, opening: o, moves };
}

function build(): Opening[] {
  const openings = REPERTOIRE.map(o => {
    const op: Opening = { ...o, lines: [] };
    op.lines = o.lines.map(l => buildLine(op, l));
    return op;
  });
  // Later lines inherit the comments of shared moves from earlier lines.
  const notes = new Map<string, { comment: string; arrows: Arrow[] }>();
  for (const o of openings)
    for (const l of o.lines)
      for (const m of l.moves) {
        const k = `${o.id}|${posKey(m.fenBefore)}|${m.uci}`;
        const prev = notes.get(k);
        if (m.comment && !prev) notes.set(k, { comment: m.comment, arrows: m.arrows });
        else if (!m.comment && prev) Object.assign(m, prev);
      }
  return openings;
}

export const OPENINGS: Opening[] = build();
export const openingById = (id: string) => OPENINGS.find(o => o.id === id);
export const lineById = (id: string) => OPENINGS.flatMap(o => o.lines).find(l => l.id === id);

export interface BookEntry {
  /** Our repertoire move in this position, when it is our turn. */
  mine?: LineMove;
  /** Opponent moves the repertoire prepares for, when it is their turn. */
  theirs: Map<string, LineMove>;
  lines: Set<string>;
}

/** Position index for one opening (transpositions merge). */
export function bookFor(o: Opening): Map<string, BookEntry> {
  const book = new Map<string, BookEntry>();
  for (const l of o.lines)
    for (const m of l.moves) {
      const k = posKey(m.fenBefore);
      const e: BookEntry = book.get(k) ?? { theirs: new Map(), lines: new Set() };
      e.lines.add(l.id);
      if (m.mine) e.mine ??= m;
      else if (!e.theirs.has(m.uci)) e.theirs.set(m.uci, m);
      book.set(k, e);
    }
  return book;
}

/** Repertoire problems: two different moves for our side in the same position. */
export function consistencyErrors(): string[] {
  const errs: string[] = [];
  for (const o of OPENINGS) {
    const seen = new Map<string, { uci: string; line: string }>();
    for (const l of o.lines)
      for (const m of l.moves) {
        if (!m.mine) continue;
        const k = posKey(m.fenBefore);
        const s = seen.get(k);
        if (s && s.uci !== m.uci) errs.push(`${o.id}: ${l.id} plays ${m.san} but ${s.line} plays ${s.uci} in ${k}`);
        else if (!s) seen.set(k, { uci: m.uci, line: l.id });
      }
  }
  return errs;
}

export const sideName = (s: Side) => (s === 'white' ? 'White' : 'Black');

/** "1.d4 d5 2.c4" style text for the first n plies of a line. */
export function movesText(moves: { san: string }[], n = moves.length): string {
  return moves
    .slice(0, n)
    .map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}.${m.san}` : m.san))
    .join(' ');
}

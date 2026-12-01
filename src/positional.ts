// Rule-based positional analysis: pawn structure, king safety, piece activity, loose pieces,
// space and outposts for both sides, plus plan suggestions derived from them.
// Everything here is computed from the board alone (no engine), so it is instant and deterministic.
// The coach combines it with Stockfish lines so explanations stay grounded in facts.
import { SquareSet, attacks, pawnAttacks, kingAttacks, makeSquare, squareFile, squareRank, opposite, type Position, type Color, type Role } from 'chessops';
import { VALUE, material, phaseOf, type Phase } from './chess';

export interface SideFeatures {
  color: Color;
  strengths: string[];
  weaknesses: string[];
  plans: string[];
}

export interface PositionFeatures {
  phase: Phase;
  materialText: string;
  materialDiff: number; // White minus Black, in pawns
  openFiles: string[];
  white: SideFeatures;
  black: SideFeatures;
}

const FILES = 'abcdefgh';
const NAME: Record<Role, string> = { pawn: 'pawn', knight: 'knight', bishop: 'bishop', rook: 'rook', queen: 'queen', king: 'king' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const sideName = (c: Color) => (c === 'white' ? 'White' : 'Black');
const fileSet = (f: number) => (f >= 0 && f < 8 ? SquareSet.fromFile(f) : SquareSet.empty());
const adjFiles = (f: number) => fileSet(f - 1).union(fileSet(f + 1));
/** Rank counted from `c`'s own side, 0..7. */
const relRank = (c: Color, sq: number) => (c === 'white' ? squareRank(sq) : 7 - squareRank(sq));
/** Squares strictly in front of rank r from c's point of view. */
function ranksAhead(c: Color, r: number): SquareSet {
  let s = SquareSet.empty();
  for (let i = 0; i < 8; i++) if (c === 'white' ? i > r : i < r) s = s.union(SquareSet.fromRank(i));
  return s;
}
function ranksBehindOrEqual(c: Color, r: number): SquareSet {
  return ranksAhead(c, r).complement();
}
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

function attackersOf(pos: Position, color: Color, sq: number): Role[] {
  const out: Role[] = [];
  for (const from of pos.board[color]) {
    const p = pos.board.get(from)!;
    if (attacks(p, from, pos.board.occupied).has(sq)) out.push(p.role);
  }
  return out;
}

function pawnAttackSet(pos: Position, color: Color): SquareSet {
  let s = SquareSet.empty();
  for (const sq of pos.board.pieces(color, 'pawn')) s = s.union(pawnAttacks(color, sq));
  return s;
}

// ---------- pawn structure ----------

interface PawnInfo {
  isolated: number[];
  doubled: number[]; // files
  passed: number[];
  backward: number[];
  islands: number;
  queenside: number;
  kingside: number;
}

function pawnInfo(pos: Position, c: Color): PawnInfo {
  const own = pos.board.pieces(c, 'pawn');
  const enemy = pos.board.pieces(opposite(c), 'pawn');
  const enemyPawnAtt = pawnAttackSet(pos, opposite(c));
  const info: PawnInfo = { isolated: [], doubled: [], passed: [], backward: [], islands: 0, queenside: 0, kingside: 0 };
  let inIsland = false;
  for (let f = 0; f < 8; f++) {
    const n = own.intersect(fileSet(f)).size();
    if (n > 1) info.doubled.push(f);
    if (n && !inIsland) info.islands++;
    inIsland = n > 0;
  }
  for (const sq of own) {
    const f = squareFile(sq);
    if (f <= 3) info.queenside++;
    else info.kingside++;
    const r = squareRank(sq);
    const isolated = own.intersect(adjFiles(f)).isEmpty();
    if (isolated) info.isolated.push(sq);
    const front = ranksAhead(c, r);
    const passed = enemy.intersect(front).intersect(fileSet(f).union(adjFiles(f))).isEmpty();
    if (passed) info.passed.push(sq);
    if (!isolated && !passed) {
      const supporters = own.intersect(adjFiles(f)).intersect(ranksBehindOrEqual(c, r));
      const stop = c === 'white' ? sq + 8 : sq - 8;
      if (supporters.isEmpty() && stop >= 0 && stop < 64 && enemyPawnAtt.has(stop)) info.backward.push(sq);
    }
  }
  return info;
}

// ---------- king safety ----------

interface KingInfo {
  where: 'kingside' | 'queenside' | 'centre';
  castled: boolean;
  canCastle: boolean;
  shieldMissing: number;
  openFilesNear: string[];
  attackers: number;
}

function kingInfo(pos: Position, c: Color): KingInfo | undefined {
  const k = pos.board.kingOf(c);
  if (k === undefined) return undefined;
  const f = squareFile(k);
  const rr = relRank(c, k);
  const where = f >= 5 ? 'kingside' : f <= 2 ? 'queenside' : 'centre';
  const own = pos.board.pieces(c, 'pawn');
  const enemyPawns = pos.board.pieces(opposite(c), 'pawn');
  let shieldMissing = 0;
  const openFilesNear: string[] = [];
  for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) {
    const shield = own.intersect(fileSet(ff)).intersect(ranksAhead(c, squareRank(k)));
    const near = [...shield].some(sq => Math.abs(relRank(c, sq) - rr) <= 2);
    if (!near) shieldMissing++;
    if (own.intersect(fileSet(ff)).isEmpty()) openFilesNear.push(`${FILES[ff]}-file${enemyPawns.intersect(fileSet(ff)).isEmpty() ? ' (open)' : ' (half-open)'}`);
  }
  const zone = kingAttacks(k).with(k);
  let attackers = 0;
  for (const sq of pos.board[opposite(c)]) {
    const p = pos.board.get(sq)!;
    if (p.role === 'pawn' || p.role === 'king') continue;
    if (attacks(p, sq, pos.board.occupied).intersects(zone)) attackers++;
  }
  return {
    where,
    castled: rr === 0 && where !== 'centre',
    canCastle: pos.castles.castlingRights.intersect(SquareSet.backrank(c)).nonEmpty(),
    shieldMissing,
    openFilesNear,
    attackers,
  };
}

// ---------- pieces ----------

function mobility(pos: Position, c: Color): number {
  const enemyPawnAtt = pawnAttackSet(pos, opposite(c));
  let n = 0;
  for (const sq of pos.board[c]) {
    const p = pos.board.get(sq)!;
    if (p.role === 'pawn' || p.role === 'king') continue;
    n += attacks(p, sq, pos.board.occupied).diff(pos.board[c]).diff(enemyPawnAtt).size();
  }
  return n;
}

/** Squares in the enemy half (ranks 4-6 relative) on files b-g, defended by an own pawn, never attackable by an enemy pawn. */
function outposts(pos: Position, c: Color): number[] {
  const own = pawnAttackSet(pos, c);
  const enemy = pos.board.pieces(opposite(c), 'pawn');
  const out: number[] = [];
  for (const sq of own) {
    const rr = relRank(c, sq);
    const f = squareFile(sq);
    if (rr < 3 || rr > 5 || f === 0 || f === 7) continue;
    const occ = pos.board.get(sq);
    if (occ && occ.color === c && occ.role === 'pawn') continue;
    if (enemy.intersect(adjFiles(f)).intersect(ranksAhead(c, squareRank(sq))).nonEmpty()) continue;
    out.push(sq);
  }
  // most central first
  return out.sort((a, b) => Math.abs(3.5 - squareFile(a)) - Math.abs(3.5 - squareFile(b)));
}

const START: Record<Color, Partial<Record<Role, number[]>>> = {
  white: { knight: [1, 6], bishop: [2, 5] },
  black: { knight: [57, 62], bishop: [58, 61] },
};

function centrePawns(pos: Position, c: Color): number {
  return pos.board.pieces(c, 'pawn').intersect(SquareSet.center()).size();
}

function advancedPawns(pos: Position, c: Color): number {
  let n = 0;
  for (const sq of pos.board.pieces(c, 'pawn')) if (relRank(c, sq) >= 4 && squareFile(sq) >= 2 && squareFile(sq) <= 5) n++;
  return n;
}

// ---------- main ----------

export function positionFeatures(pos: Position): PositionFeatures {
  const phase = phaseOf(pos);
  const mw = material(pos, 'white');
  const mb = material(pos, 'black');
  const diff = mw - mb;
  const openFiles: string[] = [];
  for (let f = 0; f < 8; f++) if (pos.board.pawn.intersect(fileSet(f)).isEmpty()) openFiles.push(FILES[f]);

  const sides = { white: side(pos, 'white', phase, diff, openFiles), black: side(pos, 'black', phase, -diff, openFiles) };
  crossPlans(pos, sides, phase);
  const materialText = diff === 0 ? 'Material is equal' : `${sideName(diff > 0 ? 'white' : 'black')} is up ${materialWords(Math.abs(diff))}`;
  return { phase, materialText, materialDiff: diff, openFiles, ...sides };
}

function materialWords(n: number) {
  return n === 1 ? 'a pawn' : n === 2 ? 'two pawns' : n === 3 ? 'the equivalent of a piece (3 pawns)' : `${n} pawns' worth of material`;
}

function side(pos: Position, c: Color, phase: Phase, matDiff: number, openFiles: string[]): SideFeatures {
  const s: SideFeatures = { color: c, strengths: [], weaknesses: [], plans: [] };
  const them = opposite(c);
  const occ = pos.board.occupied;

  // Material
  if (matDiff >= 1) s.strengths.push(`Up ${materialWords(matDiff)}.`);
  if (matDiff >= 2) s.plans.push('Trade pieces (not pawns) to head for a winning endgame, and avoid unnecessary risks.');
  if (matDiff <= -2) s.plans.push('Being down material, keep pieces on the board and look for activity, threats and complications rather than trades.');
  const bishops = pos.board.pieces(c, 'bishop').size();
  if (bishops >= 2 && pos.board.pieces(them, 'bishop').size() < 2) {
    s.strengths.push('Has the bishop pair.');
    s.plans.push('Open the position (pawn breaks, exchanges of pawns) so the two bishops become strong.');
  }

  // Pawn structure
  const pi = pawnInfo(pos, c);
  for (const sq of pi.passed) {
    const rr = relRank(c, sq);
    const sqn = makeSquare(sq);
    const protectedByPawn = pawnAttackSet(pos, c).has(sq);
    s.strengths.push(`${protectedByPawn ? 'Protected passed' : 'Passed'} pawn on ${sqn}${rr >= 5 ? ', already far advanced' : ''}.`);
    if (phase !== 'opening') s.plans.push(`Push the passed pawn on ${sqn}, supported by pieces (a rook behind it is ideal).`);
  }
  for (const sq of pi.isolated) s.weaknesses.push(`Isolated pawn on ${makeSquare(sq)} (no friendly pawn on a neighbouring file can protect it).`);
  for (const f of pi.doubled) s.weaknesses.push(`Doubled pawns on the ${FILES[f]}-file.`);
  for (const sq of pi.backward) s.weaknesses.push(`Backward pawn on ${makeSquare(sq)}: it can't advance safely and the square in front of it is a hole.`);
  if (pi.islands >= 3) s.weaknesses.push(`${pi.islands} pawn islands (more islands = more pawns that need protecting).`);

  // King safety
  const k = kingInfo(pos, c);
  if (k && phase !== 'endgame') {
    if (k.where === 'centre' && k.canCastle && pos.fullmoves >= 6) {
      s.weaknesses.push('King is still in the centre.');
      s.plans.push('Castle soon to get the king to safety and connect the rooks.');
    } else if (k.where === 'centre' && !k.canCastle && pos.board.pieces(them, 'queen').nonEmpty()) {
      s.weaknesses.push('King is stuck in the centre and can no longer castle.');
    } else if (k.castled && k.shieldMissing === 0 && k.attackers <= 1) {
      s.strengths.push(`King is safely castled ${k.where}.`);
    }
    if (k.shieldMissing >= 2 && k.where !== 'centre') s.weaknesses.push(`The pawn cover in front of the king is broken (${k.shieldMissing} of 3 shield pawns missing or advanced).`);
    if (k.openFilesNear.length && k.where !== 'centre') s.weaknesses.push(`Files near the king are open: ${list(k.openFilesNear)}.`);
    if (k.attackers >= 2) s.weaknesses.push(`${k.attackers} enemy pieces are already aiming at the squares around the king.`);
  } else if (k && phase === 'endgame') {
    const ksq = pos.board.kingOf(c)!;
    const centreDist = Math.max(Math.abs(3.5 - squareFile(ksq)), Math.abs(3.5 - squareRank(ksq)));
    if (centreDist >= 3) s.plans.push('Endgame: activate the king and bring it towards the centre.');
    else s.strengths.push('Active, centralised king for the endgame.');
  }

  // Development (opening / early middlegame)
  if (phase === 'opening' || pos.fullmoves <= 15) {
    const undeveloped: string[] = [];
    for (const role of ['knight', 'bishop'] as Role[])
      for (const sq of START[c][role]!) {
        const p = pos.board.get(sq);
        if (p && p.color === c && p.role === role) undeveloped.push(`${NAME[role]} on ${makeSquare(sq)}`);
      }
    if (undeveloped.length >= 2) {
      s.weaknesses.push(`Still undeveloped: ${list(undeveloped)}.`);
      s.plans.push('Finish development before starting operations: knights and bishops first, then castle and connect rooks.');
    } else if (undeveloped.length === 0 && pos.fullmoves <= 15) s.strengths.push('All minor pieces developed.');
  }

  // Rooks
  for (const sq of pos.board.pieces(c, 'rook')) {
    const f = squareFile(sq);
    const ownP = pos.board.pieces(c, 'pawn').intersect(fileSet(f));
    const theirP = pos.board.pieces(them, 'pawn').intersect(fileSet(f));
    if (ownP.isEmpty() && theirP.isEmpty()) s.strengths.push(`Rook on the open ${FILES[f]}-file.`);
    else if (ownP.isEmpty()) s.strengths.push(`Rook on the half-open ${FILES[f]}-file, pressuring the pawn there.`);
    if (relRank(c, sq) === 6) s.strengths.push(`Rook on the 7th rank (${makeSquare(sq)}).`);
  }
  const rookFiles = new Set([...pos.board.pieces(c, 'rook')].map(squareFile));
  const freeOpen = openFiles.filter(f => !rookFiles.has(FILES.indexOf(f)));
  const rookAlreadyActive = [...rookFiles].some(f => pos.board.pieces(c, 'pawn').intersect(fileSet(f)).isEmpty());
  if (pos.board.pieces(c, 'rook').nonEmpty() && !rookAlreadyActive && freeOpen.length && phase !== 'opening')
    s.plans.push(`Put a rook on the open ${freeOpen.slice(0, 2).map(f => `${f}-file`).join(' or ')}.`);

  // Knights: outposts and rim
  const posts = outposts(pos, c);
  for (const sq of pos.board.pieces(c, 'knight')) {
    if (posts.includes(sq)) s.strengths.push(`Knight on a strong outpost on ${makeSquare(sq)} (protected by a pawn, can't be chased by pawns).`);
    const f = squareFile(sq);
    if ((f === 0 || f === 7) && phase !== 'endgame') s.weaknesses.push(`Knight on the rim on ${makeSquare(sq)} has few squares.`);
  }
  const freePosts = posts.filter(sq => !pos.board.get(sq));
  if (freePosts.length && pos.board.pieces(c, 'knight').nonEmpty())
    s.plans.push(`Bring a knight to the outpost on ${freePosts.slice(0, 2).map(makeSquare).join(' or ')}.`);

  // Bad bishop
  for (const sq of pos.board.pieces(c, 'bishop')) {
    const colour = SquareSet.lightSquares().has(sq) ? SquareSet.lightSquares() : SquareSet.darkSquares();
    const ownPawns = pos.board.pieces(c, 'pawn');
    const same = ownPawns.intersect(colour).size();
    const blockedCentre = ownPawns.intersect(colour).intersect(SquareSet.center().union(SquareSet.fromRank(c === 'white' ? 2 : 5))).size();
    if (same >= 4 && same > ownPawns.size() * 0.6 && blockedCentre >= 1) {
      s.weaknesses.push(`Bad ${SquareSet.lightSquares().has(sq) ? 'light' : 'dark'}-squared bishop on ${makeSquare(sq)}: ${same} of its own pawns sit on its colour.`);
      s.plans.push(`Improve or trade the bishop on ${makeSquare(sq)}, or move pawns off its colour.`);
    }
  }

  // Loose / attacked pieces
  for (const sq of pos.board[c]) {
    const p = pos.board.get(sq)!;
    if (p.role === 'king') continue;
    const att = attackersOf(pos, them, sq);
    if (!att.length) continue;
    const def = attackersOf(pos, c, sq);
    const cheapest = Math.min(...att.map(r => VALUE[r]));
    if (!def.length && p.role !== 'pawn') s.weaknesses.push(`${cap(NAME[p.role])} on ${makeSquare(sq)} is attacked and undefended.`);
    else if (!def.length) s.weaknesses.push(`Pawn on ${makeSquare(sq)} is attacked and undefended.`);
    else if (cheapest < VALUE[p.role]) s.weaknesses.push(`${cap(NAME[p.role])} on ${makeSquare(sq)} is attacked by a cheaper piece.`);
  }
  void occ;

  // Pawn majority (endgames and late middlegames)
  const tq = pos.board.pieces(them, 'pawn').intersect(fileSet(0).union(fileSet(1)).union(fileSet(2)).union(fileSet(3))).size();
  const tk = pos.board.pieces(them, 'pawn').size() - tq;
  if (phase !== 'opening') {
    if (pi.queenside > tq && pi.queenside >= 2) {
      s.strengths.push(`Queenside pawn majority (${pi.queenside} v ${tq}).`);
      if (phase === 'endgame') s.plans.push('Advance the queenside majority to create a passed pawn.');
    }
    if (pi.kingside > tk && pi.kingside >= 2) {
      s.strengths.push(`Kingside pawn majority (${pi.kingside} v ${tk}).`);
      if (phase === 'endgame') s.plans.push('Advance the kingside majority to create a passed pawn.');
    }
  }

  // Centre and space
  const cp = centrePawns(pos, c);
  if (cp >= 2 && cp > centrePawns(pos, them)) s.strengths.push('Strong pawn centre.');
  const space = advancedPawns(pos, c) - advancedPawns(pos, them);
  if (space >= 2) s.strengths.push('More space (central pawns advanced into the opponent\'s half).');

  // Mobility
  const m = mobility(pos, c);
  const mt = mobility(pos, them);
  if (m >= mt * 1.4 && m - mt >= 8) s.strengths.push('Pieces are clearly more active than the opponent\'s.');
  if (mt >= m * 1.4 && mt - m >= 8) {
    s.weaknesses.push('Pieces are passive compared with the opponent\'s.');
    s.plans.push('Find better squares for the least active piece (ask: which piece is doing nothing?).');
  }
  return s;
}

/** Plans that target the opponent's weaknesses. */
function crossPlans(pos: Position, sides: Record<Color, SideFeatures>, phase: Phase) {
  for (const c of ['white', 'black'] as Color[]) {
    const them = opposite(c);
    const pi = pawnInfo(pos, them);
    for (const sq of pi.isolated.filter(sq => !(pi.passed.includes(sq) && relRank(them, sq) >= 4)).slice(0, 1)) {
      const blockSq = them === 'white' ? sq + 8 : sq - 8;
      const knight = pos.board.pieces(c, 'knight').nonEmpty() ? ' (a knight is ideal)' : '';
      sides[c].plans.push(`Target the isolated pawn on ${makeSquare(sq)}: blockade it on ${makeSquare(blockSq)}${knight} and pile up on it.`);
    }
    for (const sq of pi.backward.slice(0, 1)) sides[c].plans.push(`Pressure the backward pawn on ${makeSquare(sq)} and use the hole in front of it.`);
    for (const sq of pi.passed) if (relRank(them, sq) >= 4) sides[c].plans.push(`Blockade and stop the passed pawn on ${makeSquare(sq)}.`);
    const k = kingInfo(pos, them);
    if (k && phase !== 'endgame' && pos.board.pieces(c, 'queen').nonEmpty()) {
      if (k.where === 'centre' && !k.castled && pos.fullmoves >= 8) sides[c].plans.push('The enemy king is still in the centre: open lines (central pawn breaks, rooks to open files) before it escapes.');
      else if (k.shieldMissing >= 2 || k.openFilesNear.length >= 2) sides[c].plans.push(`Attack the weakened enemy king on the ${k.where}: bring more pieces towards it.`);
    }
  }
}

/** Plain ASCII diagram for the LLM prompt (White at the bottom). */
export function asciiBoard(pos: Position): string {
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = `${r + 1} `;
    for (let f = 0; f < 8; f++) {
      const p = pos.board.get(r * 8 + f);
      const ch = p ? (p.role === 'knight' ? 'n' : p.role[0]) : '.';
      row += ' ' + (p?.color === 'white' ? ch.toUpperCase() : ch);
    }
    rows.push(row);
  }
  rows.push('   a b c d e f g h');
  return rows.join('\n');
}

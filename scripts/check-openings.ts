// Checks every repertoire line: all moves legal, and one repertoire move per position for our side.
// Run with: npm run check:openings
import { OPENINGS, consistencyErrors, movesText } from '../src/openings/model';

let n = 0;
for (const o of OPENINGS)
  for (const l of o.lines) {
    n++;
    const missing = l.moves.filter(m => m.mine && !m.comment).map(m => m.san);
    console.log(`${o.name} / ${l.name}: ${movesText(l.moves)}${missing.length ? `   (no comment on: ${missing.join(', ')})` : ''}`);
  }
const errs = consistencyErrors();
errs.forEach(e => console.error('ERROR', e));
console.log(`${n} lines OK${errs.length ? `, ${errs.length} consistency errors` : ''}`);
if (errs.length) process.exit(1);

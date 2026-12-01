// "Explain this position" panel: instant engine + positional breakdown for both sides,
// plus an optional Claude conversation grounded in that breakdown.
import { h, clear } from './dom';
import { analysePosition, type PositionReport } from './explain';
import { fmtEval } from './engine';
import { coachAvailable, startPositionChat, type CoachChat } from './coach';
import type { Color } from './chess';

export interface CoachPanelOpts {
  getFen: () => string;
  /** The student's colour, if known (Play / Review). Otherwise both sides are shown neutrally. */
  student?: () => Color | undefined;
  /** Draw arrows on the board. */
  showArrows?: (arrows: { uci: string; brush: string }[]) => void;
}

export interface CoachPanel {
  el: HTMLElement;
  /** Clear the panel (call when the board position changes). */
  reset(): void;
}

export function coachPanel(opts: CoachPanelOpts): CoachPanel {
  const out = h('div', { class: 'coachout' });
  const btn = h('button', { class: 'primary', onclick: () => run() }, '🧭 Explain this position');
  const el = h('div', { class: 'coachpanel' }, btn, out);
  let shownFen = '';
  let run_id = 0;

  async function run() {
    const fen = opts.getFen();
    const my = ++run_id;
    shownFen = fen;
    btn.disabled = true;
    clear(out).append(h('p', { class: 'muted' }, 'Analysing the position with Stockfish…'));
    try {
      const r = await analysePosition(fen);
      if (my !== run_id) return;
      render(r);
    } catch (e) {
      if (my === run_id) clear(out).append(h('p', {}, `Couldn't analyse: ${(e as Error).message}`));
    } finally {
      if (my === run_id) btn.disabled = false;
    }
  }

  function render(r: PositionReport) {
    const student = opts.student?.();
    const name = (c: Color) => (c === 'white' ? 'White' : 'Black') + (student ? (c === student ? ' (you)' : ' (opponent)') : '');
    const order: Color[] = student ? [student, student === 'white' ? 'black' : 'white'] : ['white', 'black'];

    const arrows: { uci: string; brush: string }[] = [];
    if (r.candidates[0]) arrows.push({ uci: r.candidates[0].uci, brush: 'green' });
    if (r.threat?.serious) arrows.push({ uci: r.threat.uci, brush: 'red' });
    opts.showArrows?.(arrows);

    const sideCard = (c: Color) => {
      const s = r.features[c];
      const items = (cls: string, xs: string[], empty: string) => (xs.length ? h('ul', { class: cls }, ...xs.map(x => h('li', {}, x))) : h('p', { class: 'small muted' }, empty));
      return h('div', { class: `sidecard ${c}` },
        h('h4', {}, name(c), r.turn === c ? h('small', { class: 'muted' }, ' · to move') : ''),
        h('div', { class: 'lbl' }, 'Strengths'), items('good', s.strengths, 'Nothing special detected.'),
        h('div', { class: 'lbl' }, 'Weaknesses'), items('bad', s.weaknesses, 'No clear weaknesses detected.'),
        h('div', { class: 'lbl' }, 'Plans and ideas'), items('plan', s.plans, 'Improve the worst-placed piece.'),
      );
    };

    clear(out).append(
      h('p', { class: 'verdict' }, h('b', {}, `${r.verdict} `), h('span', { class: 'muted' }, `(${fmtEval(r.evalWhite)}) · ${r.features.phase} · ${r.features.materialText.toLowerCase()}`)),
      r.candidates.length
        ? h('div', { class: 'small' },
            h('b', {}, 'Best moves for ' + (r.turn === 'white' ? 'White' : 'Black') + ' '), h('span', { class: 'green' }, '(green arrow)'),
            h('ol', { class: 'cands' }, ...r.candidates.map(c => h('li', {}, h('b', {}, c.san), ` ${fmtEval(c.evalWhite)} `, h('span', { class: 'muted' }, c.line)))),
          )
        : '',
      r.threat
        ? h('p', { class: 'small' },
            h('b', {}, r.threat.serious ? '⚠ Threat: ' : 'Idea for the other side: '),
            `if it were ${r.threat.by === 'white' ? 'White' : 'Black'}'s move, they would play ${r.threat.san}`,
            r.threat.serious ? h('span', { class: 'red' }, ' (red arrow)') : '',
            h('span', { class: 'muted' }, ` · ${r.threat.line}`),
            r.threat.serious ? '' : h('span', { class: 'muted' }, ' · not dangerous right now'),
          )
        : '',
      h('div', { class: 'sidecards' }, ...order.map(sideCard)),
      chatBox(r, student),
    );
  }

  function chatBox(r: PositionReport, student: Color | undefined): HTMLElement {
    const box = h('div', { class: 'chat' });
    if (!coachAvailable()) {
      box.append(h('p', { class: 'small muted' }, 'Want a coach to talk you through this in plain words and answer your questions ("what if I play h4?")? Add your Anthropic API key in ',
        h('a', { href: '#settings', onclick: (e: Event) => { e.preventDefault(); window.dispatchEvent(new CustomEvent('nav', { detail: 'settings' })); } }, 'Settings'), '.'));
      return box;
    }
    let chat: CoachChat | undefined;
    const log = h('div', { class: 'chatlog' });
    const input = h('input', { placeholder: 'Ask a follow-up, e.g. "Why not Nxe5?" or "What should I do with my bishop?"' });
    const send = h('button', {}, 'Ask');
    const start = h('button', { class: 'primary' }, '🎓 Talk me through it (Claude coach)');
    const followRow = h('div', { class: 'row', hidden: true }, input, send);

    const ask = async (text?: string) => {
      if (busy) return;
      busy = true;
      start.disabled = send.disabled = true;
      if (text) log.append(h('div', { class: 'q' }, text));
      const answer = h('div', { class: 'coachmd a' }, h('span', { class: 'muted' }, 'Thinking…'));
      log.append(answer);
      let md = '';
      try {
        chat ??= startPositionChat(r, student);
        await chat.ask(text, d => {
          md += d;
          renderMd(answer, md);
        }, s => {
          if (!md.trim()) clear(answer).append(h('span', { class: 'muted' }, s));
        });
        start.hidden = true;
        followRow.hidden = false;
        input.focus();
      } catch (e) {
        clear(answer).append(h('span', { class: 'red' }, (e as Error).message));
      } finally {
        busy = false;
        start.disabled = send.disabled = false;
      }
    };
    let busy = false;
    start.addEventListener('click', () => ask());
    const sendQ = () => {
      const q = input.value.trim();
      if (!q) return;
      input.value = '';
      ask(q);
    };
    send.addEventListener('click', sendQ);
    input.addEventListener('keydown', e => e.key === 'Enter' && sendQ());
    box.append(start, log, followRow);
    return box;
  }

  return {
    el,
    reset() {
      run_id++;
      btn.disabled = false;
      if (shownFen && shownFen !== opts.getFen()) {
        clear(out);
        shownFen = '';
      }
    },
  };
}

/** Minimal, safe markdown: **bold**, "- " bullets, paragraphs. Builds DOM nodes (no innerHTML). */
function renderMd(el: HTMLElement, md: string) {
  clear(el);
  let ul: HTMLUListElement | undefined;
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+/.exec(line);
    if (bullet) {
      ul ??= el.appendChild(h('ul', {}));
      ul.append(inline(h('li', {}), line.slice(bullet[0].length)));
      continue;
    }
    ul = undefined;
    if (!line.trim()) continue;
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    el.append(heading ? h('p', {}, h('b', {}, heading[1].replace(/\*\*/g, ''))) : inline(h('p', {}), line));
  }
}

function inline<T extends HTMLElement>(el: T, text: string): T {
  text.split('**').forEach((part, i) => el.append(i % 2 ? h('b', {}, part) : part));
  return el;
}

// Optional Claude opening coach. Works only when the user has added their own Anthropic API key in
// Settings (stored in this browser). Everything else on the Openings page works without it.
import Anthropic from '@anthropic-ai/sdk';
import { settings } from '../store';
import { posFromFen } from '../chess';
import type { Opening } from './model';

const SYSTEM = `You are a warm, practical chess opening coach for a club player (around the rating given). The student is studying a fixed repertoire and wants to understand the plans and ideas behind the moves, not memorise lists.

You receive the opening's overview written by the student's coach (main idea, pawn structure, plans for both sides, pitfalls), the moves played so far, the current position as a FEN and a board diagram, whether the position is still inside the student's prepared lines, and the built-in note for the last move.

How to answer:
- Explain ideas: which squares, pawn breaks and piece placements matter, what each side wants, and how the opening's typical plans apply in this exact position. Name squares and pieces.
- Stay consistent with the student's repertoire and the overview. If the student asks about a move outside the repertoire, explain how it changes the plans.
- Be honest about concrete variations: only give a concrete line when you are confident it is legal and sound from the FEN. Prefer plans and rules of thumb over long variations. If unsure, say so.
- Keep it short: about 120-180 words unless the student asks for more. Plain prose with at most a few "- " bullets. No headings.`;

function board(fen: string): string {
  const pos = posFromFen(fen);
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = `${r + 1} `;
    for (let f = 0; f < 8; f++) {
      const p = pos.board.get(r * 8 + f);
      const ch = p ? { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' }[p.role] : '.';
      row += ' ' + (p?.color === 'white' ? ch.toUpperCase() : ch);
    }
    rows.push(row);
  }
  rows.push('   a b c d e f g h');
  return rows.join('\n');
}

export interface CoachContext {
  opening: Opening;
  lineName?: string;
  movesSoFar: string; // "1.d4 d5 2.Bf4"
  fen: string;
  inBook: boolean;
  note?: string; // built-in comment for the last move
  repertoireMove?: string; // our prepared move here, if any
}

function contextText(c: CoachContext): string {
  const o = c.opening;
  return `Student rating: about ${settings.rating} (Lichess). The student plays ${o.side === 'white' ? 'White' : 'Black'}.
Opening: ${o.name}${c.lineName ? ` (line: ${c.lineName})` : ''}
Main idea: ${o.idea}
Pawn structure: ${o.structure}
Student's plans:
${o.plans.map(p => `- ${p}`).join('\n')}
Opponent's plans:
${o.theirPlans.map(p => `- ${p}`).join('\n')}
Pitfalls:
${o.pitfalls.map(p => `- ${p}`).join('\n')}

Moves so far: ${c.movesSoFar || '(start position)'}
FEN: ${c.fen}
Board (uppercase = White):
${board(c.fen)}
Side to move: ${posFromFen(c.fen).turn === 'white' ? 'White' : 'Black'}.
${c.inBook ? 'This position is inside the student\'s prepared lines.' : 'This position is OUTSIDE the student\'s prepared lines (the opponent or the student deviated).'}
${c.repertoireMove ? `The repertoire move here is ${c.repertoireMove}.` : ''}
${c.note ? `Coach's note on the last move: ${c.note}` : ''}`;
}

export const coachReady = () => !!settings.anthropicKey;

/** A conversation about one position. */
export function openingChat(ctx: CoachContext) {
  const client = new Anthropic({ apiKey: settings.anthropicKey, dangerouslyAllowBrowser: true });
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [];
  return {
    async ask(question: string, onText: (delta: string) => void): Promise<void> {
      const content = messages.length ? question : `${contextText(ctx)}\n\nStudent's question: ${question}`;
      messages.push({ role: 'user', content });
      const stream = client.beta.messages.stream({
        model: 'claude-opus-5-5',
        max_tokens: 16000,
        output_config: { effort: 'low' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: SYSTEM,
        messages,
      } as Parameters<typeof client.beta.messages.stream>[0]);
      stream.on('text', d => onText(d));
      const msg = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') {
        messages.pop();
        throw new Error('The coach declined to answer this one.');
      }
      messages.push({ role: 'assistant', content: msg.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
    },
  };
}

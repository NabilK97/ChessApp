// Optional Claude coach: turns engine output into a plain-language lesson.
// The API key is entered by the user in Settings and stays in their browser (localStorage).
import Anthropic from '@anthropic-ai/sdk';
import { settings, type Mistake } from './store';
import { fmtEval } from './engine';
import type { PositionReport } from './explain';
import { checkMoves } from './explain';
import { asciiBoard } from './positional';
import { posFromFen } from './chess';

const SYSTEM = `You are a friendly, concrete chess coach for a club player. You receive a position (FEN), the move the student played, the engine's best move and lines, and the evaluations.
Explain in 3 to 5 short sentences, in plain language:
1. what the student's move overlooked (the concrete threat or tactic, naming squares and pieces),
2. why the best move is better, and
3. one practical rule of thumb they can use in future games.
Only state facts supported by the lines given; do not invent variations. No headings, no bullet lists.`;

export const coachAvailable = () => !!settings.anthropicKey;

export async function explainMistake(m: Mistake): Promise<string> {
  if (!settings.anthropicKey) throw new Error('Add your Anthropic API key in Settings to enable the coach.');
  const client = new Anthropic({ apiKey: settings.anthropicKey, dangerouslyAllowBrowser: true });
  const side = m.color === 'white' ? 'White' : 'Black';
  const prompt = `Student rating: about ${settings.rating} (Lichess). Student plays ${side}.
Position before the move (FEN): ${m.fen}
Student played: ${m.playedSan}  (evaluation went from ${fmtEval(m.evalBefore)} to ${fmtEval(m.evalAfter)}, White's point of view; the student lost about ${m.lossPct}% winning chances; classified as a ${m.kind})
Engine best move: ${m.bestSan}. Best line: ${m.bestLine}
Opponent's best reply line after the student's move: ${m.replyLine || '(none)'}
Detected themes: ${m.themes.join(', ')}
Automatic notes: ${m.hint}`;

  const response = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 4000,
    output_config: { effort: 'low' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt }],
  } as Anthropic.Beta.Messages.MessageCreateParamsNonStreaming);

  if (response.stop_reason === 'refusal') throw new Error('The coach declined to answer this one.');
  return response.content
    .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text')
    .map(b => b.text)
    .join('\n')
    .trim();
}

// ---------- Position coach (chat) ----------

const POSITION_SYSTEM = `You are a warm, concrete chess coach teaching a club player. For each position you receive an automatic analysis computed by software:
- Stockfish's evaluation and its top candidate lines (reliable),
- the opponent's main threat (what they would play if it were their move),
- positional features found by code for both sides: material, pawn structure, king safety, piece activity, outposts, open files and suggested plans.

Explain the position so the student understands the ideas, not just the moves:
**Big picture**: who is better and the one or two reasons why.
**Your plan**: the student's plans and ideas, with the concrete first moves from the engine lines where they fit.
**Their plan**: what the opponent wants and what to watch out for (mention the threat if it is serious).
**Weaknesses**: weaknesses in the student's position and in the opponent's, and how to use or fix them.

Rules:
- Ground every concrete claim in the data. Engine lines and features are facts; do not invent variations or tactics that are not in the lines.
- If the student asks about a move or idea not covered by the data, call the check_moves tool to get the engine's verdict before answering.
- General principles are welcome, but tie them to this position (name squares, pieces and files).
- Write for a player around the given rating. Be brief: about 200 words for the first explanation, shorter for follow-up answers. Use the bold section headings above and "- " bullets; no other markdown.`;

const CHECK_MOVES_TOOL = {
  name: 'check_moves',
  description:
    'Ask Stockfish about one or more candidate moves in the current position. Each move is evaluated as an alternative from the current position (not as a sequence). Returns the evaluation after each move and the best continuation. Use it before commenting on any move the analysis does not already cover.',
  input_schema: {
    type: 'object' as const,
    properties: {
      moves: { type: 'array', items: { type: 'string' }, description: 'Moves in SAN for the side to move, e.g. ["Nf5", "h4"]. At most 5.' },
    },
    required: ['moves'],
    additionalProperties: false,
  },
  eager_input_streaming: true,
};

function reportText(r: PositionReport, student: 'white' | 'black' | undefined): string {
  const pos = posFromFen(r.fen);
  const side = (c: 'white' | 'black') => (c === 'white' ? 'White' : 'Black');
  const who = (c: 'white' | 'black') => (student ? (c === student ? `${side(c)} (the student)` : `${side(c)} (the opponent)`) : side(c));
  const f = r.features;
  const feat = (c: 'white' | 'black') => {
    const s = f[c];
    return `${who(c)}
  Strengths: ${s.strengths.join(' ') || 'none detected'}
  Weaknesses: ${s.weaknesses.join(' ') || 'none detected'}
  Candidate plans: ${s.plans.join(' ') || 'none detected'}`;
  };
  return `Student rating: about ${settings.rating} (Lichess). ${student ? `The student plays ${side(student)}.` : 'The student is studying this position; explain it for the side to move.'}
FEN: ${r.fen}
Board (uppercase = White):
${asciiBoard(pos)}
Side to move: ${side(r.turn)}. Phase: ${f.phase}. ${f.materialText}.
Stockfish: ${r.verdict} (${fmtEval(r.evalWhite)}, White's point of view).
Top engine moves:
${r.candidates.map((c, i) => `${i + 1}. ${c.san} (${fmtEval(c.evalWhite)}): ${c.line}`).join('\n') || '(game over)'}
${r.threat ? `If it were ${side(r.threat.by)}'s move, they would play ${r.threat.san} (${r.threat.line}). ${r.threat.serious ? 'This is a serious threat.' : 'This is not a serious threat right now.'}` : ''}
Open files: ${f.openFiles.join(', ') || 'none'}.
Positional features:
${feat('white')}
${feat('black')}`;
}

export interface CoachChat {
  /** Sends a user message (or the opening request when text is omitted) and streams the answer. */
  ask(text: string | undefined, onText: (delta: string) => void, onStatus?: (s: string) => void): Promise<void>;
}

export function startPositionChat(report: PositionReport, student: 'white' | 'black' | undefined): CoachChat {
  if (!settings.anthropicKey) throw new Error('Add your Anthropic API key in Settings to talk to the coach.');
  const client = new Anthropic({ apiKey: settings.anthropicKey, dangerouslyAllowBrowser: true });
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [];
  let first = true;

  return {
    async ask(text, onText, onStatus) {
      const content = first ? `${reportText(report, student)}\n\n${text ?? 'Please explain this position to me.'}` : text ?? '';
      first = false;
      messages.push({ role: 'user', content });
      for (let round = 0; round < 4; round++) {
        const stream = client.beta.messages.stream({
          model: 'claude-opus-5-5',
          max_tokens: 16000,
          output_config: { effort: 'medium' },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: POSITION_SYSTEM,
          tools: [CHECK_MOVES_TOOL],
          messages,
        } as Parameters<typeof client.beta.messages.stream>[0]);
        stream.on('text', d => onText(d));
        const msg = await stream.finalMessage();
        messages.push({ role: 'assistant', content: msg.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
        if (msg.stop_reason === 'refusal') throw new Error('The coach declined to answer this one.');
        if (msg.stop_reason !== 'tool_use') return;
        const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
        for (const b of msg.content) {
          if (b.type !== 'tool_use') continue;
          const input = b.input as { moves?: unknown };
          const moves = Array.isArray(input?.moves) ? input.moves.filter((m): m is string => typeof m === 'string') : [];
          if (b.name !== 'check_moves' || !moves.length) {
            results.push({ type: 'tool_result', tool_use_id: b.id, content: 'Invalid input: expected {"moves": ["<SAN>", ...]}.', is_error: true });
            continue;
          }
          onStatus?.(`Checking ${moves.join(', ')} with Stockfish…`);
          results.push({ type: 'tool_result', tool_use_id: b.id, content: await checkMoves(report.fen, moves) });
        }
        onText('\n\n');
        messages.push({ role: 'user', content: results });
      }
    },
  };
}

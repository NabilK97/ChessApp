// Optional Claude coach: turns engine output into a plain-language lesson.
// The API key is entered by the user in Settings and stays in their browser (localStorage).
import Anthropic from '@anthropic-ai/sdk';
import { settings, type Mistake } from './store';
import { fmtEval } from './engine';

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

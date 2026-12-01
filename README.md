# Chess Coach

A personal chess training website for a ~1600–1700 Lichess player: review your own games with Stockfish, get every mistake explained, play a human-like opponent at your level, and drill puzzles from your weak spots.

## Run it

Needs Node.js 20+.

```bash
npm install
npm run dev        # opens http://localhost:5173
npm run build      # static site in dist/ (host anywhere: GitHub Pages, Netlify, ...)
```

Then open **Settings**, enter your Lichess username and rating, and optionally:
- a **Lichess API token** (free, from lichess.org/account/oauth/token, tick `puzzle:read`). Lichess now requires a login for the opening explorer, which the bot uses for real human opening moves.
- an **Anthropic API key** for the Claude coach explanations. Stored only in your browser's localStorage.

## Features

| Tab | What it does |
| --- | --- |
| Review my games | Imports your latest Lichess games (or a pasted PGN). Uses Lichess's own server analysis when the game has it (instant), otherwise Stockfish 19 in the browser. Classifies inaccuracies / mistakes / blunders with Lichess's win% thresholds (10/20/30), shows best move and refutation arrows, tags the tactical theme (fork, hanging piece, missed mate…), gives an automatic explanation, and an optional Claude explanation. |
| Play | A human-like opponent at a chosen rating, powered by **Maia-2** (a neural network trained on Lichess games to predict the move a human of a given rating plays) running in your browser. First moves: real choices of Lichess players at that rating (opening explorer, needs a token) or common opening theory, because Maia-2 wasn't trained on the first moves of games. Falls back to Stockfish with an error model while the model downloads. Hint, takeback, resign, and one click to review the finished game. |
| Openings | An opening coach for your repertoire (London System and Queen's Gambit with White, Modern Scandinavian and Classical Dutch with Black). Each opening has an overview (main idea, pawn structure, your plans, your opponent's plans, traps) and annotated lines that explain the idea behind every move with arrows. **Learn** steps through a line, **Drill** makes you play it from memory with spaced repetition, **Spar** plays a full game against the human-like bot and tells you when either side leaves your preparation. Shows what Lichess players at your rating play in each position (needs a token) and, with an Anthropic key, lets you ask Claude about any position. Works without any key. |
| Puzzles | (1) Your own mistakes as puzzles, repeated more often when you fail them. (2) Real Lichess puzzles filtered by the theme where you lose the most. |

## How it's built

- [chessground](https://github.com/lichess-org/chessground) board and [chessops](https://github.com/niklasf/chessops) rules/PGN (both from Lichess)
- [Maia-2](https://github.com/CSSLab/maia2) (CSSLab, University of Toronto) exported to ONNX and run with [onnxruntime-web](https://onnxruntime.ai/) in a Web Worker. `public/maia/maia2-rapid.onnx` is the rapid model with its weights stored as float16 (42 MB instead of 85 MB; move probabilities match the original to within 0.1%). The input encoding in `src/maia/index.ts` follows `maia2/utils.py` exactly.
- Opening book in `public/maia/opening-book.json`, built from the public-domain [Lichess opening list](https://github.com/lichess-org/chess-openings)
- [Stockfish.js 19](https://github.com/nmrugg/stockfish.js) lite single-threaded WASM in a Web Worker (no special server headers needed)
- Lichess API: games export, opening explorer, puzzles
- Claude (`claude-opus-5-5` via `@anthropic-ai/sdk`) for coach explanations
- Vite + TypeScript, no backend; everything is stored in localStorage

Source layout: `src/maia/` (Maia-2 encoding, worker and opening book), `src/engine.ts` (UCI wrapper), `src/chess.ts` (board + helpers), `src/analysis.ts` (game review, classification, theme tagging), `src/coach.ts` (Claude), `src/lichess.ts` (API), `src/views/*` (the tabs). The opening repertoire lives in `src/openings/repertoire.ts` as PGN with `{comments}` and `[%cal]` arrows; run `npm run check:openings` after editing it to check every line is legal.

## Roadmap

- Use Maia-2 in game review to flag "moves players at your level usually miss".
- Opening trainer: flag where your own Lichess games leave your repertoire.
- Accounts and sync across devices.

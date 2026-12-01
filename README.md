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
| Play | A human-like bot at a chosen rating. Opening: samples the moves actually played by Lichess players in your rating band (opening explorer). Middlegame/endgame: Stockfish MultiPV 5, picking among candidates with a rating-dependent error model, so it makes believable mistakes. Hint, takeback, resign, and one click to review the finished game. |
| Explain this position (Review, Play, Analyse) | One click gives Stockfish's verdict and top 3 lines, the opponent's threat (what they'd play if it were their move), and for **both sides**: strengths, weaknesses (isolated/doubled/backward pawns, king safety, loose pieces, bad bishops, passivity…) and plans (outposts, open files, passed pawns, pawn majorities, targets in the enemy camp). Free and instant, no key needed. With an Anthropic key, **Talk me through it** has Claude explain the ideas in plain words, grounded in that analysis, and answer follow-ups like "what about h4?" by asking Stockfish itself. |
| Analyse | Free analysis board: play moves for both sides or paste a FEN, then ask the coach. |
| Puzzles | (1) Your own mistakes as puzzles, repeated more often when you fail them. (2) Real Lichess puzzles filtered by the theme where you lose the most. |

## How it's built

- [chessground](https://github.com/lichess-org/chessground) board and [chessops](https://github.com/niklasf/chessops) rules/PGN (both from Lichess)
- [Stockfish.js 19](https://github.com/nmrugg/stockfish.js) lite single-threaded WASM in a Web Worker (no special server headers needed)
- Lichess API: games export, opening explorer, puzzles
- Claude (`claude-opus-5-5` via `@anthropic-ai/sdk`) for coach explanations
- Vite + TypeScript, no backend; everything is stored in localStorage

Source layout: `src/engine.ts` (UCI wrapper), `src/chess.ts` (board + helpers), `src/analysis.ts` (game review, classification, theme tagging), `src/coach.ts` (Claude), `src/positional.ts` (pawn structure / king safety / activity features), `src/explain.ts` (engine + features report), `src/coachPanel.ts` (the Explain panel), `src/lichess.ts` (API), `src/views/*` (the three tabs).

## Roadmap

- **Real Maia-2 opponent**: Maia-2 is a PyTorch model (`pip install maia2`). Next step is a small Python service (FastAPI) that returns Maia's move probabilities for a FEN and rating, used by the Play tab and to flag "moves players at your level usually miss". Until then, the Maia bots can be played directly on Lichess (maia1/maia5/maia9) and the games reviewed here.
- Opening repertoire trainer from your own games + explorer stats.
- Accounts and sync across devices.

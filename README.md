# Tempo Chess

The [native Tempo Chess 2 Windows test build](native/README.md) uses Rust and GPUI. Its build, installer, learner profiles and verification workflow are separate from the Electron application below.

Chess lessons, tactical puzzles, opening practice, and games against Stockfish in a Windows desktop app. Guest practice works offline.

## Install

Download and run the [Windows installer](https://github.com/thanhtranquochcm/ChessLearn/releases/latest). Tempo opens in its own window; no browser or manual server setup is needed.

## Develop

Requires Node.js 22 or newer.

```sh
npm ci
npm run dev            # Start the web development server
npm run desktop        # Build and open the desktop app
npm run desktop:pack    # Build the Windows installer
npm test               # Run unit tests
```

## Accounts and license

Guest practice needs no setup. To enable accounts, apply `supabase/migrations/001_learning.sql` and configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` before building.

Tempo is GPL-3.0-or-later; see [LICENSE](LICENSE). The app includes Stockfish and its corresponding source archive. The puzzle collection is from the [Lichess open puzzle database](https://database.lichess.org/#puzzles), licensed CC0.

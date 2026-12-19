# Tempo

On Windows, download Tempo Chess from the [GitHub Releases page](https://github.com/thanhtranquochcm/ChessLearn/releases/latest) to use it as a desktop app. It opens in its own window and includes the app server and chess assets; you do not need to start a server or open localhost.

For source development, run `npm ci` and `npm run dev` with Node 22 or newer, then open http://localhost:3000. Guest practice is available without credentials. Click or drag pieces, or type coordinates such as e2e4 or a7a8n and press Enter. The board starts with the side to move facing you in puzzles.

## Windows desktop app

Download and run `Tempo Chess Setup 1.0.0.exe` from the [GitHub Releases page](https://github.com/thanhtranquochcm/ChessLearn/releases/latest) to add Tempo Chess to the desktop and Start menu. The installer includes Chromium, the local app server, lessons, puzzles, and Stockfish, so users do not need Node.js or a running website. Play offers Beginner, Intermediate, and Advanced opponents; the choice is saved on the device. Guest practice works offline. Account sign-in and saved learner records require an internet connection and a build configured with the Supabase public settings described below. Guest progress and unfinished games are temporary, just as on the website.

From source, use Node 22 or newer and run:

```powershell
npm.cmd ci
npm.cmd run desktop
```

To produce the Windows x64 installer, run `npm.cmd run desktop:pack`. The app runs a bundled Next.js standalone server on loopback and stops it when its window closes. A single instance is allowed. External web links open in the default browser.

The original knight icon is in `desktop/assets/tempo.svg`, with a 512 px PNG and a multi-size Windows ICO alongside it. Regenerate the PNG and ICO with `node scripts/desktop-icons.mjs`. The installer creates shortcuts using this icon. Builds are unsigned; Windows may show its publisher confirmation when the installer is run.

## Guided curriculum

The Learn path contains 26 interactive lessons in five stages. Each introduces a concept, asks for a board move and offers a hint and an explanation. Each stage ends with a review. The original lesson IDs and version remain compatible with existing progress. Guest progress resets on reload.

The course structure draws on Chess Steps, ChessKid and Chessable. Review is self-directed. The lesson catalog lives in lib/course.json and is versioned in lib/content.ts.

## Puzzle library

Open Puzzles and choose a level in the sidebar or under Puzzle list on small screens. The three original warm-ups are unrated. Each rated level contains 200 positions, 100 for each color, sorted by puzzle rating. Tempo groups the Lichess puzzle ratings into Beginner (under 900), Easy (900–1199), Intermediate (1200–1599), Advanced (1600–1999) and Expert (2000+). These bands describe the puzzles and do not estimate player Elo.

Choose a theme and open a puzzle to practice that theme. The arrows and Continue follow the chosen puzzles into the next level. The counter shows your place within the current level and theme. The shaded squares mark the last move. Show hint offers tactical guidance and an optional move reveal. Tempo plays the recorded replies and accepts any immediate checkmate. Other alternative lines are not engine-evaluated. Some solutions finish with an advantage while the game is still live.

The 1,000 rated positions are a local snapshot of the [Lichess open puzzle database](https://database.lichess.org/#puzzles) (CC0), with links to individual puzzles. The app does not fetch puzzles at runtime. The source archive was last modified December 1, 2026. Its first 16 MiB contained 334,981 complete records, with SHA-256 `195ff76614da5f4c5d05f9819ed31ebf1f34973c893306cfbb504058492a4017` for the sampled compressed bytes. New exports may have different ratings or selections.

To refresh the local selection, use Node with built-in Zstandard support (tested on Node 26.13.1) and run these commands from the project root in PowerShell.

```powershell
curl.exe --fail -L --range 0-16777215 --max-filesize 16777216 -o puzzle-source.csv.zst https://database.lichess.org/lichess_db_puzzle.csv.zst
npm.cmd run import:puzzles -- puzzle-source.csv.zst
npm.cmd run test
```

The importer takes distinct games and positions with ratings from 400 to 2600, rating deviation at most 85, popularity at least 90 and at least 500 plays. It requires a mate, crushing or advantage tag, then selects up to five learner moves per line. Each side in each band gets 35 checkmates, 16 forks, 10 skewers, 10 discovered attacks, 8 pins, 8 hanging pieces, 8 promotions and 5 deflections. Only one theme is assigned to each puzzle. The importer applies the opponent’s first move before saving the starting position, replays the solution with chess.js and checks the final result. It writes lib/lichess-puzzles.json only after filling every quota. Keep the generated file with the application.

## Accounts

Apply supabase/migrations/001_learning.sql to a fresh Supabase project. Enable email signup, set the site URL for confirmation links, and put NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local before starting or building. Never use a service key. Guest activity and unfinished games are temporary. Lesson progress resumes on opening the lesson. Puzzle attempts record failed moves and completed lines. Resignation counts as completion.

## Verification

Run npm test for chess rules, content and PostgreSQL policies with a simulated auth.uid(). Run npm run build followed by npm run e2e for Edge on Windows or Playwright Chromium elsewhere. To include the simulated signup test build with NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=test and run e2e with MOCK_AUTH=1. Rebuild with real settings afterward. Before release test confirmation, persistence and isolation with two real test accounts and physical phones.

## Distribution

Tempo is licensed under GPL-3.0-or-later without warranty. See LICENSE. The public directory serves unmodified Stockfish.js 17.1.0 lite single-thread JS and WASM from npm, AUTHORS.txt, GPL text and stockfish-source.tar.gz from nmrugg/stockfish.js at npm gitHead 602fd7e1a571a2be71f242942db90483731f2a1f. Keep this archive available alongside binaries. It exceeds 100 MB so use large-file storage with materialization before deployment where necessary. Before release verify the build inputs including neural network weights, third-party notices and corresponding source distribution for the entire shipped application.

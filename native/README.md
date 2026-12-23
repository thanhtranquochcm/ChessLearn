# Tempo Chess 2 — Windows test builds

This is the Rust/GPUI desktop app. It runs alongside the original Electron app. The `tempo-core` crate handles chess rules, the bilingual practice catalog and review scheduling. The GPUI package handles the board, audio, SQLite, optional Supabase and Stockfish. Play starts a persistent engine on the first move and releases its memory when you leave Play. Node and the TypeScript catalog are used at build time. A packaged install works offline without Node, Electron, a Rust toolchain or an account.

## Build from source

Use Windows x64, PowerShell 7, Git, Node.js 22 or later, Rust stable MSVC, Visual Studio C++ build tools and the Windows SDK (including `fxc.exe` and `rc.exe`). Install NSIS 3 to build an installer. From the repository or extracted Tempo source root:

```powershell
npm ci
./native/prepare.ps1 -WithSource
cd native
cargo test --workspace --release --locked
cargo build --release --locked
./smoke.ps1 -Extended -Capture "$env:TEMP/opencode/tempo-qa"
./package.ps1
./test-installer.ps1 -Desktop -Capture "$env:TEMP/opencode/tempo-installed"
```

The first build requires internet access. `prepare.ps1` retrieves the fonts, chess pieces and official Stockfish 17.1 x86-64 package. `-WithSource` also downloads both evaluation networks for the source bundle. The build embeds the generated catalog. Regenerate it by rebuilding when its TypeScript or JSON sources change. For an unpacked developer run, use `native/target/release/tempo.exe` with the prepared `native/vendor` folder. For portable testing, copy **all** of `native/dist/app`.

`package.ps1` runs formatting, Clippy, native tests and a locked release build. It includes the x64 Visual C++ runtime from Visual Studio's redistributable files, license texts, dependency notices and source archives. Use `-MakeNSIS C:\path\to\makensis.exe` if NSIS is outside the standard locations. `native/dist` contains a versioned per-user installer and matching SHA-256 file. `test-installer.ps1` checks the digest, installs twice into an isolated test folder, verifies installed bytes, checks source archives and removes the app while preserving an unrelated file. The test switch redirects the shortcut into the sandbox and skips Windows registration. `-Desktop` adds UI Automation on an interactive Windows desktop. The GitHub workflow uses the noninteractive checks and retains workflow artifacts for seven days. It has read-only repository permissions and no publishing step.

## Profiles and recovery

- Guest data lives in `%LOCALAPPDATA%\Tempo Chess 2\training.sqlite`. Set `TEMPO_PROFILE` to an empty test directory for a disposable profile. Do not run two copies on one profile. Smoke tests create and remove their own temporary profiles.
- In the updated Electron app press **Alt** and choose **Tempo → Export guest progress…** to save a fresh JSON file. In native Settings, use **Import guest data** while signed out. It imports the last lesson, language, sound, difficulty and opening reviews. The first import applies preferences, and newer review timestamps win. No browser session or account data is copied. Keep the original app and export until the review dates and progress have been checked. For an interactive migration test from a full repository checkout, run `npm run desktop:prepare` and then `node scripts/test-native-migration.mjs` at the repository root after compiling the native release build.
- **Back up guest data** writes a new guest-only SQLite file. Restoring it replaces guest progress and history. A `before-import-*.sqlite` safety copy is created first. Keep backups private. To recover, sign out and import the safety copy. A guest backup does not contain signed-in accounts. Before testing upgrades with real data, close Tempo and independently back up the entire profile directory.
- To enable accounts, provision a test Supabase project with `supabase/migrations/001_learning.sql` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` before compiling. Use only the publishable key with an HTTPS URL. Windows Credential Manager stores the refresh credential. When an access token expires, sync reconnects once and retries only for the same learner. Cloud sync covers lesson progress and pending puzzle/game uploads. Guest data and opening review schedules stay local.

## Test coverage

`cargo test --workspace --release --locked` checks catalog solutions and opening lines, legal moves and game endings, review timing, engine reuse and cancellation, transaction rollback and guest backup isolation. The default account test simulates a network failure and token expiry using a loopback REST service and an in-memory keyring. Board tests check coordinate contrast across all five palettes and highlighted squares, and calculate board sizes for 1366×768 through 3840×2160 at 100%, 125%, 150% and 200% Windows scaling.

Run `smoke.ps1 -Extended` with an interactive desktop. It uses Windows UI Automation on the test process, exercises chapter controls, flipped drag, click moves, puzzle replay, opening replies, bot play and engine restart, dark mode, English/Vietnamese, drawer focus, recent activity and persisted settings. It checks the initial window against the monitor work area, exercises 659×288, 480×280 and 480×488 logical client sizes and solves a puzzle by keyboard. It reports elapsed time to accessible controls, working set, idle CPU and 50 puzzle switches. The timings include UI Automation overhead. Windows may constrain the requested sizes; check the actual window dimensions in the log. Run `test-installer.ps1 -Desktop` to repeat against installed files.

The extended test also checks that Windows exposes the lesson instructions, hint and explanation, skips the decorative Home board and treats squares as text after a lesson ends. It verifies that letter pieces and disabled animations persist across a restart. Test screen reader speech and reading order separately with Narrator.

For a longer desktop test, run `./smoke.ps1 -FullCatalog -Binary ./dist/app/tempo.exe` from `native` after packaging. It uses `chess.js` to predict square labels, then plays every lesson, every opening variation in Learn mode, and the first solution for each puzzle through Windows UI Automation. It restarts Tempo and verifies the completion totals and Vietnamese lesson text. The run uses a separate temporary profile with sounds and animations disabled. Run it separately from `-Extended`.

To test an upgrade from Beta 1, keep both installer files and their `.sha256` files in `native/dist`. From `native`, run `./test-installer.ps1 -Desktop -Installer ./dist/Tempo-Chess-2.0.0-beta.2-win-x64.exe -PreviousInstaller ./dist/Tempo-Chess-2.0.0-beta.1-win-x64.exe`. The sandbox installs Beta 1, records a puzzle attempt and a theme preference, upgrades, rolls back, and reinstalls Beta 2. It checks the saved data across all four launches and removes the temporary profile after testing.

### Optional account integration test

Use a **disposable local Supabase project** with the migration above, email signups enabled, and email confirmation disabled. Set `TEMPO_TEST_LOCAL_SUPABASE_PORT` to the local API port and `TEMPO_TEST_LOCAL_PUBLISHABLE_KEY` to its publishable key. Run `cargo test --release --locked local_supabase_two_learners -- --ignored` from `native`. This test connects to `127.0.0.1`, creates two random learners, exercises sign-in, reconnect and sync, checks row isolation and uses a separate temporary Windows credential. Discard the test project afterwards. The test configuration is separate from the packaged app's compile-time account settings.

## Release testing and rollback

Compare `Get-FileHash -Algorithm SHA256` with the matching `.sha256` file. Close Tempo before upgrading. Normal installation uses `%LOCALAPPDATA%\Programs\Tempo Chess 2` and a Start menu shortcut. Remove via Installed apps. Uninstall keeps learner profiles. To roll back, reinstall the previous compatible native build and restore a pre-upgrade backup if needed, or open the original Electron app with its untouched data. Never open a newer database with an incompatible build.

Before public distribution: test in a clean Windows account, including Start menu/Installed apps, upgrades from an earlier build, rollback, keyboard-only practice, Narrator and physical displays at 100/125/150/200% DPI. Check sustained training, GPU frame times, engine recovery, and live account isolation. Review distribution licensing, code signing and release approval separately. Do not tag a native test build: the existing `v*.*.*` publishing workflow builds the Electron app.

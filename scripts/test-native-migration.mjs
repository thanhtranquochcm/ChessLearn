// Run after `npm run desktop:prepare` and a release build of the native app.
import { _electron, expect } from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { tsImport } from 'tsx/esm/api';

// Produce a due review with the same scheduler and node IDs as the Electron app.
const { SrsScheduler } = await tsImport('../src/features/opening-practice/engine/srsScheduler.ts', import.meta.url);
const { rootNodeId } = JSON.parse(readFileSync('src/features/opening-practice/data/lines/italian-classical.json', 'utf8'));
const scheduler = new SrsScheduler(undefined, () => Date.UTC(2024, 0, 1));
const reviews = { [rootNodeId]: scheduler.recordReview(rootNodeId, 5) };

const temp = join(tmpdir(), 'opencode');
mkdirSync(temp, { recursive: true });
const dir = mkdtempSync(join(temp, 'tempo-export-'));
const output = join(dir, 'guest.json');
try {
  const app = await _electron.launch({
    executablePath: resolve('node_modules/electron/dist/electron.exe'),
    args: [`--user-data-dir=${join(dir, 'profile')}`, resolve('desktop')],
    timeout: 30000,
  });
  try {
    const page = await app.firstWindow({ timeout: 30000 });
    await page.waitForLoadState('load');
    await page.evaluate(reviews => {
      localStorage.setItem('tempo-last-lesson-v1', 'rook');
      localStorage.setItem('tempo-locale-v1', 'vi');
      localStorage.setItem('tempo-move-sound', 'off');
      localStorage.setItem('tempo-play-difficulty', 'advanced');
      localStorage.setItem('tempo-opening-srs-v1', JSON.stringify(reviews));
      localStorage.setItem('unrelated', 'must stay in the original app');
    }, reviews);
    await app.evaluate(({ Menu, dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ filePath, canceled: false });
      const item = Menu.getApplicationMenu().items[0].submenu.items.find(i => i.label.startsWith('Export guest'));
      item.click();
    }, output);
    await expect.poll(() => existsSync(output)).toBe(true);
    expect(JSON.parse(readFileSync(output, 'utf8'))).toEqual({
      format: 'tempo-local', version: 1,
      'tempo-last-lesson-v1': 'rook', 'tempo-locale-v1': 'vi',
      'tempo-move-sound': 'off', 'tempo-play-difficulty': 'advanced', 'tempo-opening-srs-v1': reviews,
    });
  } finally {
    await app.close();
  }
  execFileSync('pwsh', ['-NoProfile', '-File', 'native/smoke.ps1', '-MigrationFixture', output], { stdio: 'inherit' });
} finally {
  rmSync(dir, { force: true, recursive: true, maxRetries: 5 });
}

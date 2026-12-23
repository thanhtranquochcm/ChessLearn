// Include crate license texts and the actual Shakmaty sources used in this build.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const { packages } = JSON.parse(execFileSync('cargo', [
  'metadata', '--format-version', '1', '--locked', '--filter-platform', 'x86_64-pc-windows-msvc',
], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
const output = ['Cargo packages for Windows (including build and test dependencies)'];
for (const pkg of packages.filter(p => p.source)) {
  const root = dirname(pkg.manifest_path);
  output.push(`\n${pkg.name} ${pkg.version} — ${pkg.license ?? pkg.license_file}`,
    `https://crates.io/crates/${pkg.name}/${pkg.version}`, pkg.authors.join(', '));
  const notices = readdirSync(root, { withFileTypes: true })
    .filter(f => f.isFile() && /^(license|licence|notice|copying|copyright|unlicense)([._-]|$)/i.test(f.name));
  for (const file of notices) output.push(readFileSync(join(root, file.name), 'utf8'));
  if (pkg.name === 'shakmaty') {
    execFileSync('tar.exe', ['-a', '-cf', 'dist/app/source/shakmaty.zip', '-C', root, '.']);
  }
}
writeFileSync('dist/app/licenses/Rust-dependencies.txt', output.join('\n'));

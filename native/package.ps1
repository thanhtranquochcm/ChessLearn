# Run in PowerShell 7 on Windows x64 after npm ci. This script only builds local artifacts.
#Requires -Version 7.0
param([string]$MakeNSIS)
$ErrorActionPreference = 'Stop'
$env:PATH = "$HOME\.cargo\bin;$env:PATH"
if (!$MakeNSIS) {
    $MakeNSIS = (Get-Command makensis.exe -ErrorAction Ignore).Source
    if (!$MakeNSIS) {
        $MakeNSIS = @("${env:ProgramFiles(x86)}\NSIS\makensis.exe", "$env:ProgramFiles\NSIS\makensis.exe",
            "$env:LOCALAPPDATA\electron-builder\Cache\nsis-*\*\makensis.exe") |
            ForEach-Object { Get-Item $_ -ErrorAction Ignore } | Select-Object -First 1 -ExpandProperty FullName
    }
}
if (!$MakeNSIS -or !(Test-Path -LiteralPath $MakeNSIS)) { throw 'Install NSIS 3 or supply -MakeNSIS.' }
$dist = Join-Path $PSScriptRoot 'dist'
$stage = Join-Path $dist 'app'
Push-Location $PSScriptRoot
try {
    & ./prepare.ps1 -WithSource
    cargo fmt --all --check
    if ($LASTEXITCODE) { throw 'Rust formatting failed' }
    cargo clippy --release --workspace --all-targets --locked -- -D warnings
    if ($LASTEXITCODE) { throw 'Clippy failed' }
    cargo test --release --workspace --locked
    if ($LASTEXITCODE) { throw 'Native tests failed' }
    cargo build --release --locked
    if ($LASTEXITCODE) { throw 'Native compilation failed' }
    $app = Get-Item 'target/release/tempo.exe'
    $version = $app.VersionInfo.ProductVersion
    if ($version -notmatch '^(\d+\.\d+\.\d+)(?:-[0-9A-Za-z.-]+)?$') {throw 'Missing native version resource'}
    $numeric = $Matches[1] + '.0'
    if (Test-Path $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
    $null=New-Item -ItemType Directory -Force -Path "$stage/stockfish", "$stage/licenses", "$stage/source"
    Copy-Item $app.FullName $stage
    $vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
    $runtime = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 `
        -find 'VC\Redist\MSVC\*\x64\Microsoft.VC*.CRT\vcruntime140.dll' | Sort-Object -Descending | Select-Object -First 1
    if (!$runtime) { throw 'Install the x64 Visual C++ redistributable files in Visual Studio Build Tools.' }
    Copy-Item -LiteralPath $runtime -Destination "$stage/vcruntime140.dll"
    Copy-Item vendor/stockfish/stockfish-windows-x86-64.exe "$stage/stockfish"
    Copy-Item vendor/stockfish/AUTHORS "$stage/licenses/Stockfish-AUTHORS.txt"
    Copy-Item vendor/stockfish/Copying.txt "$stage/licenses/Stockfish-GPL.txt"
    Copy-Item ../LICENSE "$stage/licenses/Tempo-GPL.txt"
    Copy-Item vendor/*-OFL.txt, NOTICE.txt "$stage/licenses"
    Copy-Item ../node_modules/chess.js/LICENSE "$stage/licenses/chess.js-LICENSE.txt"
    node notices.mjs
    if ($LASTEXITCODE) { throw 'Could not collect dependency notices' }
    tar.exe -a -cf "$stage/source/stockfish-17.1.zip" -C vendor/stockfish src scripts AUTHORS Copying.txt README.md
    if ($LASTEXITCODE) { throw 'Stockfish source packaging failed' }
    # Explicit paths keep databases, .env files, generated binaries and local profiles out of the archive.
    tar.exe -a -cf "$stage/source/tempo.zip" -C .. LICENSE README.md package.json package-lock.json tsconfig.json `
        desktop/assets/tempo.ico desktop/main.cjs desktop/package.json scripts/test-native-migration.mjs `
        lib src/features/opening-practice supabase/migrations/001_learning.sql native/Cargo.toml native/Cargo.lock `
        native/build.rs native/tempo.rc native/core native/src native/catalog.mts native/catalog-test.mjs native/rust-toolchain.toml `
        native/prepare.ps1 native/package.ps1 native/installer.nsi native/notices.mjs native/NOTICE.txt `
        native/smoke.ps1 native/test-installer.ps1 native/README.md native/vendor/pieces `
        native/vendor/Inter.ttf native/vendor/JetBrainsMono.ttf native/vendor/SourceSerif4.ttf `
        native/vendor/Inter-OFL.txt native/vendor/JetBrainsMono-OFL.txt native/vendor/SourceSerif4-OFL.txt
    if ($LASTEXITCODE) { throw 'Tempo source packaging failed' }
    $remove = @(
        Get-ChildItem -Path $stage -File -Recurse | Where-Object Name -ne 'tempo.exe' | ForEach-Object {
            'Delete "$INSTDIR\' + [IO.Path]::GetRelativePath($stage, $_.FullName) + '"'
        }
        foreach ($folder in 'source','licenses','stockfish') { 'RMDir "$INSTDIR\' + $folder + '"' }
    )
    Set-Content "$dist/remove-files.nsh" -Value $remove -Encoding ascii
    & $MakeNSIS /V2 "/DVERSION=$version" "/DNUMERIC_VERSION=$numeric" installer.nsi
    if ($LASTEXITCODE) { throw 'NSIS compilation failed' }
    $installer = Get-Item "$dist/Tempo-Chess-$version-win-x64.exe"
    $digest = (Get-FileHash $installer.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    Set-Content ($installer.FullName+'.sha256') -Encoding ascii -Value "$digest  $($installer.Name)"
    "Installer: $($installer.FullName) ($([math]::Round($installer.Length/1MB,2)) MiB)"
    "SHA-256: $digest"
} finally { Pop-Location }

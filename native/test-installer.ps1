#Requires -Version 7.0
param([string]$Installer, [switch]$Desktop, [string]$Capture, [string]$PreviousInstaller)
$ErrorActionPreference = 'Stop'
if (!$Installer) {
    $Installer = Get-ChildItem "$PSScriptRoot/dist/Tempo-Chess-*-win-x64.exe" |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (!$Installer) { throw 'Native installer missing' }
$Installer = (Resolve-Path -LiteralPath $Installer).Path
function CheckInstaller([string]$Path) {
    $expected = ((Get-Content -LiteralPath "$Path.sha256" -Raw) -split '\s+')[0]
    if ((Get-FileHash -LiteralPath $Path).Hash -ne $expected) {throw 'Installer checksum mismatch'}
}
CheckInstaller $Installer
if ($PreviousInstaller) {
    $PreviousInstaller = (Resolve-Path -LiteralPath $PreviousInstaller).Path
    CheckInstaller $PreviousInstaller
    if ($PreviousInstaller -eq $Installer) { throw 'Expected a different previous installer' }
}
$root = Join-Path $env:TEMP ('opencode/tempo-install-' + [guid]::NewGuid())
$destination = Join-Path $root 'Tempo QA'
$null = New-Item -ItemType Directory -Path $destination -Force
try {
    $passes = if ($PreviousInstaller) { 'install','upgrade','rollback','reinstall' } else { 'install','reinstall' }
    foreach ($pass in $passes) {
        $previous = $PreviousInstaller -and $pass -in 'install','rollback'
        $setup = $previous ? $PreviousInstaller : $Installer
        # /D must be last and unquoted, even with spaces (NSIS command line syntax).
        $process = Start-Process -FilePath $setup -ArgumentList "/S /TEMPO_TEST /D=$destination" -Wait -PassThru
        if ($process.ExitCode -ne 0) {throw "$pass failed: $($process.ExitCode)"}
        foreach ($path in 'tempo.exe','vcruntime140.dll','stockfish/stockfish-windows-x86-64.exe','licenses/Tempo-GPL.txt',
            'licenses/Stockfish-GPL.txt','licenses/Rust-dependencies.txt','licenses/NOTICE.txt',
            'source/stockfish-17.1.zip','source/shakmaty.zip','source/tempo.zip',
            'Uninstall-Tempo2.exe','Tempo Chess 2.lnk','install-test.ini') {
            if (!(Test-Path -LiteralPath (Join-Path $destination $path))) {throw "Missing $path after $pass"}
        }
        $installedVersion = (Get-Item -LiteralPath "$destination/tempo.exe").VersionInfo.ProductVersion
        $expectedVersion = (Get-Item -LiteralPath $setup).VersionInfo.ProductVersion
        if (!$expectedVersion -or $installedVersion -ne $expectedVersion) {throw "Unexpected version after $pass"}
        $files = Get-ChildItem -LiteralPath $destination -File -Recurse
        $size = ($files | Measure-Object -Property Length -Sum).Sum
        if ($PreviousInstaller -and $Desktop) {
            & "$PSScriptRoot/smoke.ps1" -Binary "$destination/tempo.exe" -UpgradeProfile "$root/profile" -SeedUpgrade:($pass -eq 'install')
        }
        "Verified $pass $installedVersion ($([math]::Round($size/1MB,2)) MiB)"
        if ($pass -eq 'install') {Set-Content -LiteralPath "$destination/keep-me.txt" -Value 'unrelated file'}
    }
    foreach ($file in Get-ChildItem "$PSScriptRoot/dist/app" -File -Recurse) {
        $relative = [IO.Path]::GetRelativePath("$PSScriptRoot/dist/app", $file.FullName)
        if ((Get-FileHash -LiteralPath (Join-Path $destination $relative)).Hash -ne (Get-FileHash $file.FullName).Hash) {
            throw "Installed file mismatch: $relative"
        }
    }
    foreach ($item in @(
        @{ zip='stockfish-17.1'; entries=@('src/Makefile','src/nn-1c0000000000.nnue','src/nn-37f18f62d772.nnue') },
        @{ zip='tempo'; entries=@('native/Cargo.lock','native/src/main.rs','native/src/keyboard.rs','native/core/src/game.rs','native/catalog-test.mjs','lib/course.json','native/vendor/pieces/wP.svg') },
        @{ zip='shakmaty'; entries=@('src/lib.rs') }
    )) {
        $entries = tar.exe -tf "$destination/source/$($item.zip).zip" | ForEach-Object { $_ -replace '^\./','' }
        if ($LASTEXITCODE) {throw 'Unreadable source archive'}
        foreach ($entry in $item.entries) { if ($entry -notin $entries) {throw "Missing source: $entry"} }
    }
    if ($Desktop) { & "$PSScriptRoot/smoke.ps1" -Binary "$destination/tempo.exe" -Capture $Capture -Extended }
    $uninstaller = Join-Path $destination 'Uninstall-Tempo2.exe'
    $process = Start-Process -FilePath $uninstaller -ArgumentList "/S _?=$destination" -Wait -PassThru
    if ($process.ExitCode -ne 0) {throw "Uninstall failed: $($process.ExitCode)"}
    # _?= keeps the uninstaller in its own folder so the process can be awaited.
    if (!(Test-Path "$destination/keep-me.txt")) { throw 'Uninstaller removed unrelated files' }
    if ($PreviousInstaller -and $Desktop -and !(Test-Path "$root/profile/training.sqlite")) {
        throw 'Upgrade test profile missing after removal'
    }
    $extra = Get-ChildItem $destination -Force | Where-Object Name -notin 'keep-me.txt','Uninstall-Tempo2.exe'
    if ($extra) { throw "Unexpected files after uninstall: $($extra.Name -join ', ')" }
    'Uninstall and preservation checks passed'
} finally {
    Remove-Item -LiteralPath $root -Force -Recurse
}

param([switch]$WithSource)
$ErrorActionPreference = 'Stop'
$vendor = Join-Path $PSScriptRoot 'vendor'
New-Item -ItemType Directory -Force "$vendor/pieces" | Out-Null
function Fetch($url, $dest, $hash) {
    if (!(Test-Path $dest) -or ($hash -and (Get-FileHash $dest).Hash -ne $hash)) {
        curl.exe -fLsS --retry 3 --max-time 180 $url -o "$dest.part"
        if ($LASTEXITCODE) { throw "Failed to fetch $url" }
        if ($hash -and (Get-FileHash "$dest.part").Hash -ne $hash) { throw "Checksum mismatch for $dest" }
        Move-Item -Force "$dest.part" $dest
    }
    if ($hash -and (Get-FileHash $dest).Hash -ne $hash) { throw "Checksum mismatch for $dest" }
}
$rev = '5b44d719ec5913dd62aa965f4b8d21e60a00c2c1'
foreach ($side in 'w','b') {
    foreach ($type in 'K','Q','R','B','N','P') {
        $name = "$side$type.svg"
        Fetch "https://raw.githubusercontent.com/lichess-org/lila/$rev/public/piece/cburnett/$name" "$vendor/pieces/$name" ''
    }
}
$pieces = [Security.Cryptography.IncrementalHash]::CreateHash([Security.Cryptography.HashAlgorithmName]::SHA256)
try {
    $names = [string[]](Get-ChildItem "$vendor/pieces/*.svg" -File).Name
    [Array]::Sort($names,[StringComparer]::Ordinal)
    foreach ($name in $names) { $pieces.AppendData([IO.File]::ReadAllBytes("$vendor/pieces/$name")) }
    if ([Convert]::ToHexString($pieces.GetHashAndReset()) -ne 'fa877d785caeb70e82f37d2b8fede78df20f67bc4f6e6937501822ea6d26814c') {
        throw 'Chess piece checksum mismatch. Remove the vendor/pieces cache and run prepare.ps1 again.'
    }
} finally { $pieces.Dispose() }
$fonts = 'https://raw.githubusercontent.com/google/fonts/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl'
$fontHashes = @{
    Inter = @('29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031','5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57')
    JetBrainsMono = @('48715a42ec242c21e9f02692891e147d022299a52e48d5e413e1a942193ffeda','b2fe5e8987594e9ffd1d2ca52a2f5d73eb8335243893c5d6254b5ad69269591d')
    SourceSerif4 = @('97b2d4da6e3cb494b5a1e66ae176914d852ccabef49e0c02c0df25f3e39aca0b','5f94c3fd3a23131a417ab5a0c8452de57e70c3cfb9f604d88241f7065ebf9fd9')
}
foreach ($font in 'Inter','JetBrainsMono','SourceSerif4') {
    $family = $font.ToLowerInvariant()
    $axis = if ($family -eq 'jetbrainsmono') { 'wght' } else { 'opsz,wght' }
    Fetch "$fonts/$family/$font%5B$axis%5D.ttf" "$vendor/$font.ttf" $fontHashes[$font][0]
    Fetch "$fonts/$family/OFL.txt" "$vendor/$font-OFL.txt" $fontHashes[$font][1]
}
$zip = "$vendor/stockfish.zip"
Fetch 'https://github.com/official-stockfish/Stockfish/releases/download/sf_17.1/stockfish-windows-x86-64.zip' $zip '8b5c6ebd90684ea0900729d955eb9a426557b5f88fa05772404ac7bbe8e9b5cb'
Expand-Archive -Path $zip -DestinationPath $vendor -Force
if ($WithSource) {
    foreach ($hash in '1c0000000000a67d629999d932d0c373f7450ce43cd12d0562868f4eaf9ae2ad','37f18f62d772f3107e1d6aaca3898c130c3c86f2ab63e6555fbbca20635a899d') {
        $name = "nn-$($hash.Substring(0,12)).nnue"
        Fetch "https://raw.githubusercontent.com/official-stockfish/networks/master/$name" "$vendor/stockfish/src/$name" $hash
    }
}

# Use only the disposable kit with the synthetic grid. No network or startup registration.
param([Parameter(Mandatory=$true)][string]$Kit)
$ErrorActionPreference = 'Stop'
$Kit = (Resolve-Path -LiteralPath $Kit).Path
$app = Join-Path $Kit 'Runtime\win-x64\resources\app'
$core = Join-Path $app 'core'
$python = Join-Path $core 'runtime\reader\python.exe'
$node = Join-Path $core 'node.exe'
$fixture = Join-Path $Kit 'Archives\Maps\roads'
if (!(Test-Path -LiteralPath (Join-Path $fixture 'grid.osm.pbf'))) {throw 'Use the synthetic fixture'}
$scratch = New-Item -Type Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
function Invoke-CheckedProgram($Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program exited with $LASTEXITCODE" }
}
Push-Location $core
try {
    Invoke-CheckedProgram $python @('-IB','-c','import fcntl,libzim,osmium,onnxruntime,pypdfium2,rasterio,serial,tokenizers')
    Invoke-CheckedProgram $python @('-IB',"$PSScriptRoot\portable-routing.py",$core,$fixture)
    Invoke-CheckedProgram $node @("$PSScriptRoot\portable-vault.cjs",$app,$scratch.FullName,'create')
    Invoke-CheckedProgram $node @("$PSScriptRoot\portable-vault.cjs",$app,$scratch.FullName,'read')
    Invoke-CheckedProgram $node @("$PSScriptRoot\portable-library.mjs",$core,$scratch.FullName,'create')
    Invoke-CheckedProgram $node @("$PSScriptRoot\portable-library.mjs",$core,$scratch.FullName,'read')
    Invoke-CheckedProgram "$core\runtime\bin\llama-completion.exe" @('--version')
    Write-Output "Windows command-line checks passed. Test vault at $scratch"
} finally {
    Pop-Location
}

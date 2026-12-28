# Use only the disposable kit with the synthetic grid. No network or startup registration.
param([Parameter(Mandatory=$true)][string]$Kit)
$ErrorActionPreference = 'Stop'
$Kit = (Resolve-Path -LiteralPath $Kit).Path
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64' -or $env:PROCESSOR_IDENTIFIER -like 'ARM*') { 'arm64' } else { 'x64' }
$app = Join-Path $Kit "Runtime\win-$arch\resources\app"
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
    if ((& $node -p process.arch) -ne $arch) { throw 'Incorrect Node architecture' }
    Invoke-CheckedProgram $python @('-IB','-c','import fcntl,libzim,osmium,onnxruntime,pypdfium2,rasterio,serial,tokenizers')
    $previousApp = $env:FIELD_TEST_APP
    try {
        $env:FIELD_TEST_APP = $app
        Invoke-CheckedProgram $python @('-IB',"$PSScriptRoot\portable-importers.py")
    } finally {
        $env:FIELD_TEST_APP = $previousApp
    }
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

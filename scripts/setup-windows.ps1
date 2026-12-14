$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
if($args.Count -and $args[0] -eq '--uninstall'){
 $uninstallArgs=@($args | Select-Object -Skip 1)
 & (Join-Path $PSScriptRoot 'uninstall-windows.ps1') @uninstallArgs
 exit $LASTEXITCODE
}
$runtime=& (Join-Path $PSScriptRoot 'setup-node.ps1') -Root $root
if(-not $runtime){throw 'Node.js is unavailable'}
$env:Path=(Split-Path -Parent $runtime)+';'+$env:Path
$env:VEZQUILL_WINDOWS_LAUNCHER='1'
& $runtime (Join-Path $PSScriptRoot 'setup-wizard.cjs') @args
if($LASTEXITCODE -eq 42){
 & (Join-Path $PSScriptRoot 'uninstall-windows.ps1')
}elseif($LASTEXITCODE -eq 45){
 $std=Join-Path $env:LOCALAPPDATA 'Vezquill\source\scripts\uninstall-windows.ps1'
 if(!(Test-Path -LiteralPath $std)){$std=Join-Path $env:LOCALAPPDATA 'Lemmata\source\scripts\uninstall-windows.ps1'}
 if(Test-Path -LiteralPath $std){& $std}
}
exit $LASTEXITCODE

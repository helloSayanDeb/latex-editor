$ErrorActionPreference='Stop'
try {
 if(-not [Console]::IsOutputRedirected){ [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false) }
 if(-not [Console]::IsInputRedirected){ [Console]::InputEncoding=[Text.UTF8Encoding]::new($false) }
} catch {}
if([Environment]::OSVersion.Version.Build -ge 10586 -and -not [Console]::IsOutputRedirected -and -not $env:NO_COLOR -and (-not $env:TERM -or $env:TERM -eq 'dumb')){
 $env:TERM='xterm-256color'
}
$vqHadBanner=Test-Path Env:VEZQUILL_BANNER_SHOWN
$vqPrevBanner=$env:VEZQUILL_BANNER_SHOWN
$root=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
try{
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
 $env:VEZQUILL_BANNER_SHOWN='1'
 & (Join-Path $PSScriptRoot 'uninstall-windows.ps1')
}elseif($LASTEXITCODE -eq 45){
 $env:VEZQUILL_BANNER_SHOWN='1'
 $std=Join-Path $env:LOCALAPPDATA 'Vezquill\source\scripts\uninstall-windows.ps1'
 if(!(Test-Path -LiteralPath $std)){$std=Join-Path $env:LOCALAPPDATA 'Lemmata\source\scripts\uninstall-windows.ps1'}
 if(Test-Path -LiteralPath $std){& $std}
}
exit $LASTEXITCODE
}finally{
 if($vqHadBanner){$env:VEZQUILL_BANNER_SHOWN=$vqPrevBanner}else{Remove-Item Env:VEZQUILL_BANNER_SHOWN -ErrorAction SilentlyContinue}
}

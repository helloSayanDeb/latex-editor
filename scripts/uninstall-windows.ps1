$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$env:VEZQUILL_WINDOWS_LAUNCHER='1'
Set-Location -LiteralPath $root
try {
 if(-not [Console]::IsOutputRedirected){ [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false) }
 if(-not [Console]::IsInputRedirected){ [Console]::InputEncoding=[Text.UTF8Encoding]::new($false) }
} catch {}
if([Environment]::OSVersion.Version.Build -ge 10586 -and -not [Console]::IsOutputRedirected -and -not $env:NO_COLOR -and (-not $env:TERM -or $env:TERM -eq 'dumb')){
 $env:TERM='xterm-256color'
}
$vqHadBanner=Test-Path Env:VEZQUILL_BANNER_SHOWN
$vqPrevBanner=$env:VEZQUILL_BANNER_SHOWN
try{
function Test-VqColor { return (-not $env:NO_COLOR) -and (-not [Console]::IsOutputRedirected) }
function Write-VqStep([string]$Mark,[string]$Text,[string]$Color='38;2;255;180;94') {
 if(Test-VqColor){ Write-Host ("$([char]27)[${Color}m${Mark}$([char]27)[0m  $Text") }
 else { Write-Host "$Mark  $Text" }
}
function Write-VqBanner {
 if($env:VEZQUILL_BANNER_SHOWN -eq '1'){
  Write-VqStep ([string][char]0x25C6) 'Uninstall Vezquill'
  return
 }
 $env:VEZQUILL_BANNER_SHOWN='1'
 $B=[string][char]0x2588
 $B5=($B*5); $B4=($B*4); $B3=($B*3)
 $lines=@(
  "$B   $B  $B5  $B5   $B3   $B   $B  $B3  $B      $B    ",
  "$B   $B  $B         $B   $B   $B  $B   $B   $B   $B      $B    ",
  "$B   $B  $B4     $B    $B   $B  $B   $B   $B   $B      $B    ",
  " $B $B   $B       $B     $B $B $B  $B   $B   $B   $B      $B    ",
  "  $B    $B5  $B5   $B3    $B3   $B3  $B5  $B5",
  "                         $B"
 )
 foreach($line in $lines){
  if(Test-VqColor){ Write-Host ("$([char]27)[38;2;255;180;94m$line$([char]27)[0m") }
  else { Write-Host $line }
 }
 Write-VqStep ([string][char]0x25C6) 'Uninstall Vezquill'
}
function Get-SourceHash([string]$File) {
 $stream=[IO.File]::OpenRead($File)
 $algorithm=[Security.Cryptography.SHA256]::Create()
 try {return [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}
 finally {$stream.Dispose();$algorithm.Dispose()}
}
function Test-WinGetPackage([string]$Id) {
 & winget.exe list --exact --id $Id --accept-source-agreements --disable-interactivity | Out-Null
 if($LASTEXITCODE -eq 0){return $true}
 # APPINSTALLER_CLI_ERROR_NO_APPLICATIONS_FOUND
 if($LASTEXITCODE -eq -1978335212){return $false}
 throw "WinGet could not check $Id (exit $LASTEXITCODE)."
}
function Get-LegacyTools {
 foreach($package in @(
  @{Id='MiKTeX.MiKTeX';Label='MiKTeX and its bundled TeXworks';Exe=@('miktex.exe','texworks.exe')},
  @{Id='OpenJS.NodeJS.LTS';Label='Node.js LTS';Exe=@('node.exe')},
  @{Id='OpenJS.NodeJS';Label='Node.js';Exe=@('node.exe')}
 )){
  if($data.components | Where-Object {$_.kind -eq 'winget' -and $_.packageId -eq $package.Id}){
   Write-Host ("Recorded by Vezquill: "+$package.Label)
   continue
  }
  if(!(Test-WinGetPackage $package.Id)){continue}
  Write-Host $package.Label
  foreach($exe in $package.Exe){Get-Command $exe -All -CommandType Application -ErrorAction SilentlyContinue | ForEach-Object {Write-Host $_.Source}}
  $package
 }
}
function Remove-LegacyTools($packages) {
 $failed=@()
 foreach($package in $packages){
  & winget.exe uninstall --exact --id $package.Id --silent --disable-interactivity --accept-source-agreements
  if($LASTEXITCODE -ne 0){$failed += "$($package.Label) (exit $LASTEXITCODE)"}
  else {
   try {if(Test-WinGetPackage $package.Id){$failed += "$($package.Label) is still registered"}}
   catch {$failed += $_.Exception.Message}
  }
  foreach($exe in $package.Exe){Get-Command $exe -All -CommandType Application -ErrorAction SilentlyContinue | ForEach-Object {Write-Host ("Still present: "+$_.Source)}}
 }
 if($failed.Count){throw ('Windows could not remove: '+($failed -join ', '))}
}
$runtime=$null
$record=Join-Path $root '.vezquill-install.json'
if(Test-Path -LiteralPath $record){$data=Get-Content -LiteralPath $record -Raw | ConvertFrom-Json;if($data.schema -ne 1 -or $data.root -ne $root -or $data.id -notmatch '^[a-f0-9-]{36}$'){throw 'Invalid install record'};$component=$data.components | Where-Object id -eq 'node';if($component){$expected=Join-Path $env:LOCALAPPDATA ('Vezquill/toolchains/'+$data.id+'/node');if($component.path -ne $expected -or (Get-Item -LiteralPath $expected).Attributes -band [IO.FileAttributes]::ReparsePoint -or (Get-Content -LiteralPath (Join-Path $expected '.vezquill-owner') -Raw) -ne $data.id){throw 'Runtime ownership check failed'};$runtime=Join-Path $component.path 'runtime/node.exe'}}
if(-not $runtime -or -not(Test-Path -LiteralPath $runtime -PathType Leaf)){
 $runtime=$null
 $command=Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
 if($command){$runtime=$command.Source}
}
if(-not $runtime){
 if(-not $data -and $args -notcontains '--legacy-tools'){Write-Host 'No recorded installation.';exit 0}
 if($args -contains '--list'){ConvertTo-Json -InputObject @($data.components) -Depth 8;exit 0}
 if($data -and (@($data.components | Where-Object {$_ -and $_.id -ne 'node'}).Count -or $data.outputs -or $data.settings)){
  throw 'A working Node runtime is required to restore the recorded application and compiler components. Rerun setup to repair the runtime.'
 }
 Write-VqBanner
 $files=@()
 if($data.sourceManifestHash){
  $manifest=Join-Path $root '.vezquill-source.sha256'
  if((Get-SourceHash $manifest) -ne $data.sourceManifestHash){throw 'Source manifest changed.'}
  foreach($line in [IO.File]::ReadAllLines($manifest)){
   if($line -notmatch '^([a-f0-9]{64})  [.]/(.+)$'){throw 'Invalid source manifest'}
   $hash=$Matches[1];$relative=$Matches[2]
   if($relative.Split('/') | Where-Object {$_ -in @('','.','..') -or $_ -match '[\\:\x00-\x1f]'}){throw 'Invalid source path'}
   $file=[IO.Path]::GetFullPath((Join-Path $root $relative))
   if(!$file.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Source path outside installation'}
   for($part=$file;$part -ne $root;$part=Split-Path -Parent $part){
    if((Test-Path -LiteralPath $part) -and ((Get-Item -LiteralPath $part -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw "Linked source path: $part"}
   }
   if(Test-Path -LiteralPath $file){
    if((Get-SourceHash $file) -ne $hash){throw "Modified source file: $file"}
    $files+=$file
   }
  }
 }
 Write-VqStep ([string][char]0x2502) "Remove the interrupted installation from $root ($($files.Count) downloaded source files). Saved papers are kept." '2'
 $packages=@()
 if($args -contains '--legacy-tools'){$packages=@(Get-LegacyTools);Write-Host 'The listed shared programs will also be removed.'}
 if((Read-Host 'Continue? [y/N]') -notin @('y','yes')){exit 0}
 Remove-LegacyTools $packages
 if($component){
  $target=[IO.Path]::GetFullPath($expected)
  for($part=$target;$part -ne $env:LOCALAPPDATA;$part=Split-Path -Parent $part){
   if(!$part -or ((Get-Item -LiteralPath $part -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Unexpected runtime location'}
  }
  if((Resolve-Path -LiteralPath $target).Path -ne $target){throw 'Unexpected runtime path'}
  $lp=if($target.StartsWith('\\?\',[StringComparison]::Ordinal)){$target}elseif($target.StartsWith('\\',[StringComparison]::Ordinal)){'\\?\UNC\'+$target.Substring(2)}else{'\\?\'+$target}
  Remove-Item -LiteralPath $lp -Recurse -Force -ErrorAction SilentlyContinue
  if([IO.Directory]::Exists($lp)){[IO.Directory]::Delete($lp,$true)}
  if(Test-Path -LiteralPath $lp){throw "Could not remove private runtime: $target"}
 }
 foreach($file in $files){Remove-Item -LiteralPath $file -Force}
 if($data.sourceManifestHash){Remove-Item -LiteralPath $manifest}
 if(Test-Path -LiteralPath $record){Remove-Item -LiteralPath $record}
 Write-VqStep ([string][char]0x25C7) 'Removed recorded files from interrupted setup.' '38;2;166;216;181'
 exit 0
}
$helperDir=$null
$helperExe=$null
function Copy-UninstallRuntime([string]$runtimePath,[string]$directory){
 [void](New-Item -ItemType Directory -Path $directory)
 $exe=Join-Path $directory 'node.exe'
 Copy-Item -LiteralPath $runtimePath -Destination $exe
 return $exe
}
$cleaned=$false
try{
 if($component -and $runtime -eq (Join-Path $component.path 'runtime/node.exe') -and $args -notcontains '--list'){
  $helperDir=Join-Path ([IO.Path]::GetTempPath()) ('vezquill-uninstall-'+[guid]::NewGuid())
  $helperExe=Copy-UninstallRuntime $runtime $helperDir
  $runtime=$helperExe
 }
 [Environment]::CurrentDirectory=[IO.Path]::GetTempPath()
 $result=43
 if($args -notcontains '--legacy-tools'){
  Set-Location -LiteralPath ([IO.Path]::GetTempPath())
  & $runtime (Join-Path $PSScriptRoot 'uninstall-wizard.cjs') @args
  $result=$LASTEXITCODE
  if($args -notcontains '--list'){$env:VEZQUILL_BANNER_SHOWN='1'}
  if($result -eq 0 -and ($args -notcontains '--list')){ $cleaned=$true }
 } else {
  Write-VqBanner
 }
 if($result -eq 49){
  $app=Join-Path $env:LOCALAPPDATA 'Vezquill'
  if($root -ne (Join-Path $app 'source')){throw 'Unexpected installation folder'}
  # The parent command window may still have the empty source directory open.
  $retry=@'
$app=Join-Path $env:LOCALAPPDATA 'Vezquill'
$source=Join-Path $app 'source'
for($i=0;$i -lt 60;$i++){
 Start-Sleep -Seconds 1
 try {
  foreach($dir in @($app,$source)){
   if([IO.Directory]::Exists($dir) -and ([IO.File]::GetAttributes($dir) -band [IO.FileAttributes]::ReparsePoint)){exit}
  }
  foreach($dir in @($source,$app)){
   if([IO.Directory]::Exists($dir)){
    if([IO.Directory]::GetFileSystemEntries($dir).Length){exit}
    [IO.Directory]::Delete($dir,$false)
   }
  }
  exit
 }catch [IO.IOException]{}catch [UnauthorizedAccessException]{}
}
'@
  Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -WindowStyle Hidden -WorkingDirectory ([IO.Path]::GetTempPath()) -ArgumentList @('-NoProfile','-NonInteractive','-Command',$retry)
  $result=0
 }
 elseif($result -eq 48){
  $result=0
 }
 elseif($result -in @(43,44,46,47)){
  Set-Location -LiteralPath $root
  $settingsMode=if($result -eq 46){'keep'}elseif($result -eq 47){'overwrite'}else{''}
  & $runtime -e "require('./scripts/setup-terminal.cjs').showNote(require('./scripts/uninstall-wizard.cjs').cleanupPreview(process.cwd(),process.env.VEZQUILL_DATA_DIR||process.cwd(),process.argv[1]||undefined),'Planned cleanup').catch(e=>{console.error(e.message);process.exitCode=1;})" $settingsMode
  if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
  $packages=@()
  if(Get-Command winget.exe -ErrorAction SilentlyContinue){
   try {$packages=@(Get-LegacyTools)} catch {Write-Warning $_.Exception.Message}
  }
  if($packages.Count){Write-VqStep ([string][char]0x25B2) 'Shared Windows programs (ownership unknown)' '38;2;251;191;36'}
  if($result -in @(44,46,47) -and $packages.Count){
   for($i=0;$i -lt $packages.Count;$i++){Write-VqStep ([string][char]0x2502) (($i+1).ToString()+". "+$packages[$i].Label) '2'}
   $selection=(Read-Host 'Also remove shared programs? Enter numbers separated by spaces, or press Enter to keep all').Trim()
   $selected=@()
   if($selection){
    foreach($number in ($selection -split '\s+' | Select-Object -Unique)){
     if($number -notmatch '^[1-9][0-9]?$' -or [int]$number -gt $packages.Count){throw 'Invalid selection. Cleanup cancelled.'}
     $selected+=$packages[[int]$number-1]
    }
   }
   $packages=$selected
  }
  foreach($package in $packages){Write-VqStep ([string][char]0x2502) ('Also removing: '+$package.Label) '2'}
  $answer=Read-Host 'Remove listed items? [y/N] or A for individual options'
  if($answer -eq 'a'){& $runtime (Join-Path $PSScriptRoot 'uninstall-wizard.cjs') --individual;exit $LASTEXITCODE}
  if($answer -notin @('y','yes')){Write-VqStep ([string][char]0x2514) 'Uninstall cancelled.' '2';exit 0}
  # A selected shared Node installation may supply the current interpreter.
  if(!$helperExe){
   $helperDir=Join-Path ([IO.Path]::GetTempPath()) ('vezquill-uninstall-'+[guid]::NewGuid())
   $helperExe=Copy-UninstallRuntime $runtime $helperDir
   $runtime=$helperExe
  }
  $cleanupArgs=@('--confirmed-full-cleanup')
  if($settingsMode){$cleanupArgs+="--settings-mode=$settingsMode"}
  & $runtime (Join-Path $PSScriptRoot 'uninstall-wizard.cjs') @cleanupArgs
  $result=$LASTEXITCODE
  if($result -eq 0){
   Remove-LegacyTools $packages
   & $runtime -e "require('./scripts/maintenance/bootstrap-source.cjs').removeSource(process.cwd())"
   $result=$LASTEXITCODE
   if($result -eq 0 -and ($args -notcontains '--list')){ $cleaned=$true }
  }
 }
}finally{
 if($helperExe -and (Test-Path -LiteralPath $helperExe)){Remove-Item -LiteralPath $helperExe -Force}
 if($helperDir -and (Test-Path -LiteralPath $helperDir)){[IO.Directory]::Delete($helperDir,$false)}
}
if($cleaned){Write-VqStep ([string][char]0x25C7) 'Vezquill cleanup finished.' '38;2;166;216;181'}
exit $result
}finally{
 if($vqHadBanner){$env:VEZQUILL_BANNER_SHOWN=$vqPrevBanner}else{Remove-Item Env:VEZQUILL_BANNER_SHOWN -ErrorAction SilentlyContinue}
}

param([string]$InstallDirectory=(Join-Path $env:LOCALAPPDATA 'Vezquill/source'),[switch]$Uninstall,[switch]$Update)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
if (!$PSBoundParameters.ContainsKey('InstallDirectory')) {
 $old=Join-Path $env:LOCALAPPDATA 'Lemmata/source'
 if(Test-Path -LiteralPath $old){
  if(Test-Path -LiteralPath $InstallDirectory){throw 'Two installation folders exist. Specify -InstallDirectory to select one.'}
  $InstallDirectory=$old
 }
}
$destination=[IO.Path]::GetFullPath($InstallDirectory)
if($destination -eq [IO.Path]::GetPathRoot($destination) -or $destination -eq $env:USERPROFILE){throw 'Choose a dedicated installation folder.'}
function Get-SourceHash([string]$File) {
 $stream=[IO.File]::OpenRead($File)
 $algorithm=[Security.Cryptography.SHA256]::Create()
 try {return [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}
 finally {$stream.Dispose();$algorithm.Dispose()}
}
function Start-VezquillSetup {
 $launcher=Join-Path $destination 'Vezquill Setup.cmd'
 if(!(Test-Path -LiteralPath $launcher)){ $launcher=Join-Path $destination 'Lemmata Setup.cmd' }
 if($Uninstall -and -not (Test-Path -LiteralPath (Join-Path $destination 'scripts/uninstall-windows.ps1') -PathType Leaf)){
  $legacy=Join-Path $destination 'Lemmata Uninstall.cmd'
  if(-not (Test-Path -LiteralPath $legacy -PathType Leaf)){throw "Uninstall launcher missing from $destination."}
  & $legacy
  if($LASTEXITCODE -ne 0){throw "Legacy uninstall exited with code $LASTEXITCODE."}
  return
 }
 if(-not (Test-Path -LiteralPath $launcher -PathType Leaf)){throw "Setup launcher missing from $destination."}
 if($Uninstall){& $launcher --uninstall}else{& $launcher}
 if($LASTEXITCODE -ne 0){throw "Setup did not complete ($LASTEXITCODE). Fix the error above, then rerun the same bootstrap to resume from $destination."}
}
$preserveWorkspace=$false
if(Test-Path -LiteralPath $destination){
 $folder=Get-Item -LiteralPath $destination
 if(-not $folder.PSIsContainer -or ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint)){
  throw "Choose a dedicated installation folder: $destination"
 }
 if((Test-Path -LiteralPath (Join-Path $destination 'scripts/setup-wizard.cjs') -PathType Leaf) -and
    (Test-Path -LiteralPath (Join-Path $destination 'package-lock.json') -PathType Leaf)){
  if($Uninstall){Start-VezquillSetup; return}
  $record=Join-Path $destination '.vezquill-install.json'
  if(!$Update -and (Test-Path -LiteralPath $record) -and !(Test-Path -LiteralPath (Join-Path $destination 'scripts/update-source.cjs'))){
   $installed=Get-Content -LiteralPath $record -Raw | ConvertFrom-Json
   if($installed.sourceManifestHash -and ($installed.components | Where-Object { $_.id -eq 'workspace' -and $_.status -eq 'installed' })){
    $Update=(Read-Host 'Download the latest Vezquill and rebuild? [Y/n] (N opens the existing setup)') -match '^(y|yes)?$'
   }
  }
  if(!$Update){Start-VezquillSetup; return}
 }
 if(!$Update){
 $papers=Join-Path $destination 'projects'
 if(Test-Path -LiteralPath $papers -PathType Container){
  $papersFolder=Get-Item -LiteralPath $papers
  if(!($papersFolder.Attributes -band [IO.FileAttributes]::ReparsePoint)){
   foreach($project in Get-ChildItem -LiteralPath $papers -Directory){
    if($project.Attributes -band [IO.FileAttributes]::ReparsePoint){continue}
    $metadata=Join-Path $project.FullName 'project.json'
    if(Test-Path -LiteralPath $metadata -PathType Leaf){
     try {$info=Get-Content -LiteralPath $metadata -Raw | ConvertFrom-Json; if($info.id -eq $project.Name -and $info.mainFile){$preserveWorkspace=$true;break}} catch {}
    }
   }
  }
 }
 if(!$preserveWorkspace -and @(Get-ChildItem -LiteralPath $destination -Force).Count){
  throw "The destination is occupied by an unrecognized folder or file: $destination. Choose a different InstallDirectory."
 }
 $preserveWorkspace=$true
 }
}
if($Update -and !(Test-Path -LiteralPath (Join-Path $destination '.vezquill-install.json'))){throw 'Update requires a managed Vezquill installation.'}
if($Uninstall){Write-Host "No Vezquill installation at $destination";return}
Write-Host 'VEZQUILL / DOWNLOAD AND SETUP'
$commit=Invoke-RestMethod -Headers @{'User-Agent'='Vezquill-bootstrap'} 'https://api.github.com/repos/helloSayanDeb/latex-editor/commits/main'
if($commit.sha -notmatch '^[a-f0-9]{40}$'){throw 'Invalid repository revision'}
$parent=Split-Path -Parent $destination
New-Item -ItemType Directory -Path $parent -Force | Out-Null
$work=Join-Path $parent ('vezquill-source-'+[guid]::NewGuid())
New-Item -ItemType Directory -Path $work | Out-Null
try{
 $archive=Join-Path $work 'source.zip'
 Invoke-WebRequest -UseBasicParsing ('https://codeload.github.com/helloSayanDeb/latex-editor/zip/'+$commit.sha) -OutFile $archive
 $extract=Join-Path $work 'extract'
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 [IO.Compression.ZipFile]::ExtractToDirectory($archive,$extract)
 $source=Join-Path $extract ('latex-editor-'+$commit.sha)
 $resolved=(Resolve-Path -LiteralPath $source).Path
 if(-not $resolved.StartsWith((Resolve-Path -LiteralPath $work).Path+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Source extraction escaped temporary folder'}
 if(-not(Test-Path -LiteralPath (Join-Path $resolved 'scripts/setup-wizard.cjs'))){throw 'The published repository does not include this setup wizard yet. Publish the current source first.'}
 $receipt=[pscustomobject]@{schema=1;id=[guid]::NewGuid().ToString();root=$destination;revision=$commit.sha;components=@()}
 $manifest=Join-Path $resolved '.vezquill-source.sha256'
 $entries=foreach($file in Get-ChildItem -LiteralPath $resolved -File -Force -Recurse){
  $relative=$file.FullName.Substring($resolved.Length+1).Replace('\','/')
  (Get-SourceHash $file.FullName)+'  ./'+$relative
 }
 [IO.File]::WriteAllLines($manifest,[string[]]$entries,(New-Object Text.UTF8Encoding($false)))
 if($Update){
  $runtime=& (Join-Path $resolved 'scripts/setup-node.ps1') -Root $destination
  $env:Path=(Split-Path -Parent $runtime)+';'+$env:Path
  & $runtime (Join-Path $resolved 'scripts/update-source.cjs') $destination $commit.sha
  if($LASTEXITCODE -ne 0){throw 'Update failed. Resolve the reported issue and retry.'}
  return
 }
 $receipt | Add-Member -NotePropertyName sourceManifestHash -NotePropertyValue (Get-SourceHash $manifest)
 $receipt | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $resolved '.vezquill-install.json') -Encoding UTF8
 if($preserveWorkspace){
  $entries=@(Get-ChildItem -LiteralPath $resolved -Force)
  foreach($entry in $entries){
   if(Test-Path -LiteralPath (Join-Path $destination $entry.Name)){throw "Setup found an existing item named $($entry.Name). Your files were kept."}
  }
  $published=@()
  try {
   foreach($entry in $entries){
    Move-Item -LiteralPath $entry.FullName -Destination $destination -ErrorAction Stop
    $published+= $entry.Name
   }
  } catch {
   foreach($name in $published){Move-Item -LiteralPath (Join-Path $destination $name) -Destination $resolved}
   throw
  }
 }else{[IO.Directory]::Move($resolved,$destination)}
}finally{
 $resolved=(Resolve-Path -LiteralPath $work).Path
 if($resolved -ne $work -or -not ([IO.Path]::GetFileName($resolved)).StartsWith('vezquill-source-')){throw 'Unexpected cleanup path'}
 Remove-Item -LiteralPath $resolved -Recurse -Force
}
Start-VezquillSetup

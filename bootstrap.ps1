param([string]$InstallDirectory=(Join-Path $env:LOCALAPPDATA 'Lemmata/source'),[switch]$Uninstall)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$destination=[IO.Path]::GetFullPath($InstallDirectory)
if($destination -eq [IO.Path]::GetPathRoot($destination) -or $destination -eq $env:USERPROFILE){throw 'Choose a dedicated installation folder.'}
function Get-SourceHash([string]$File) {
 $stream=[IO.File]::OpenRead($File)
 $algorithm=[Security.Cryptography.SHA256]::Create()
 try {return [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}
 finally {$stream.Dispose();$algorithm.Dispose()}
}
function Start-LemmataSetup {
 $launcher=Join-Path $destination 'Lemmata Setup.cmd'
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
if(Test-Path -LiteralPath $destination){
 $folder=Get-Item -LiteralPath $destination
 if(-not $folder.PSIsContainer -or ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
    -not (Test-Path -LiteralPath (Join-Path $destination 'scripts/setup-wizard.cjs') -PathType Leaf) -or
    -not (Test-Path -LiteralPath (Join-Path $destination 'package-lock.json') -PathType Leaf)){
  throw "The destination is occupied by an unrecognized folder or file: $destination. Choose a different InstallDirectory."
 }
 if($Uninstall){Write-Host "Opening Lemmata uninstall for $destination"}else{Write-Host "Resuming Lemmata setup from $destination"}
 Start-LemmataSetup
 return
}
if($Uninstall){Write-Host "No Lemmata installation at $destination";return}
Write-Host 'LEMMATA / DOWNLOAD AND SETUP'
$commit=Invoke-RestMethod -Headers @{'User-Agent'='Lemmata-bootstrap'} 'https://api.github.com/repos/helloSayanDeb/latex-editor/commits/main'
if($commit.sha -notmatch '^[a-f0-9]{40}$'){throw 'Invalid repository revision'}
$parent=Split-Path -Parent $destination
New-Item -ItemType Directory -Path $parent -Force | Out-Null
$work=Join-Path $parent ('lemmata-source-'+[guid]::NewGuid())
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
 $manifest=Join-Path $resolved '.lemmata-source.sha256'
 $entries=foreach($file in Get-ChildItem -LiteralPath $resolved -File -Force -Recurse){
  $relative=$file.FullName.Substring($resolved.Length+1).Replace('\','/')
  (Get-SourceHash $file.FullName)+'  ./'+$relative
 }
 [IO.File]::WriteAllLines($manifest,[string[]]$entries,(New-Object Text.UTF8Encoding($false)))
 $receipt | Add-Member -NotePropertyName sourceManifestHash -NotePropertyValue (Get-SourceHash $manifest)
 $receipt | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $resolved '.lemmata-install.json') -Encoding UTF8
 if(Test-Path -LiteralPath $destination){throw "Another setup created $destination. Rerun the bootstrap to resume."}
 [IO.Directory]::Move($resolved,$destination)
}finally{
 $resolved=(Resolve-Path -LiteralPath $work).Path
 if($resolved -ne $work -or -not ([IO.Path]::GetFileName($resolved)).StartsWith('lemmata-source-')){throw 'Unexpected cleanup path'}
 Remove-Item -LiteralPath $resolved -Recurse -Force
}
Start-LemmataSetup

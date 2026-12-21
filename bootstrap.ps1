param([string]$InstallDirectory=(Join-Path $env:LOCALAPPDATA 'Vezquill/source'),[switch]$Uninstall,[switch]$Update)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
try {
 [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
} catch {
 [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
}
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
function Write-VqBanner([string]$Title) {
 if($env:VEZQUILL_BANNER_SHOWN -eq '1'){
  Write-VqStep ([string][char]0x25C6) $Title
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
 Write-VqStep ([string][char]0x25C6) $Title
}
$destination=[IO.Path]::GetFullPath($InstallDirectory)
if($destination -eq [IO.Path]::GetPathRoot($destination) -or $destination -eq $env:USERPROFILE){throw 'Choose a dedicated installation folder.'}
function Write-VqAtomic([string]$File,[byte[]]$Bytes) {
 $tmp=$File+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
 $backup=$tmp+'.bak'
 $stream=[IO.File]::Open($tmp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
 try {
  try { $stream.Write($Bytes,0,$Bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
  if([IO.File]::Exists($File)){
   if([IO.File]::GetAttributes($File) -band [IO.FileAttributes]::ReparsePoint){throw "Linked installation file: $File"}
   [IO.File]::Replace($tmp,$File,$backup)
   [IO.File]::Delete($backup)
  }else{[IO.File]::Move($tmp,$File)}
 }finally{if([IO.File]::Exists($tmp)){[IO.File]::Delete($tmp)}}
}
function Save-VqRecord($File,$Data) {
 Write-VqAtomic $File ([Text.Encoding]::UTF8.GetBytes(($Data | ConvertTo-Json -Depth 12)))
}
function Invoke-HttpsRequest {
 param([string]$Uri,[string]$OutFile,[hashtable]$Headers,[int]$TimeoutMs=120000,[int]$MaxRedirects=5)
 $current=$Uri
 for($i=0; $i -le $MaxRedirects; $i++){
  $u=[uri]$current
  if($u.Scheme -ne 'https'){throw "Refusing non-HTTPS URL: $current"}
  $req=[System.Net.HttpWebRequest]::Create($u)
  $req.AllowAutoRedirect=$false
  $req.Timeout=$TimeoutMs
  $req.ReadWriteTimeout=$TimeoutMs
  $req.UserAgent='Vezquill-bootstrap'
  if($Headers){
   foreach($k in $Headers.Keys){
    if($k -ieq 'User-Agent'){$req.UserAgent=[string]$Headers[$k]}
    elseif($k -ieq 'Accept'){$req.Accept=[string]$Headers[$k]}
    else{$req.Headers.Add($k,[string]$Headers[$k])}
   }
  }
  $resp=$null
  try{
   try{$resp=[System.Net.HttpWebResponse]$req.GetResponse()}
   catch [System.Net.WebException]{
    if($_.Exception.Response -is [System.Net.HttpWebResponse]){
     $r=[System.Net.HttpWebResponse]$_.Exception.Response
     $code=[int]$r.StatusCode
     if($code -in 301,302,303,307,308){$resp=$r}else{$r.Dispose();throw}
    }else{throw}
   }
   $status=[int]$resp.StatusCode
   if($status -in 301,302,303,307,308){
    $loc=$resp.Headers['Location']
    if(-not $loc){throw 'Redirect without Location header'}
    $next=[uri]::new($u,$loc)
    if($next.Scheme -ne 'https'){throw "Refusing non-HTTPS redirect: $($next.AbsoluteUri)"}
    $current=$next.AbsoluteUri
    continue
   }
   $stream=$resp.GetResponseStream()
   if($OutFile){
    $fs=[IO.File]::Create($OutFile)
    try{$stream.CopyTo($fs)}finally{$fs.Dispose();$stream.Dispose()}
    return
   }else{
    $sr=New-Object IO.StreamReader($stream,[Text.UTF8Encoding]::new($false))
    try{return $sr.ReadToEnd()}finally{$sr.Dispose();$stream.Dispose()}
   }
  }finally{
   if($resp){$resp.Dispose()}
  }
 }
 throw 'Too many HTTP redirects'
}
function ConvertTo-LongPath([string]$PathValue) {
 if($PathValue.StartsWith('\\?\',[StringComparison]::Ordinal)){return $PathValue}
 if($PathValue.StartsWith('\\',[StringComparison]::Ordinal)){return '\\?\UNC\'+$PathValue.Substring(2)}
 return '\\?\'+$PathValue
}
function Remove-SafeLongTree([string]$PathValue) {
 if(-not $PathValue){return}
 $lp=ConvertTo-LongPath $PathValue
 if(Test-Path -LiteralPath $lp){Remove-Item -LiteralPath $lp -Recurse -Force -ErrorAction SilentlyContinue}
 if([IO.Directory]::Exists($lp)){[IO.Directory]::Delete($lp,$true)}
}
function Get-SourceHash([string]$File) {
 $stream=[IO.File]::OpenRead((ConvertTo-LongPath $File))
 $algorithm=[Security.Cryptography.SHA256]::Create()
 try {return [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}
 finally {$stream.Dispose();$algorithm.Dispose()}
}
function Start-VezquillSetup {
 $launcher=Join-Path $destination 'Vezquill Setup.cmd'
 if($Uninstall -and -not (Test-Path -LiteralPath (Join-Path $destination 'scripts/uninstall-windows.ps1') -PathType Leaf)){
  throw "Uninstall launcher missing from $destination."
 }
 if(-not (Test-Path -LiteralPath $launcher -PathType Leaf)){throw "Setup launcher missing from $destination."}
 if($Uninstall){& $launcher --uninstall}else{& $launcher}
 if($LASTEXITCODE -ne 0){throw "Setup did not complete ($LASTEXITCODE). Fix the error above, then rerun the same bootstrap to resume from $destination."}
}
# Only recognize known, unmodified generated files from pre-2.0.11 installs.
function Get-LegacyBuildItems([string]$Root){
 $hashes=@{
  'public\vendor\tex-demo\article.gz'='8a4dd57dd0abc99a7c20338868bf7b5edc00b81709fef25b18a0f7558d2079e4'
  'public\vendor\tex-demo\LICENSE'='504eabd132c7cba321079c6dfba9bef2a9bd6ec688dcfa123172291e81ec88f7'
  'public\vendor\tex-demo\pdftex-worker.js'='878beb1420343ee26d26da37bfbcf2e38870288ccc031f18223e696f4cc2a812'
 }
 $dirs=@('public','public\vendor','public\vendor\tex-demo','.github','.github\workflows','scripts','scripts\fixtures','docs')
 $items=@()
 foreach($rel in @('')+$dirs){
  $dir=if($rel){Join-Path $Root $rel}else{$Root}
  if(!(Test-Path -LiteralPath $dir)){continue}
  foreach($entry in Get-ChildItem -LiteralPath $dir -Force){
   $name=$entry.FullName.Substring($Root.Length+1)
   if($entry.Attributes -band [IO.FileAttributes]::ReparsePoint){return}
   if(!$rel -and $entry.PSIsContainer -and $name -in @('projects','chat-history')){continue}
   if($entry.PSIsContainer){if($name -notin $dirs){return}}
   elseif(!$hashes.ContainsKey($name) -or $entry.Length -gt 5000000 -or (Get-FileHash -LiteralPath $entry.FullName -Algorithm SHA256).Hash -ne $hashes[$name]){return}
   $items+=$entry
  }
 }
 $items | Sort-Object { $_.FullName.Length } -Descending
}
$legacyBuild=$false
$preserveWorkspace=$false
$refreshInterrupted=$false
$ghHeaders=@{'User-Agent'='Vezquill-bootstrap';'Accept'='application/vnd.github+json'}
if(Test-Path -LiteralPath $destination){
 $folder=Get-Item -LiteralPath $destination
 if(-not $folder.PSIsContainer -or ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint)){
  throw "Choose a dedicated installation folder: $destination"
 }
 if(((Test-Path -LiteralPath (Join-Path $destination '.vezquill-install.json') -PathType Leaf) -and (Test-Path -LiteralPath (Join-Path $destination '.vezquill-source.sha256') -PathType Leaf)) -or ((Test-Path -LiteralPath (Join-Path $destination 'scripts/setup-wizard.cjs') -PathType Leaf) -and
    (Test-Path -LiteralPath (Join-Path $destination 'package-lock.json') -PathType Leaf))){
  if($Uninstall){Start-VezquillSetup; return}
  $record=Join-Path $destination '.vezquill-install.json'
  $installed=$null
  if(Test-Path -LiteralPath $record){
   try{$installed=Get-Content -LiteralPath $record -Raw | ConvertFrom-Json}catch{}
  }
  if($installed.pendingRefresh -and $installed.root -eq $destination){
   $pending=$installed.pendingRefresh
   $currentHash=Get-SourceHash (Join-Path $destination '.vezquill-source.sha256')
   if($pending.hash -eq $currentHash){
    $installed.sourceManifestHash=$pending.hash
    $installed.revision=$pending.revision
    $installed.releaseDigest=$pending.digest
    $installed.PSObject.Properties.Remove('pendingRefresh')
    Save-VqRecord $record $installed
    Write-Host 'Recovered the interrupted installation record.'
   }
  }
  $hasWorkspace=[bool]($installed -and ($installed.components | Where-Object { $_.id -eq 'workspace' -and $_.status -eq 'installed' }))
  if(!$Update -and $installed -and $installed.sourceManifestHash -and $hasWorkspace -and !(Test-Path -LiteralPath (Join-Path $destination 'scripts/update-source.cjs'))){
   Write-VqBanner 'Vezquill updater'
   Write-VqStep ([string][char]0x2502) 'An existing managed Vezquill installation was detected.' '2'
   $Update=(Read-Host 'Download the latest Vezquill and rebuild? [Y/n] (N opens the existing setup)') -match '^(y|yes)?$'
  }elseif(!$Update -and !$hasWorkspace -and $installed.sourceManifestHash){
   Write-Host 'Resuming incomplete setup. Checking the published build...'
   $refreshInterrupted=$true
   try{
    $relPreview=(Invoke-HttpsRequest -Uri 'https://api.github.com/repos/helloSayanDeb/latex-editor/releases/latest' -Headers $ghHeaders -TimeoutMs 8000) | ConvertFrom-Json
    if($relPreview.tag_name -match '^v?(\d{1,8}\.\d{1,8}\.\d{1,8})$'){
     $previewAsset=$relPreview.assets | Where-Object { $_.name -eq "Vezquill-$($Matches[1])-Windows.zip" } | Select-Object -First 1
     if(!$previewAsset){throw 'Missing Windows release.'}
     if(!$installed.pendingRefresh -and $previewAsset.digest -eq $installed.releaseDigest){
      $localManifest=Join-Path $destination '.vezquill-source.sha256'
      if((Get-SourceHash $localManifest) -ne $installed.sourceManifestHash){throw 'Manifest changed.'}
      $refreshInterrupted=$false
      foreach($line in [IO.File]::ReadAllLines($localManifest)){
       if($line -notmatch '^([a-f0-9]{64})  [.]/(.+)$'){continue}
       $file=Join-Path $destination $Matches[2]
       if(![IO.File]::Exists($file)){$refreshInterrupted=$true;break}
      }
     }
    }
   }catch{
    if($installed.pendingRefresh){throw 'Reconnect to the internet and rerun setup to complete the interrupted refresh.'}
    $refreshInterrupted=$false
    Write-Host 'Release check unavailable. Resuming from the local installation.'
   }
  }
  if(!$Update -and !$refreshInterrupted){Start-VezquillSetup; return}
 }
 if(!$Update -and !$refreshInterrupted){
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
 if($destination -eq (Join-Path $env:LOCALAPPDATA 'Vezquill\source')){
  $legacyBuild=@(Get-LegacyBuildItems $destination).Count -gt 0
  if($legacyBuild){$preserveWorkspace=$true}
 }
 if(!$preserveWorkspace -and @(Get-ChildItem -LiteralPath $destination -Force).Count){
  throw "The destination is occupied by an unrecognized folder or file: $destination. Choose a different InstallDirectory."
 }
 $preserveWorkspace=$true
 }
}
if($Update -and !(Test-Path -LiteralPath (Join-Path $destination '.vezquill-install.json'))){throw 'Update requires a managed Vezquill installation.'}
if($Uninstall){Write-Host "No Vezquill installation at $destination";return}
Write-VqBanner 'Download & setup'
Write-VqStep ([string][char]0x2502) "Destination: $destination" '2'
Write-VqStep ([string][char]0x25CB) 'Checking latest release...' '2'
$release=(Invoke-HttpsRequest -Uri 'https://api.github.com/repos/helloSayanDeb/latex-editor/releases/latest' -Headers $ghHeaders) | ConvertFrom-Json
if($release.tag_name -notmatch '^v?(\d{1,8}\.\d{1,8}\.\d{1,8})$'){throw 'Invalid release tag'}
$version=$Matches[1]
$assetName="Vezquill-$version-Windows.zip"
$asset=$release.assets | Where-Object { $_.name -eq $assetName } | Select-Object -First 1
$expectedUrl="https://github.com/helloSayanDeb/latex-editor/releases/download/$($release.tag_name)/$assetName"
if(-not $asset -or $asset.browser_download_url -ne $expectedUrl){throw 'Missing verifiable Windows release asset'}
if($asset.digest -notmatch '^sha256:([a-f0-9]{64})$'){throw 'Release asset is missing a SHA-256 digest'}
$expectedDigest=$asset.digest
$expectedHex=$Matches[1]
$revision=$null
if($release.target_commitish -match '^[a-f0-9]{40}$'){$revision=$release.target_commitish}
try{
 $refData=(Invoke-HttpsRequest -Uri ('https://api.github.com/repos/helloSayanDeb/latex-editor/git/ref/tags/' + [Uri]::EscapeDataString($release.tag_name)) -Headers $ghHeaders) | ConvertFrom-Json
 $obj=$refData.object
 for($depth=0; $depth -lt 3 -and $obj -and $obj.sha -match '^[a-f0-9]{40}$'; $depth++){
  if($obj.type -eq 'commit'){$revision=$obj.sha;break}
  if($obj.type -eq 'tag'){
   $peeled=(Invoke-HttpsRequest -Uri ('https://api.github.com/repos/helloSayanDeb/latex-editor/git/tags/' + $obj.sha) -Headers $ghHeaders) | ConvertFrom-Json
   $obj=$peeled.object
   continue
  }
  break
 }
}catch{}
Write-VqStep ([string][char]0x25C7) ("Release v$version") '38;2;166;216;181'
$parent=Split-Path -Parent $destination
New-Item -ItemType Directory -Path $parent -Force | Out-Null
$work=Join-Path $parent ('.vq-'+([guid]::NewGuid().ToString('N').Substring(0,8)))
# Only collect stale staging directories marked for this installation.
foreach($dir in Get-ChildItem -LiteralPath $parent -Directory -Force -Filter '.vq-*'){
 if($dir.Name -notmatch '^\.vq-[a-f0-9]{8}$' -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)){continue}
 $marker=Join-Path $dir.FullName '.vq-owner'
 if(!(Test-Path -LiteralPath $marker -PathType Leaf) -or $dir.LastWriteTimeUtc -gt [datetime]::UtcNow.AddDays(-1)){continue}
 if([IO.File]::ReadAllText($marker) -ne $destination -or (Resolve-Path -LiteralPath $dir.FullName).Path -ne (Join-Path $parent $dir.Name)){continue}
 Remove-SafeLongTree $dir.FullName
}
[void][IO.Directory]::CreateDirectory((ConvertTo-LongPath $work))
[IO.File]::WriteAllText((Join-Path $work '.vq-owner'),$destination)
try{
 $archive=Join-Path $work 'source.zip'
 Write-VqStep ([string][char]0x25CB) "Downloading $assetName..." '2'
 Invoke-HttpsRequest -Uri $asset.browser_download_url -OutFile $archive -Headers @{'User-Agent'='Vezquill-bootstrap'} -TimeoutMs 300000
 $sizeMB=[Math]::Round((Get-Item -LiteralPath $archive).Length/1MB,2)
 if((Get-SourceHash $archive) -ne $expectedHex){
  Remove-Item -LiteralPath $archive -Force -ErrorAction SilentlyContinue
  throw 'Release archive SHA-256 checksum mismatch'
 }
 Write-VqStep ([string][char]0x25C7) ("Downloaded & verified $assetName ($sizeMB MB)") '38;2;166;216;181'
 $extract=Join-Path $work 'ex'
 $extractFull=([IO.Path]::GetFullPath($extract)).TrimEnd('\')
 [void][IO.Directory]::CreateDirectory((ConvertTo-LongPath $extractFull))
 Write-VqStep ([string][char]0x25CB) 'Extracting & recording local SHA-256 manifest...' '2'
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $zip=[IO.Compression.ZipFile]::OpenRead($archive)
 try{
  foreach($entry in $zip.Entries){
   if((($entry.ExternalAttributes -shr 16) -band 0xF000) -eq 0xA000){throw "Refusing archive symlink: $($entry.FullName)"}
   if($entry.FullName -match '^[\\/]|^[A-Za-z]:|[\x00-\x1f]'){throw "Unsafe archive entry: $($entry.FullName)"}
   $isDir=$entry.FullName.EndsWith('/') -or $entry.FullName.EndsWith('\') -or $entry.Name -eq ''
   $parts=@($entry.FullName.Replace('\','/').Split('/') | Where-Object { $_ -ne '' })
   if(-not $parts.Count){continue}
   foreach($seg in $parts){
    if($seg -in @('.','..') -or $seg.Contains(':')){throw "Unsafe archive entry: $($entry.FullName)"}
   }
   $dest=$extractFull+'\'+($parts -join '\')
   if($isDir){
    [void][IO.Directory]::CreateDirectory((ConvertTo-LongPath $dest))
    continue
   }
   $parentDir=if($parts.Count -gt 1){$extractFull+'\'+($parts[0..($parts.Count-2)] -join '\')}else{$extractFull}
   [void][IO.Directory]::CreateDirectory((ConvertTo-LongPath $parentDir))
   $inStream=$entry.Open()
   try{
    $outStream=[IO.File]::Open((ConvertTo-LongPath $dest),[IO.FileMode]::Create,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{ $inStream.CopyTo($outStream) } finally { $outStream.Dispose() }
   } finally {
    $inStream.Dispose()
   }
  }
 }finally{
  $zip.Dispose()
 }
 if(Test-Path -LiteralPath (Join-Path $extract 'scripts/setup-wizard.cjs') -PathType Leaf){
  $source=$extract
 }else{
  $top=@(Get-ChildItem -LiteralPath $extract -Force)
  if($top.Count -ne 1 -or -not $top[0].PSIsContainer -or ($top[0].Attributes -band [IO.FileAttributes]::ReparsePoint)){
   throw 'Unexpected release archive layout'
  }
  $source=$top[0].FullName
 }
 $resolved=(Resolve-Path -LiteralPath $source).Path
 if(-not $resolved.StartsWith((Resolve-Path -LiteralPath $work).Path+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Source extraction escaped temporary folder'}
 if(-not(Test-Path -LiteralPath (Join-Path $resolved 'scripts/setup-wizard.cjs'))){throw 'The published repository does not include this setup wizard yet. Publish the current source first.'}
 $startHere=Join-Path $resolved 'START-HERE.txt'
 if(Test-Path -LiteralPath $startHere -PathType Leaf){
  $startText=Get-Content -LiteralPath $startHere -Raw
  if($startText -match '(?m)^Source revision ([a-f0-9]{40})$'){$revision=$Matches[1]}
 }
 if(-not $revision -or $revision -notmatch '^[a-f0-9]{40}$'){$revision=$expectedHex.Substring(0,40)}
 $receipt=[pscustomobject]@{schema=1;id=[guid]::NewGuid().ToString();root=$destination;revision=$revision;releaseDigest=$expectedDigest;components=@()}
 $manifest=Join-Path $resolved '.vezquill-source.sha256'
 $entries=foreach($file in Get-ChildItem -LiteralPath $resolved -File -Force -Recurse){
  $relative=$file.FullName.Substring($resolved.Length+1).Replace('\','/')
  if($relative -eq '.vezquill-source.sha256'){continue}
  (Get-SourceHash $file.FullName)+'  ./'+$relative
 }
 [IO.File]::WriteAllLines($manifest,[string[]]$entries,(New-Object Text.UTF8Encoding($false)))
 Write-VqStep ([string][char]0x25C7) ("Recorded local SHA-256 manifest ($($entries.Count) files)") '38;2;166;216;181'
 if($Update){
  $runtime=& (Join-Path $resolved 'scripts/setup-node.ps1') -Root $destination
  $env:Path=(Split-Path -Parent $runtime)+';'+$env:Path
  & $runtime (Join-Path $resolved 'scripts/update-source.cjs') $destination $revision
  if($LASTEXITCODE -ne 0){throw 'Update failed. Resolve the reported issue and retry.'}
  return
 }
 if($refreshInterrupted){
  $oldManifest=Join-Path $destination '.vezquill-source.sha256'
  if(!$installed -or $installed.root -ne $destination -or !$installed.sourceManifestHash -or !(Test-Path -LiteralPath $oldManifest -PathType Leaf) -or (Get-SourceHash $oldManifest) -ne $installed.sourceManifestHash){
   throw 'Cannot verify interrupted installation ownership. Choose a new installation directory to preserve this folder.'
  }
  $owned=@{}
  foreach($line in [IO.File]::ReadAllLines($oldManifest)){
   if($line -match '^([a-f0-9]{64})  [.]/(.+)$'){$owned[$Matches[2]]=$Matches[1]}
  }
  $incoming=@(Get-ChildItem -LiteralPath $resolved -File -Force -Recurse)
  foreach($file in $incoming){
   $rel=$file.FullName.Substring($resolved.Length+1).Replace('\','/')
   if($rel -match '^(projects/|vezquill-settings\.json$|\.vezquill-install\.json$)'){throw 'Unexpected data in release archive'}
   $destFile=$destination
   foreach($part in $rel.Split('/')){
    $destFile=Join-Path $destFile $part
    if((Test-Path -LiteralPath $destFile) -and ((Get-Item -LiteralPath $destFile -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw "Linked setup path: $rel"}
   }
   if($rel -ne '.vezquill-source.sha256' -and (Test-Path -LiteralPath $destFile)){
    $hash=Get-SourceHash $destFile
    if($hash -ne $owned[$rel] -and $hash -ne (Get-SourceHash $file.FullName)){throw "Local file changed: $rel. Back it up before resuming."}
   }
  }
  $installed | Add-Member -Force -NotePropertyName pendingRefresh -NotePropertyValue ([pscustomobject]@{hash=(Get-SourceHash $manifest);revision=$revision;digest=$expectedDigest})
  Save-VqRecord $record $installed
  foreach($file in $incoming){
   if($file.FullName -eq $manifest){continue}
   $destFile=Join-Path $destination $file.FullName.Substring($resolved.Length+1)
   [void][IO.Directory]::CreateDirectory((ConvertTo-LongPath (Split-Path -Parent $destFile)))
   $tempFile=Join-Path $work ([guid]::NewGuid().ToString('N'))
   [IO.File]::Copy((ConvertTo-LongPath $file.FullName),(ConvertTo-LongPath $tempFile))
   $destFile=ConvertTo-LongPath $destFile
   if([IO.File]::Exists($destFile)){[IO.File]::Replace($tempFile,$destFile,(Join-Path $work ([guid]::NewGuid().ToString('N'))))}else{[IO.File]::Move($tempFile,$destFile)}
  }
  Write-VqAtomic $oldManifest ([IO.File]::ReadAllBytes($manifest))
  $installed.PSObject.Properties.Remove('pendingRefresh')
  $nextReceipt=if($installed){$installed}else{$receipt}
  $nextReceipt | Add-Member -Force -NotePropertyName revision -NotePropertyValue $revision
  if($nextReceipt.PSObject.Properties['releaseDigest']){$nextReceipt.releaseDigest=$expectedDigest}else{$nextReceipt | Add-Member -NotePropertyName releaseDigest -NotePropertyValue $expectedDigest}
  $newManifestHash=Get-SourceHash (Join-Path $destination '.vezquill-source.sha256')
  if($nextReceipt.PSObject.Properties['sourceManifestHash']){$nextReceipt.sourceManifestHash=$newManifestHash}else{$nextReceipt | Add-Member -NotePropertyName sourceManifestHash -NotePropertyValue $newManifestHash}
  Save-VqRecord $record $nextReceipt
  Write-VqStep ([string][char]0x25C7) "Refreshed interrupted Vezquill source at $destination" '38;2;166;216;181'
 }else{
  $receipt | Add-Member -NotePropertyName sourceManifestHash -NotePropertyValue (Get-SourceHash $manifest)
  Save-VqRecord (Join-Path $resolved '.vezquill-install.json') $receipt
  if($preserveWorkspace){
   if($legacyBuild){
    foreach($item in @(Get-LegacyBuildItems $destination)){
     if($item.PSIsContainer){[IO.Directory]::Delete($item.FullName,$false)}
     else{Remove-Item -LiteralPath $item.FullName}
    }
   }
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
  Write-VqStep ([string][char]0x25C7) "Staged Vezquill source to $destination" '38;2;166;216;181'
 }
}finally{
 $resolved=(Resolve-Path -LiteralPath $work).Path
 if($resolved -ne $work -or -not ([IO.Path]::GetFileName($resolved)).StartsWith('.vq-')){throw 'Unexpected cleanup path'}
 Remove-SafeLongTree $resolved
}
Start-VezquillSetup
}finally{
 if($vqHadBanner){$env:VEZQUILL_BANNER_SHOWN=$vqPrevBanner}else{Remove-Item Env:VEZQUILL_BANNER_SHOWN -ErrorAction SilentlyContinue}
}

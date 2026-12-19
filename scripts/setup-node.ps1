param([Parameter(Mandatory=$true)][string]$Root)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
try {
 [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
} catch {
 [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
}
function Invoke-HttpsRequest {
 param([string]$Uri,[string]$OutFile,[int]$TimeoutMs=120000,[int]$MaxRedirects=5)
 $current=$Uri
 for($i=0; $i -le $MaxRedirects; $i++){
  $u=[uri]$current
  if($u.Scheme -ne 'https'){throw "Refusing non-HTTPS URL: $current"}
  $req=[System.Net.HttpWebRequest]::Create($u)
  $req.AllowAutoRedirect=$false
  $req.Timeout=$TimeoutMs
  $req.ReadWriteTimeout=$TimeoutMs
  $req.UserAgent='Vezquill-setup'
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
try {
 if(-not [Console]::IsOutputRedirected){ [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false) }
 if(-not [Console]::IsInputRedirected){ [Console]::InputEncoding=[Text.UTF8Encoding]::new($false) }
} catch {}
if([Environment]::OSVersion.Version.Build -ge 10586 -and -not [Console]::IsOutputRedirected -and -not $env:NO_COLOR -and (-not $env:TERM -or $env:TERM -eq 'dumb')){
 $env:TERM='xterm-256color'
}
function Test-VqColor { return (-not $env:NO_COLOR) -and (-not [Console]::IsOutputRedirected) }
function Write-VqHostStep([string]$Mark,[string]$Text,[string]$Color='38;2;255;180;94') {
 if(Test-VqColor){ Write-Host ("$([char]27)[${Color}m${Mark}$([char]27)[0m  $Text") }
 else { Write-Host "$Mark  $Text" }
}
function Write-VqRuntimeBanner {
 if($env:VEZQUILL_BANNER_SHOWN -eq '1'){
  Write-VqHostStep ([string][char]0x25C6) 'Private Node.js runtime'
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
 Write-VqHostStep ([string][char]0x25C6) 'Private Node.js runtime'
}
$Root=(Resolve-Path -LiteralPath $Root).Path
function Test-VerifiedNode([string]$InstallRoot,[switch]$ThrowOnBadOwner){
 $rec=Join-Path $InstallRoot '.vezquill-install.json'
 if(!(Test-Path -LiteralPath $rec)){return $null}
 $d=Get-Content -LiteralPath $rec -Raw | ConvertFrom-Json
 if($d.schema -ne 1 -or $d.root -ne $InstallRoot -or $d.id -notmatch '^[a-f0-9-]{36}$'){
  if($ThrowOnBadOwner){throw 'Invalid install record'}
  return $null
 }
 $o=$d.components | Where-Object id -eq 'node'
 if(-not $o){return $null}
 $exp=Join-Path $env:LOCALAPPDATA ('Vezquill/toolchains/'+$d.id+'/node')
 $ownerFile=Join-Path $exp '.vezquill-owner'
 if($o.path -ne $exp -or ((Get-Item -LiteralPath $exp -ErrorAction SilentlyContinue).Attributes -band [IO.FileAttributes]::ReparsePoint) -or !(Test-Path -LiteralPath $ownerFile) -or (Get-Content -LiteralPath $ownerFile -Raw) -ne $d.id){
  if($ThrowOnBadOwner){throw 'Private runtime ownership check failed'}
  return $null
 }
 if($o.status -eq 'removal-pending'){
  if($ThrowOnBadOwner){throw 'Private runtime removal is pending. Wait for the uninstaller to finish, then rerun setup.'}
  return $null
 }
 $ent=Join-Path $o.path 'runtime/node.exe'
 if(Test-Path -LiteralPath $ent){
  $v=(& $ent --version 2>$null)
  if($LASTEXITCODE -eq 0 -and [version]$v.TrimStart('v') -ge [version]'22.13.0'){return $ent}
 }
 if($ThrowOnBadOwner -and $o.status -ne 'installing'){throw 'Private runtime is incomplete. Remove it using setup --uninstall before reinstalling.'}
 return $null
}

$record=Join-Path $Root '.vezquill-install.json'
$data=$null
if(Test-Path -LiteralPath $record){$data=Get-Content -LiteralPath $record -Raw | ConvertFrom-Json}
$ownNode=Test-VerifiedNode $Root -ThrowOnBadOwner
if($ownNode){return $ownNode}

$existing=Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if($existing){$version=(& $existing.Source --version);if($LASTEXITCODE -eq 0 -and [version]$version.TrimStart('v') -ge [version]'22.13.0'){return $existing.Source}}

$stdCandidate=Join-Path $env:LOCALAPPDATA 'Vezquill\source'
if((Test-Path -LiteralPath $stdCandidate) -and ($stdCandidate -ne $Root)){
 $stdResolved=(Resolve-Path -LiteralPath $stdCandidate).Path
 if($stdResolved -ne $Root){
  $shared=Test-VerifiedNode $stdResolved
  if($shared){return $shared}
 }
}

Write-VqRuntimeBanner
Write-VqHostStep ([string][char]0x2502) 'Download a private Node.js runtime for Vezquill? Existing system Node and Git stay unchanged.' '2'
if((Read-Host 'Continue? [y/N]') -notmatch '^(y|yes)$'){throw 'Node.js 22.13+ is required.'}
if(-not $data){$data=[pscustomobject]@{schema=1;id=[guid]::NewGuid().ToString();root=$Root;components=@()}}
if($data.id -notmatch '^[a-f0-9-]{36}$'){throw 'Invalid installation ID'}
$base=Join-Path $env:LOCALAPPDATA ('Vezquill/toolchains/'+$data.id)
$target=Join-Path $base 'node'
$owned=$data.components | Where-Object id -eq 'node'
if(-not $owned){
 if(Test-Path -LiteralPath $target){throw 'An unrecognized private runtime folder already exists.'}
 New-Item -ItemType Directory -Path $target | Out-Null
 Set-Content -LiteralPath (Join-Path $base '.vezquill-root') -Value $Root -NoNewline
 Set-Content -LiteralPath (Join-Path $target '.vezquill-owner') -Value $data.id -NoNewline
 $data.components=@($data.components)+[pscustomobject]@{id='node';kind='directory';path=$target;status='installing'}
 $data | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $record -Encoding UTF8
}
$arch=if(($env:PROCESSOR_ARCHITECTURE+' '+$env:PROCESSOR_ARCHITEW6432) -match 'ARM64'){'arm64'}else{'x64'}
Write-VqHostStep ([string][char]0x25CB) 'Fetching Node.js v24.x checksums...' '2'
$sums=Invoke-HttpsRequest -Uri 'https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt'
$line=($sums -split "`n" | Where-Object {$_ -match ('node-v24[.][0-9.]+-win-'+$arch+'[.]zip$')} | Select-Object -First 1)
if(-not $line){throw 'Official Node archive was not found'}
$parts=$line.Trim() -split '\s+';$expected=$parts[0];$asset=$parts[1]
$archive=Join-Path $target 'node.zip'
Write-VqHostStep ([string][char]0x25CB) "Downloading $asset..." '2'
Invoke-HttpsRequest -Uri ('https://nodejs.org/dist/latest-v24.x/'+$asset) -OutFile $archive
Write-VqHostStep ([string][char]0x25CB) 'Verifying SHA-256 digest...' '2'
$stream=[IO.File]::OpenRead($archive)
$sha256=[Security.Cryptography.SHA256]::Create()
try {$digest=[BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}
finally {$stream.Dispose();$sha256.Dispose()}
if($digest -ne $expected){throw 'Node archive checksum mismatch'}
Write-VqHostStep ([string][char]0x25C7) 'SHA-256 verified' '38;2;166;216;181'
function ConvertTo-LongPath([string]$PathValue) {
 if ($PathValue.StartsWith('\\?\', [StringComparison]::Ordinal)) { return $PathValue }
 if ($PathValue.StartsWith('\\', [StringComparison]::Ordinal)) { return '\\?\UNC\' + $PathValue.Substring(2) }
 return '\\?\' + $PathValue
}
function Remove-SafeLongTree([string]$PathValue) {
 if (-not $PathValue) { return }
 $lp = ConvertTo-LongPath $PathValue
 if (Test-Path -LiteralPath $lp) {
  Remove-Item -LiteralPath $lp -Recurse -Force -ErrorAction SilentlyContinue
 }
 if (Test-Path -LiteralPath $lp) {
  $cmd = Join-Path ($env:SystemRoot) 'System32\cmd.exe'
  & $cmd /c rd /s /q "`"$lp`"" 2>$null | Out-Null
 }
}
Write-VqHostStep ([string][char]0x25CB) 'Extracting runtime...' '2'
$assetBase=($asset -replace '[.]zip$','')
$extract=Join-Path $target ('ex-'+([guid]::NewGuid().ToString('N').Substring(0,8)))
foreach($stale in (Get-ChildItem -LiteralPath $target -Directory -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'extract-*' -or $_.Name -like 'ex-*' })){
 if(-not ($stale.Attributes -band [IO.FileAttributes]::ReparsePoint)){ Remove-SafeLongTree $stale.FullName }
}
[void][IO.Directory]::CreateDirectory((ConvertTo-LongPath $extract))
$extractFull=([IO.Path]::GetFullPath($extract)).TrimEnd('\')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead($archive)
$extractCompleted=$false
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
  if($parts[0] -ne $assetBase){throw "Unexpected archive root entry: $($entry.FullName)"}
  if($parts.Count -eq 1){continue}
  $relParts=$parts[1..($parts.Count-1)]
  $dest=$extractFull+'\'+($relParts -join '\')
  if($isDir){
   [void][IO.Directory]::CreateDirectory((ConvertTo-LongPath $dest))
   continue
  }
  $parentDir=$extractFull
  if($relParts.Count -gt 1){ $parentDir=$extractFull+'\'+($relParts[0..($relParts.Count-2)] -join '\') }
  [void][IO.Directory]::CreateDirectory((ConvertTo-LongPath $parentDir))
  $inStream=$entry.Open()
  try{
   $outStream=[IO.File]::Open((ConvertTo-LongPath $dest),[IO.FileMode]::Create,[IO.FileAccess]::Write,[IO.FileShare]::None)
   try{ $inStream.CopyTo($outStream) } finally { $outStream.Dispose() }
  } finally {
   $inStream.Dispose()
  }
 }
 $extractCompleted=$true
}finally{
 $zip.Dispose()
 if(-not $extractCompleted){ Remove-SafeLongTree $extract }
}
$runtimeDir=Join-Path $target 'runtime'
if(-not (Test-Path -LiteralPath (ConvertTo-LongPath (Join-Path $extract 'node.exe')))){
 Remove-SafeLongTree $extract
 throw 'Extracted runtime is missing node.exe'
}
if(Test-Path -LiteralPath (ConvertTo-LongPath $runtimeDir)){ Remove-SafeLongTree $runtimeDir }
[IO.Directory]::Move($extract,$runtimeDir)
Remove-Item -LiteralPath $archive -Force -ErrorAction SilentlyContinue
($data.components | Where-Object id -eq 'node').status='installed'
$data | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $record -Encoding UTF8
Write-VqHostStep ([string][char]0x25C7) 'Private Node.js runtime ready' '38;2;166;216;181'
return (Join-Path $target 'runtime/node.exe')

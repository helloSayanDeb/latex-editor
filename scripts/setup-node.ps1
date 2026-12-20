param([Parameter(Mandatory=$true)][string]$Root)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
try {
 [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
} catch {
 [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
}
function Test-VqVersion($value){
 $parsed=$null
 return [version]::TryParse(([string]$value).TrimStart('v').Split('-')[0],[ref]$parsed) -and $parsed -ge [version]'22.13.0'
}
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
 param([string]$Uri,[string]$OutFile,[int]$TimeoutMs=120000,[int]$MaxRedirects=5)
 $offset=0
 if($OutFile -and [IO.File]::Exists($OutFile)){
  if([IO.File]::GetAttributes($OutFile) -band [IO.FileAttributes]::ReparsePoint){throw 'Refusing linked download.'}
  $offset=([IO.FileInfo]$OutFile).Length
 }
 $current=$Uri
 for($i=0; $i -le $MaxRedirects; $i++){
  $u=[uri]$current
  if($u.Scheme -ne 'https'){throw "Refusing non-HTTPS URL: $current"}
  $req=[System.Net.HttpWebRequest]::Create($u)
  if($offset -gt 0){$req.AddRange([long]$offset)}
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
     if($code -eq 416 -and $offset -gt 0){$r.Dispose();$offset=0;continue}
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
    if($status -eq 206){
     if($offset -le 0 -or $resp.Headers['Content-Range'] -notmatch "^bytes $offset-"){throw 'Unexpected Node byte range. Rerun setup.'}
     Write-Host "Resuming Node download at $offset bytes."
    }elseif($status -eq 200){$offset=0}else{throw "Unexpected Node response: $status"}
    $mode=if($offset){[IO.FileMode]::Append}else{[IO.FileMode]::Create}
    $fs=[IO.File]::Open($OutFile,$mode,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{
     $buffer=New-Object byte[] 65536
     $last=$offset
     while(($n=$stream.Read($buffer,0,$buffer.Length)) -gt 0){
      $fs.Write($buffer,0,$n)
      if($fs.Length-$last -ge 4MB){
       $last=$fs.Length
       Write-Host ("Node.js: {0:N1} MiB received" -f ($last/1MB))
      }
     }
     $fs.Flush($true)
     if($resp.ContentLength -ge 0 -and $fs.Length -ne $offset+$resp.ContentLength){throw 'Incomplete Node download.'}
    }finally{$fs.Dispose();$stream.Dispose()}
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
  if($LASTEXITCODE -eq 0 -and (Test-VqVersion $v)){return $ent}
 }
 if($ThrowOnBadOwner -and $o.status -ne 'installing'){throw 'Private runtime is incomplete. Remove it using setup --uninstall before reinstalling.'}
 return $null
}

$record=Join-Path $Root '.vezquill-install.json'
$data=$null
if(Test-Path -LiteralPath $record){$data=Get-Content -LiteralPath $record -Raw | ConvertFrom-Json}
$ownNode=Test-VerifiedNode $Root -ThrowOnBadOwner
if($ownNode){return $ownNode}

$candidates=@(Get-Command node.exe -All -CommandType Application -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -Unique)
if($candidates.Count -gt 1){Write-Host "Multiple Node installations detected. Checking PATH order for Node 22.13+ with npm."}
foreach($candidate in $candidates){
 try{
  $version=(& $candidate --version 2>$null)
  if($LASTEXITCODE -eq 0 -and (Test-VqVersion $version) -and (Test-Path -LiteralPath (Join-Path (Split-Path -Parent $candidate) 'node_modules/npm/bin/npm-cli.js'))){
   Write-Host "Using Node $version at $candidate"
   return $candidate
  }
 }catch{}
 Write-Host "Skipping $candidate (requires a working Node.js 22.13+ and npm)."
}
if(!$candidates.Count -and (Get-Command node.cmd -ErrorAction SilentlyContinue)){Write-Host 'Only a Node command wrapper was found. Setup requires node.exe with npm.'}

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
 Save-VqRecord $record $data
}
$arch=if(($env:PROCESSOR_ARCHITECTURE+' '+$env:PROCESSOR_ARCHITEW6432) -match 'ARM64'){'arm64'}else{'x64'}
Write-VqHostStep ([string][char]0x25CB) 'Fetching Node.js v24.x checksums...' '2'
$sums=Invoke-HttpsRequest -Uri 'https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt'
$line=($sums -split "`n" | ForEach-Object { $_.TrimEnd() } | Where-Object {$_ -match ('^[a-f0-9]{64}\s+node-v24\.\d+\.\d+-win-'+$arch+'[.]zip$')} | Select-Object -First 1)
if(-not $line){throw 'Official Node archive was not found'}
$parts=$line.Trim() -split '\s+';$expected=$parts[0];$asset=$parts[1]
$archive=Join-Path $target ('node-'+$expected+'.zip.part')
Write-VqHostStep ([string][char]0x25CB) "Downloading $asset..." '2'
if(!(Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected){
 try { Invoke-HttpsRequest -Uri ('https://nodejs.org/dist/latest-v24.x/'+$asset) -OutFile $archive }catch{throw "Node download interrupted. Check the connection and rerun setup to resume. $($_.Exception.Message)"}
}
Write-VqHostStep ([string][char]0x25CB) 'Verifying SHA-256 digest...' '2'
$stream=[IO.File]::OpenRead($archive)
$sha256=[Security.Cryptography.SHA256]::Create()
try {$digest=[BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}
finally {$stream.Dispose();$sha256.Dispose()}
if($digest -ne $expected){[IO.File]::Delete($archive); throw 'Node archive checksum mismatch. The damaged download was discarded. Rerun setup.'}
Write-VqHostStep ([string][char]0x25C7) 'SHA-256 verified' '38;2;166;216;181'
function ConvertTo-LongPath([string]$PathValue) {
 if ($PathValue.StartsWith('\\?\', [StringComparison]::Ordinal)) { return $PathValue }
 if ($PathValue.StartsWith('\\', [StringComparison]::Ordinal)) { return '\\?\UNC\' + $PathValue.Substring(2) }
 return '\\?\' + $PathValue
}
function Remove-SafeLongTree([string]$PathValue) {
 $full=[IO.Path]::GetFullPath($PathValue)
 if([IO.Path]::GetDirectoryName($full) -ne [IO.Path]::GetFullPath($target) -or [IO.Path]::GetFileName($full) -notmatch '^(runtime|ex-[a-f0-9]{8}|extract-[a-f0-9-]+)$'){throw 'Unexpected runtime cleanup path'}
 $lp=ConvertTo-LongPath $full
 if([IO.Directory]::Exists($lp)){
  if([IO.File]::GetAttributes($lp) -band [IO.FileAttributes]::ReparsePoint){throw 'Refusing linked runtime directory'}
  [IO.Directory]::Delete($lp,$true)
 }
}
Write-VqHostStep ([string][char]0x25CB) 'Extracting runtime...' '2'
$assetBase=($asset -replace '[.]zip$','')
$extract=Join-Path $target ('ex-'+([guid]::NewGuid().ToString('N').Substring(0,8)))
foreach($stale in (Get-ChildItem -LiteralPath $target -Directory -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(ex-[a-f0-9]{8}|extract-[a-f0-9-]+)$' })){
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
Save-VqRecord $record $data
Write-VqHostStep ([string][char]0x25C7) 'Private Node.js runtime ready' '38;2;166;216;181'
return (Join-Path $target 'runtime/node.exe')

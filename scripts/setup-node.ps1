param([Parameter(Mandatory=$true)][string]$Root)
$ErrorActionPreference='Stop'
$Root=(Resolve-Path -LiteralPath $Root).Path
function Test-VerifiedNode([string]$InstallRoot,[switch]$ThrowOnBadOwner){
 $rec=Join-Path $InstallRoot '.vezquill-install.json'
 if(!(Test-Path -LiteralPath $rec) -and (Test-Path -LiteralPath (Join-Path $InstallRoot '.lemmata-install.json'))){$rec=Join-Path $InstallRoot '.lemmata-install.json'}
 if(!(Test-Path -LiteralPath $rec)){return $null}
 $d=Get-Content -LiteralPath $rec -Raw | ConvertFrom-Json
 if($d.schema -ne 1 -or $d.root -ne $InstallRoot -or $d.id -notmatch '^[a-f0-9-]{36}$'){
  if($ThrowOnBadOwner){throw 'Invalid install record'}
  return $null
 }
 $o=$d.components | Where-Object id -eq 'node'
 if(-not $o){return $null}
 $exp=Join-Path $env:LOCALAPPDATA ('Vezquill/toolchains/'+$d.id+'/node')
 $leg=Join-Path $env:LOCALAPPDATA ('Lemmata/toolchains/'+$d.id)
 if(Test-Path -LiteralPath $leg){$exp=Join-Path $leg 'node'}
 $ownerFile=Join-Path $exp $(if(Test-Path -LiteralPath (Join-Path $exp '.vezquill-owner')){'.vezquill-owner'}else{'.lemmata-owner'})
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
if(!(Test-Path -LiteralPath $record) -and (Test-Path -LiteralPath (Join-Path $Root '.lemmata-install.json'))){$record=Join-Path $Root '.lemmata-install.json'}
$data=$null
if(Test-Path -LiteralPath $record){$data=Get-Content -LiteralPath $record -Raw | ConvertFrom-Json}
$ownNode=Test-VerifiedNode $Root -ThrowOnBadOwner
if($ownNode){return $ownNode}

$existing=Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if($existing){$version=(& $existing.Source --version);if($LASTEXITCODE -eq 0 -and [version]$version.TrimStart('v') -ge [version]'22.13.0'){return $existing.Source}}

foreach($stdCandidate in @((Join-Path $env:LOCALAPPDATA 'Vezquill\source'),(Join-Path $env:LOCALAPPDATA 'Lemmata\source'))){
 if((Test-Path -LiteralPath $stdCandidate) -and ($stdCandidate -ne $Root)){
  $stdResolved=(Resolve-Path -LiteralPath $stdCandidate).Path
  if($stdResolved -ne $Root){
   $shared=Test-VerifiedNode $stdResolved
   if($shared){return $shared}
  }
 }
}

Write-Host 'VEZQUILL / RUNTIME SETUP'
Write-Host 'Download a private Node.js runtime for Vezquill? Existing system Node and Git stay unchanged.'
if((Read-Host '[y/N]') -notmatch '^(y|yes)$'){throw 'Node.js 22.13+ is required.'}
if(-not $data){$data=[pscustomobject]@{schema=1;id=[guid]::NewGuid().ToString();root=$Root;components=@()}}
if($data.id -notmatch '^[a-f0-9-]{36}$'){throw 'Invalid installation ID'}
$base=Join-Path $env:LOCALAPPDATA ('Vezquill/toolchains/'+$data.id)
$legacy=Join-Path $env:LOCALAPPDATA ('Lemmata/toolchains/'+$data.id)
if(Test-Path -LiteralPath $legacy){$base=$legacy}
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
$sums=(Invoke-WebRequest -UseBasicParsing 'https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt').Content
$line=($sums -split "`n" | Where-Object {$_ -match ('node-v24[.][0-9.]+-win-'+$arch+'[.]zip$')} | Select-Object -First 1)
if(-not $line){throw 'Official Node archive was not found'}
$parts=$line.Trim() -split '\s+';$expected=$parts[0];$asset=$parts[1]
$archive=Join-Path $target 'node.zip'
Invoke-WebRequest -UseBasicParsing ('https://nodejs.org/dist/latest-v24.x/'+$asset) -OutFile $archive
$stream=[IO.File]::OpenRead($archive)
$sha256=[Security.Cryptography.SHA256]::Create()
try {$digest=[BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-','')}
finally {$stream.Dispose();$sha256.Dispose()}
if($digest -ne $expected){throw 'Node archive checksum mismatch'}
$extract=Join-Path $target ('extract-'+[guid]::NewGuid())
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($archive,$extract)
$source=Join-Path $extract ($asset -replace '[.]zip$','')
$resolved=(Resolve-Path -LiteralPath $source).Path
if(-not $resolved.StartsWith((Resolve-Path -LiteralPath $target).Path+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Runtime extraction escaped target'}
Move-Item -LiteralPath $resolved -Destination (Join-Path $target 'runtime')
Remove-Item -LiteralPath $archive -Force
Remove-Item -LiteralPath $extract -Recurse -Force
($data.components | Where-Object id -eq 'node').status='installed'
$data | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $record -Encoding UTF8
return (Join-Path $target 'runtime/node.exe')

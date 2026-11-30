$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$runtime=$null
$record=Join-Path $root '.lemmata-install.json'
if(Test-Path -LiteralPath $record){$data=Get-Content -LiteralPath $record -Raw | ConvertFrom-Json;if($data.schema -ne 1 -or $data.root -ne $root -or $data.id -notmatch '^[a-f0-9-]{36}$'){throw 'Invalid install record'};$component=$data.components | Where-Object id -eq 'node';if($component){$expected=Join-Path $env:LOCALAPPDATA ('Lemmata/toolchains/'+$data.id+'/node');if($component.path -ne $expected -or (Get-Item -LiteralPath $expected).Attributes -band [IO.FileAttributes]::ReparsePoint -or (Get-Content -LiteralPath (Join-Path $expected '.lemmata-owner') -Raw) -ne $data.id){throw 'Runtime ownership check failed'};$runtime=Join-Path $component.path 'runtime/node.exe'}}
if(-not $runtime -or -not(Test-Path -LiteralPath $runtime -PathType Leaf)){
 $runtime=$null
 $command=Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue
 if($command){$runtime=$command.Source}
}
if(-not $runtime){
 if(-not $data){Write-Host 'No recorded installation.';exit 0}
 if($args -contains '--list'){ConvertTo-Json -InputObject @($data.components) -Depth 8;exit 0}
 if(@($data.components | Where-Object id -ne 'node').Count -or $data.outputs -or $data.settings){
  throw 'A working Node runtime is required to restore the recorded application and compiler components. Rerun setup to repair the runtime.'
 }
 $files=@()
 if($data.sourceManifestHash){
  $manifest=Join-Path $root '.lemmata-source.sha256'
  if((Get-FileHash -LiteralPath $manifest).Hash -ne $data.sourceManifestHash){throw 'Source manifest changed.'}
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
    if((Get-FileHash -LiteralPath $file).Hash -ne $hash){throw "Modified source file: $file"}
    $files+=$file
   }
  }
 }
 Write-Host "Remove the interrupted installation from $root ($($files.Count) downloaded source files). Saved papers are kept."
 if((Read-Host 'Type REMOVE LEMMATA to confirm') -cne 'REMOVE LEMMATA'){exit 0}
 if($component){
  $target=[IO.Path]::GetFullPath($expected)
  for($part=$target;$part -ne $env:LOCALAPPDATA;$part=Split-Path -Parent $part){
   if(!$part -or ((Get-Item -LiteralPath $part -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Unexpected runtime location'}
  }
  if((Resolve-Path -LiteralPath $target).Path -ne $target){throw 'Unexpected runtime path'}
  Remove-Item -LiteralPath $target -Recurse -Force
 }
 foreach($file in $files){Remove-Item -LiteralPath $file -Force}
 if($data.sourceManifestHash){Remove-Item -LiteralPath $manifest}
 Remove-Item -LiteralPath $record
 Write-Host 'Removed recorded files from interrupted setup.'
 exit 0
}
$helperDir=$null
$helperExe=$null
try{
 if($component -and $runtime -eq (Join-Path $component.path 'runtime/node.exe') -and $args -notcontains '--list'){
  # Run the uninstaller outside the toolchain so it can remove Node synchronously.
  $helperDir=Join-Path ([IO.Path]::GetTempPath()) ('lemmata-uninstall-'+[guid]::NewGuid())
  [void](New-Item -ItemType Directory -Path $helperDir)
  $helperExe=Join-Path $helperDir 'node.exe'
  Copy-Item -LiteralPath $runtime -Destination $helperExe
  $runtime=$helperExe
 }
 & $runtime (Join-Path $PSScriptRoot 'uninstall-wizard.cjs') @args
 $result=$LASTEXITCODE
}finally{
 if($helperExe -and (Test-Path -LiteralPath $helperExe)){Remove-Item -LiteralPath $helperExe -Force}
 if($helperDir -and (Test-Path -LiteralPath $helperDir)){[IO.Directory]::Delete($helperDir,$false)}
}
exit $result

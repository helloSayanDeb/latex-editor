param([Parameter(Mandatory=$true)][string]$Root,[switch]$Remove)
$ErrorActionPreference='Stop'
$Root=(Resolve-Path -LiteralPath $Root).Path
$shell=New-Object -ComObject WScript.Shell
$launcher=Join-Path $Root 'Vezquill Setup.cmd'
$manifest=Join-Path $Root '.vezquill-shortcuts.json'
$record=@()
if(Test-Path -LiteralPath $manifest){
 $saved=Get-Content -Raw -LiteralPath $manifest | ConvertFrom-Json
 $record=@($saved)
}
foreach($place in @('DesktopDirectory','Programs')){
 $folder=[Environment]::GetFolderPath($place)
 if(!$folder){continue}
 $file=Join-Path $folder 'Vezquill.lnk'
 if(Test-Path -LiteralPath $file){
  if((Get-Item -LiteralPath $file -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){continue}
  $existing=$shell.CreateShortcut($file)
  if($existing.TargetPath -ne $launcher -or $existing.Arguments -ne '--run'){continue}
  # Old updates could lose the shortcut record. Require the full generated signature.
  if($record -notcontains $place){
   $icon=(Join-Path $Root 'public\vezquill.ico')+',0'
   if($existing.WorkingDirectory -ne $Root -or ($existing.IconLocation -replace ',\s*0$',',0') -ne $icon){continue}
   $record+=$place
  }
 }
 if($Remove){
  if($record -contains $place -and (Test-Path -LiteralPath $file)){Remove-Item -LiteralPath $file}
  continue
 }
 if($record -notcontains $place){$record+= $place}
 ConvertTo-Json -InputObject $record | Set-Content -LiteralPath $manifest
 $link=$shell.CreateShortcut($file)
 $link.TargetPath=$launcher
 $link.Arguments='--run'
 $link.WorkingDirectory=$Root
 $link.IconLocation=(Join-Path $Root 'public\vezquill.ico')+',0'
 $link.Save()
 Write-Host "Created $file"
}
if($Remove -and (Test-Path -LiteralPath $manifest)){Remove-Item -LiteralPath $manifest}

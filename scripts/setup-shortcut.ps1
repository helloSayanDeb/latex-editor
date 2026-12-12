param([Parameter(Mandatory=$true)][string]$Root,[switch]$Remove)
$ErrorActionPreference='Stop'
$Root=(Resolve-Path -LiteralPath $Root).Path
$shell=New-Object -ComObject WScript.Shell
$launcher=Join-Path $Root 'Vezquill Setup.cmd'
$manifest=Join-Path $Root '.vezquill-shortcuts.json'
if(!(Test-Path -LiteralPath $manifest) -and (Test-Path -LiteralPath (Join-Path $Root '.lemmata-shortcuts.json'))){$manifest=Join-Path $Root '.lemmata-shortcuts.json'}
$record=@()
if(Test-Path -LiteralPath $manifest){
 $saved=Get-Content -Raw -LiteralPath $manifest | ConvertFrom-Json
 $record=@($saved)
}
foreach($place in @('DesktopDirectory','Programs')){
 $folder=[Environment]::GetFolderPath($place)
 if(!$folder){continue}
 $legacy=Join-Path $folder 'Lemmata.lnk'
 if($record -contains $place -and (Test-Path -LiteralPath $legacy)){
  $old=$shell.CreateShortcut($legacy)
  if($old.TargetPath -eq (Join-Path $Root 'Lemmata Setup.cmd')){Remove-Item -LiteralPath $legacy}
 }
 $file=Join-Path $folder 'Vezquill.lnk'
 if(Test-Path -LiteralPath $file){
  $existing=$shell.CreateShortcut($file)
  if($existing.TargetPath -ne $launcher -or $record -notcontains $place){continue}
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

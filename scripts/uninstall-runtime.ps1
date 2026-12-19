param([Parameter(Mandatory=$true)][string]$Request)
$ErrorActionPreference='Stop'
try {
 $data=Get-Content -LiteralPath $Request -Raw | ConvertFrom-Json
 $waitPid=[int]$data.pid
 if($waitPid -gt 1 -and $waitPid -ne $PID){
  $proc=Get-Process -Id $waitPid -ErrorAction SilentlyContinue
  if($proc){
   $matchesProc=$true
   try{
    $cim=Get-CimInstance Win32_Process -Filter "ProcessId=$waitPid" -ErrorAction SilentlyContinue
    if(-not $cim -or $cim.CommandLine -notmatch 'node(\.exe)?'){ $matchesProc=$false }
    if($matchesProc -and $data.startedAt){
     $expectedStart=[datetime]::Parse([string]$data.startedAt).ToUniversalTime()
     $actualStart=$proc.StartTime.ToUniversalTime()
     if([math]::Abs(($actualStart - $expectedStart).TotalSeconds) -gt 120){ $matchesProc=$false }
    }
   }catch{ $matchesProc=$false }
   if($matchesProc){
    Wait-Process -Id $waitPid -Timeout 180 -ErrorAction SilentlyContinue
    if(Get-Process -Id $waitPid -ErrorAction SilentlyContinue){throw 'Runtime still running; removal cancelled'}
   }
  }
 }

 $record=Join-Path $data.root '.vezquill-install.json'
 $receipt=Get-Content -LiteralPath $record -Raw | ConvertFrom-Json
 if($receipt.root -ne $data.root -or $receipt.id -ne $data.id -or $data.id -notmatch '^[a-f0-9-]{36}$'){throw 'Installation identity mismatch'}
 $expected=Join-Path $env:LOCALAPPDATA ('Vezquill/toolchains/'+$data.id+'/node')
 if($data.target -ne $expected -or (Resolve-Path -LiteralPath $expected).Path -ne $expected){throw 'Unexpected removal target'}
 if((Get-Item -LiteralPath $expected).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Linked runtime root'}
 if((Get-Content -LiteralPath (Join-Path $expected '.vezquill-owner') -Raw) -ne $data.id){throw 'Ownership mismatch'}
 $component=$receipt.components | Where-Object id -eq 'node'
 if($component.path -ne $expected -or $component.status -ne 'removal-pending'){throw 'Runtime is not pending removal'}
 $lp=if($expected.StartsWith('\\?\',[StringComparison]::Ordinal)){$expected}elseif($expected.StartsWith('\\',[StringComparison]::Ordinal)){'\\?\UNC\'+$expected.Substring(2)}else{'\\?\'+$expected}
 Remove-Item -LiteralPath $lp -Recurse -Force -ErrorAction SilentlyContinue
 if(Test-Path -LiteralPath $lp){& (Join-Path $env:SystemRoot 'System32\cmd.exe') /c rd /s /q "`"$lp`"" 2>$null | Out-Null}
 if(Test-Path -LiteralPath $lp){throw 'Failed to remove runtime directory'}
 $receipt.components=@($receipt.components | Where-Object id -ne 'node')
 $receipt | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $record -Encoding UTF8
 Remove-Item -LiteralPath $Request -Force
 # Keep the empty helper directory; no recursive cleanup of a computed temp path.
} catch {
 $msg = ($_.Exception.Message -replace '[\r\n\t]+', ' ') -replace '[A-Za-z]:\\[^\s''"]+', '[path]'
 $msg = ($msg -replace '\/(?:Users|home|private|var|tmp|etc|usr|opt)\/[^\s''"]+', '[path]').Trim()
 if (-not $msg) { $msg = 'Runtime removal failed.' }
 Set-Content -LiteralPath ($Request+'.log') -Value $msg -Encoding UTF8
 exit 1
}

$ErrorActionPreference = 'Continue'; $home2 = "$env:LOCALAPPDATA\Programs\AudioForge"; $t = $env:RUNNER_TEMP
Invoke-WebRequest -Headers @{ Authorization = "Bearer $env:GH_TOKEN"; Accept = 'application/octet-stream' } -OutFile "$t\setup.exe" "https://api.github.com/repos/$env:GITHUB_REPOSITORY/releases/assets/$env:ASSET"; Get-Item "$t\setup.exe" | Select-Object Length
Get-MpComputerStatus | Select-Object AntivirusEnabled, RealTimeProtectionEnabled, BehaviorMonitorEnabled | Format-List; (Get-MpPreference).ExclusionPath
function Watch($name) { Start-Process pwsh -ArgumentList '-NoProfile', '-File', "$PSScriptRoot/watch.ps1", $home2, "$t\$name.txt" -PassThru -WindowStyle Hidden }
function Show($w, $name) { Start-Sleep 1; Stop-Process $w -Force; Write-Host "--- $name"; Get-Content "$t\$name.txt" }
function Setup($what) { $a = Get-Date; $p = Start-Process "$t\setup.exe" '/S' -PassThru; $p.WaitForExit(); Write-Host "$what alone took $(((Get-Date) - $a).TotalSeconds) s, code $($p.ExitCode)" }
$w = Watch 'one'; Start-Sleep 2; Setup 'Install'; Show $w 'one'
node "$PSScriptRoot/start.mjs" $home2 first
taskkill /IM AudioForge.exe; Start-Sleep 2; Get-Process AudioForge -ErrorAction SilentlyContinue | Format-Table Id, StartTime
node "$PSScriptRoot/start.mjs" $home2 second
$w = Watch 'two'; Start-Sleep 2; Setup 'Update'; Show $w 'two'
$w = Watch 'three'; Start-Sleep 1; node "$PSScriptRoot/start.mjs" $home2 'after the update'; Show $w 'three'
taskkill /IM AudioForge.exe; Start-Sleep 2; node "$PSScriptRoot/start.mjs" $home2 'once more'

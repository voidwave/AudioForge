# Installs AudioForge the way a person would, tries it, updates it and removes it. Only for a test machine: it uses the real folders of this user.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot; $setup = (Get-ChildItem "$root/dist/AudioForge-Setup-*.exe")[0].FullName; $home2 = "$env:LOCALAPPDATA\Programs\AudioForge"; $sounds = "$([Environment]::GetFolderPath('MyDocuments'))\AudioForge"; $pictures = "$root/dist/pictures"
New-Item -ItemType Directory -Force $pictures | Out-Null
function Say($t) { Write-Host "::notice title=Installer::$t" }
function Must($ok, $t) { if (-not $ok) { Write-Host "::error title=Installer::$t"; throw $t } }
function Picture($name) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [System.Windows.Forms.SystemInformation]::VirtualScreen; $m = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  try { [System.Drawing.Graphics]::FromImage($m).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $m.Save("$pictures/$name.png") } catch { Say "No picture: $_" }
}
function Await($what, $test) { for ($i = 0; $i -lt 240; $i++) { if (& $test) { return }; Start-Sleep -Milliseconds 500 }; Picture 'stuck'; Write-Host "::error title=Installer::Waited too long for $what"; throw "Waited too long for $what" }
function Press($p, $keys) { (New-Object -ComObject WScript.Shell).AppActivate($p.Id) | Out-Null; Start-Sleep 1; [System.Windows.Forms.SendKeys]::SendWait($keys) }
function Setup($what) { $t = Get-Date; $p = Start-Process $setup '/S' -PassThru -Wait; Must ($p.ExitCode -eq 0) "$what ended with $($p.ExitCode)"; Must (Test-Path "$home2\AudioForge.exe") "$what left no program"; Say "$what took $([int]((Get-Date) - $t).TotalSeconds) s" }

# By hand: Install, then Finish, which opens the app
$p = Start-Process $setup -PassThru; Start-Sleep 4; Picture 'setup'; Press $p '{ENTER}'; $t = Get-Date
Await 'the installer' { Test-Path "$([Environment]::GetFolderPath('Desktop'))\AudioForge.lnk" }; Say "Installing took $([int]((Get-Date) - $t).TotalSeconds) s"; Start-Sleep 2; Picture 'finish'; Press $p '{ENTER}'
Await 'the app to open by itself' { Get-Process AudioForge -ErrorAction SilentlyContinue | Where-Object MainWindowTitle }; Start-Sleep 3; Picture 'first-start'; Must $p.HasExited 'The installer is still open'
Get-Process AudioForge | Where-Object MainWindowTitle | ForEach-Object { $_.CloseMainWindow() | Out-Null }; Await 'the app to close' { -not (Get-Process AudioForge -ErrorAction SilentlyContinue) }
Must (Test-Path "$([Environment]::GetFolderPath('Programs'))\AudioForge.lnk") 'No Start menu entry'
Must (Test-Path "$([Environment]::GetFolderPath('Desktop'))\AudioForge.lnk") 'No desktop shortcut'
$v = (Get-Item "$home2\AudioForge.exe").VersionInfo; Say "$($v.FileDescription) $($v.ProductVersion), $([int]((Get-ChildItem $home2 -Recurse | Measure-Object Length -Sum).Sum / 1MB)) MB on disk"

node "$root/app/smoke.js" $home2 --real --stay; Must ($LASTEXITCODE -eq 0) 'The smoke test failed'
Start-Sleep 2; Picture 'app'

# The extension's own copy, on plain Node as in the Claude app
$ext = "$env:RUNNER_TEMP\extension"; Copy-Item "$home2\resources\AudioForge.mcpb" "$env:RUNNER_TEMP\e.zip"; Expand-Archive "$env:RUNNER_TEMP\e.zip" $ext -Force
$answer = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_sounds","arguments":{"search":"laser"}}}' | node "$ext\mcp\index.js"; Must ("$answer" -match 'laser_zap') "The extension answered: $answer"; Must ("$answer" -match 'Open in the app') 'The extension did not reach the app'; Say 'The extension works on plain Node and reaches the running app'

Setup 'Updating while the app is open'
$before = (Get-ChildItem $sounds -Filter *.json).Count; Must ($before -ge 21) 'The sounds are gone after the update'
node "$root/app/smoke.js" $home2 --real; Must ($LASTEXITCODE -eq 0) 'The smoke test failed after the update'

$moss = "$env:LOCALAPPDATA\AudioForge\AI"; Must (Test-Path "$moss\models\tiny.gguf") 'The stand-in for MOSS is not where the app keeps MOSS'
Copy-Item "$home2\Uninstall AudioForge.exe" "$env:RUNNER_TEMP\u.exe"; Set-Content "$home2\mine.txt" 'a file of the person'
$p = Start-Process "$env:RUNNER_TEMP\u.exe" "/S _?=$home2" -PassThru -Wait; Must ($p.ExitCode -eq 0) "Removing ended with $($p.ExitCode)"
$left = (Get-ChildItem $home2 -Recurse -File).Name -join ', '; Must ($left -eq 'mine.txt') "Left behind: $left"
Must (-not (Test-Path "$([Environment]::GetFolderPath('Programs'))\AudioForge.lnk")) 'The Start menu entry is still there'; Must (-not (Test-Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AudioForge')) 'It is still listed under Apps'
Must ((Get-ChildItem $sounds -Filter *.json).Count -eq $before) 'Removing the app touched the sounds'; Must (-not (Test-Path $moss)) "Removing the app left MOSS behind: $((Get-ChildItem $moss -Recurse -File -ErrorAction SilentlyContinue).Name -join ', ')"
Must ((Get-ChildItem "$sounds\.audioforge\media" -Filter *.wav).Count -ge 2) 'Removing the app took the sounds that MOSS made'; Say 'Removing took out every installed file and MOSS, and left the sounds, what MOSS made and a foreign file alone'

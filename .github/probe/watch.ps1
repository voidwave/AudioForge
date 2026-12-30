param($folder, $log); $was = ''; $t0 = Get-Date
while ($true) {
  $p = (Get-Process -Name AudioForge, setup, old, Un*, tasklist, taskkill, find, cmd, MsMpEng, explorer -ErrorAction SilentlyContinue | Sort-Object Name, Id | ForEach-Object { "$($_.Name):$($_.Id)$(if ($_.Name -in 'MsMpEng', 'setup', 'old') { "($([int]$_.CPU)s)" })" }) -join ' '
  $n = if (Test-Path $folder) { (Get-ChildItem $folder -Recurse -File -ErrorAction SilentlyContinue).Count } else { 0 }; $d = Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name='_Total'"; $line = "$n $p"
  if ($line -ne $was) { "$([math]::Round(((Get-Date) - $t0).TotalSeconds, 2)) [queue $($d.CurrentDiskQueueLength), $([int]($d.DiskBytesPersec / 1MB)) MB/s, busy $($d.PercentDiskTime)%] $line" | Out-File $log -Append; $was = $line }; Start-Sleep -Milliseconds 100
}

$ws = New-Object -ComObject WScript.Shell
$shortcut = $ws.CreateShortcut("C:\Users\Windows 11\Desktop\Roblox Player.lnk")
Write-Host "TargetPath: $($shortcut.TargetPath)"
Write-Host "WorkingDirectory: $($shortcut.WorkingDirectory)"
Write-Host "Arguments: $($shortcut.Arguments)"
# Compila patch_roblox.cpp con l'ambiente Visual Studio
$clExe = "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Tools\MSVC\14.38.33130\bin\Hostx64\x64\cl.exe"
$include = "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Tools\MSVC\14.38.33130\include;C:\Program Files (x86)\Windows Kits\10\Include\10.0.22621.0\ucrt;C:\Program Files (x86)\Windows Kits\10\Include\10.0.22621.0\um;C:\Program Files (x86)\Windows Kits\10\Include\10.0.22621.0\shared"
$lib = "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Tools\MSVC\14.38.33130\lib\x64;C:\Program Files (x86)\Windows Kits\10\Lib\10.0.22621.0\ucrt\x64;C:\Program Files (x86)\Windows Kits\10\Lib\10.0.22621.0\um\x64"
$src = "C:\Users\Windows 11\Desktop\zilkov executor\staging\patch_roblox.cpp"
$out = "C:\Users\Windows 11\Desktop\zilkov executor\staging\patch_roblox.exe"

$env:INCLUDE = $include
$env:LIB = $lib
$env:PATH = "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Tools\MSVC\14.38.33130\bin\Hostx64\x64;" + $env:PATH

& $clExe /O2 /Fe:"$out" "$src"
if ($LASTEXITCODE -eq 0) { Write-Host "Compilazione riuscita" -ForegroundColor Green } else { Write-Host "Compilazione fallita" -ForegroundColor Red }
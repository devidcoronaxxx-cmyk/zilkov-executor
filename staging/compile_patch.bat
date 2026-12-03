@echo off
call "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvars64.bat"
cl.exe /O2 /Fe:patch_roblox.exe patch_roblox.cpp
pause
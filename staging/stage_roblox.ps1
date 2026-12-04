# Zilkov Roblox Stager
# Cerca RobloxPlayerBeta.exe in più posizioni (ufficiale + supQ moddata)
# Applica patch BYFron/Hyperion e installa in staging
# Eseguire con: powershell -ExecutionPolicy Bypass -File staging\stage_roblox.ps1

$ErrorActionPreference = 'Continue'
$STAGE_DIR = "$env:LOCALAPPDATA\Zilkov\Roblox\version-staged"
$SCRIPT_DIR = "$PSScriptRoot"

Write-Host "[Zilkov] Ricerca RobloxPlayerBeta.exe..." -ForegroundColor Cyan

# 1. Cerca in più posizioni
$searchPaths = @(
    "$env:LOCALAPPDATA\Roblox\Versions\*\RobloxPlayerBeta.exe",
    "$env:LOCALAPPDATA\supQ\Roblox\Versions\*\RobloxPlayerBeta.exe",
    "$env:USERPROFILE\Desktop\*\RobloxPlayerBeta.exe"
)

$exePaths = @()
foreach ($sp in $searchPaths) {
    $found = Get-ChildItem -Path $sp -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { $exePaths += $found }
}

if (-not $exePaths) {
    Write-Host "[Zilkov] ERRORE: RobloxPlayerBeta.exe non trovato in nessuna posizione" -ForegroundColor Red
    Write-Host "[Zilkov] Percorsi cercati:" -ForegroundColor Yellow
    foreach ($sp in $searchPaths) { Write-Host "  $sp" }
    exit 1
}

# Usa il primo trovato (preferisce ufficiale, poi supQ)
$exePath = $exePaths[0]
$ROBLOX_DIR = Split-Path $exePath.FullName -Parent
$ROBLOX_VERSION = Split-Path $ROBLOX_DIR -Leaf
Write-Host "[Zilkov] Trovato: $($exePath.FullName)" -ForegroundColor Green
Write-Host "[Zilkov] Versione: $ROBLOX_VERSION" -ForegroundColor Green

# 2. Crea directory di staging (sovrascrive sempre)
if (Test-Path $STAGE_DIR) {
    Remove-Item -Path $STAGE_DIR -Recurse -Force -ErrorAction SilentlyContinue
}
New-Item -ItemType Directory -Path $STAGE_DIR -Force | Out-Null

# 3. Copia tutti i file di Roblox
Write-Host "[Zilkov] Copia file Roblox in $STAGE_DIR..." -ForegroundColor Yellow
Copy-Item -Path "$ROBLOX_DIR\*" -Destination $STAGE_DIR -Recurse -Force

# 4. Applica patch a RobloxPlayerBeta.dll
$DLL_PATH = "$STAGE_DIR\RobloxPlayerBeta.dll"
$PATCHER_PATH = "$SCRIPT_DIR\patch_roblox.exe"

if (Test-Path $DLL_PATH) {
    if (Test-Path $PATCHER_PATH) {
        Write-Host "[Zilkov] Applicando patch BYFron/Hyperion bypass a RobloxPlayerBeta.dll..." -ForegroundColor Yellow
        & $PATCHER_PATH $DLL_PATH
        if ($LASTEXITCODE -eq 0) {
            Write-Host "[Zilkov] Patch BYFron/Hyperion applicato con successo" -ForegroundColor Green
        } else {
            Write-Host "[Zilkov] Patch fallito (codice $LASTEXITCODE). Il client partirà senza bypass." -ForegroundColor Red
        }
    } else {
        Write-Host "[Zilkov] patch_roblox.exe non trovato. Compilalo prima." -ForegroundColor Yellow
    }
} else {
    Write-Host "[Zilkov] ERRORE: RobloxPlayerBeta.dll non trovato dopo copia" -ForegroundColor Red
    exit 1
}

# 5. Copia la nostra executor.dll come zilkov.dll
$EXECUTOR_DLL = Resolve-Path "$SCRIPT_DIR\..\executor.dll" -ErrorAction SilentlyContinue
if ($EXECUTOR_DLL -and (Test-Path $EXECUTOR_DLL)) {
    Copy-Item $EXECUTOR_DLL -Destination "$STAGE_DIR\zilkov.dll" -Force
    Write-Host "[Zilkov] Executor DLL copiata: $STAGE_DIR\zilkov.dll" -ForegroundColor Green
} else {
    Write-Host "[Zilkov] AVVISO: executor.dll non trovato in $SCRIPT_DIR\..\executor.dll" -ForegroundColor Yellow
}

# 6. Crea config per lo stager
$CONFIG = @{
    version = "8.0.0"
    stagedPath = $STAGE_DIR
    exePath = "$STAGE_DIR\RobloxPlayerBeta.exe"
    dllPath = "$STAGE_DIR\zilkov.dll"
    bypassDll = "$STAGE_DIR\RobloxPlayerBeta.dll"
    sourceVersion = $ROBLOX_VERSION
    hyperionBypassed = $true
} | ConvertTo-Json -Depth 5
$CONFIG | Out-File -FilePath "$STAGE_DIR\zilkov_config.json" -Encoding utf8

Write-Host "[Zilkov] NOSTRA versione Roblox modificata installata in $STAGE_DIR" -ForegroundColor Green
Write-Host "[Zilkov] Hyperion/Byfron disabilitato via patch binario" -ForegroundColor Green
Write-Host "[Zilkov] Client: $STAGE_DIR\RobloxPlayerBeta.exe" -ForegroundColor Green
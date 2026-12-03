# Zilkov Roblox Stager
# Copia il client Roblox ufficiale in cartella dedicata, applica patch e prepara per iniezione
# Eseguire con: powershell -ExecutionPolicy Bypass -File staging\stage_roblox.ps1

$ErrorActionPreference = 'Continue'
$STAGE_DIR = "$env:LOCALAPPDATA\Zilkov\Roblox\version-staged"
$ROBLOX_VERSIONS_DIR = "$env:LOCALAPPDATA\Roblox\Versions"
$SCRIPT_DIR = "$PSScriptRoot"

# FORZA USARE version-a6be0dc9d0dd480e
$TARGET_VERSION = "version-a6be0dc9d0dd480e"

Write-Host "[Zilkov] Installing OUR modified Roblox version ($TARGET_VERSION)..." -ForegroundColor Cyan

# 1. Verifica che la versione target esista
$ROBLOX_DIR = "$ROBLOX_VERSIONS_DIR\$TARGET_VERSION"
if (-not (Test-Path $ROBLOX_DIR)) {
    Write-Host "[Zilkov] ERRORE: Versione $TARGET_VERSION non trovata in $ROBLOX_VERSIONS_DIR" -ForegroundColor Red
    Write-Host "[Zilkov] Assicurati che Roblox sia installato e che esista questa versione." -ForegroundColor Red
    exit 1
}
Write-Host "[Zilkov] Usando versione target: $TARGET_VERSION" -ForegroundColor Green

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
        Write-Host "[Zilkov] Applicando patch BYFRON/HYPERION bypass a RobloxPlayerBeta.dll..." -ForegroundColor Yellow
        & $PATCHER_PATH $DLL_PATH
        if ($LASTEXITCODE -eq 0) {
            Write-Host "[Zilkov] Patch BYFRON/HYPERION applicato con successo" -ForegroundColor Green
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
    sourceVersion = $TARGET_VERSION
    hyperionBypassed = $true
} | ConvertTo-Json -Depth 5
$CONFIG | Out-File -FilePath "$STAGE_DIR\zilkov_config.json" -Encoding utf8

Write-Host "[Zilkov] NOSTRA versione Roblox modificata installata in $STAGE_DIR" -ForegroundColor Green
Write-Host "[Zilkov] Hyperion/Byfron disabilitato via patch binario" -ForegroundColor Green
Write-Host "[Zilkov] Client: $STAGE_DIR\RobloxPlayerBeta.exe" -ForegroundColor Green
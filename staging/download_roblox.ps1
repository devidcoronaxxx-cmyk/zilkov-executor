# Zilkov Roblox Client Stager
# Scarica il client Roblox ufficiale, lo stagia in una cartella dedicata
# e applica il patch binario per disabilitare i check Byfron/Hyperion.
# Eseguire con: powershell -ExecutionPolicy Bypass -File staging\download_roblox.ps1

$ErrorActionPreference = 'Stop'
$STAGE_DIR = "$env:LOCALAPPDATA\Zilkov\Roblox\version-staged"
$ROBLOX_INSTALLER_URL = "https://setup.rbxcdn.com/RobloxPlayerBeta.zip"  # URL ufficiale Roblox (da verificare)
$INSTALLER_PATH = "$env:TEMP\ZilkovRobloxInstaller.zip"

Write-Host "[Zilkov] Staging Roblox client in $STAGE_DIR" -ForegroundColor Cyan

# 1. Crea directory di staging
if (!(Test-Path $STAGE_DIR)) {
    New-Item -ItemType Directory -Path $STAGE_DIR -Force | Out-Null
}

# 2. Scarica l'installer Roblox ufficiale
if (!(Test-Path $INSTALLER_PATH)) {
    Write-Host "[Zilkov] Scaricamento client Roblox ufficiale..." -ForegroundColor Yellow
    try {
        Invoke-WebRequest -Uri $ROBLOX_INSTALLER_URL -OutFile $INSTALLER_PATH -TimeoutSec 120
        Write-Host "[Zilkov] Download completato: $INSTALLER_PATH" -ForegroundColor Green
    } catch {
        Write-Host "[Zilkov] Download fallito: $($_.Exception.Message)" -ForegroundColor Red
        Write-Host "[Zilkov] Inserisci manualmente l'installer Roblox in $INSTALLER_PATH" -ForegroundColor Yellow
        exit 1
    }
}

# 3. Estrai i file
Write-Host "[Zilkov] Estrazione file..." -ForegroundColor Yellow
Expand-Archive -Path $INSTALLER_PATH -DestinationPath $STAGE_DIR -Force

# 4. Applica patch a RobloxPlayerBeta.dll
$DLL_PATH = "$STAGE_DIR\RobloxPlayerBeta.dll"
if (Test-Path $DLL_PATH) {
    Write-Host "[Zilkov] Patching RobloxPlayerBeta.dll..." -ForegroundColor Yellow
    & "$PSScriptRoot\patch_roblox.exe" $DLL_PATH
    if ($LASTEXITCODE -eq 0) {
        Write-Host "[Zilkov] Patch applicato con successo" -ForegroundColor Green
    } else {
        Write-Host "[Zilkov] Patch fallito (codice $LASTEXITCODE). Il client partirà senza bypass." -ForegroundColor Red
    }
} else {
    Write-Host "[Zilkov] RobloxPlayerBeta.dll non trovato in $STAGE_DIR" -ForegroundColor Red
    exit 1
}

# 5. Copia la nostra executor.dll nella cartella staged
$EXECUTOR_DLL = "$PSScriptRoot\..\executor.dll"
$STAGED_EXECUTOR = "$STAGE_DIR\zilkov.dll"
if (Test-Path $EXECUTOR_DLL) {
    Copy-Item $EXECUTOR_DLL $STAGED_EXECUTOR -Force
    Write-Host "[Zilkov] Executor DLL copiata: $STAGED_EXECUTOR" -ForegroundColor Green
} else {
    Write-Host "[Zilkov] executor.dll non trovato. Compila prima il DLL." -ForegroundColor Red
}

# 6. Crea file di configurazione per lo stager
$CONFIG = @{
    version = "8.0.0"
    stagedPath = $STAGE_DIR
    exePath = "$STAGE_DIR\RobloxPlayerBeta.exe"
    dllPath = "$STAGE_DIR\zilkov.dll"
    bypassDll = "$STAGE_DIR\RobloxPlayerBeta.dll"
} | ConvertTo-Json -Depth 5
$CONFIG | Out-File -FilePath "$STAGE_DIR\zilkov_config.json" -Encoding utf8

Write-Host "[Zilkov] Staging completato. Avvia: $($CONFIG.exePath)" -ForegroundColor Green
Write-Host "[Zilkov] Poi usa l'app Zilkov per fare Attach e inject." -ForegroundColor Green
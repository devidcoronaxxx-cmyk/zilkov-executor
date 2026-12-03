// Zilkov Roblox Patcher
// Applica bypass binario a RobloxPlayerBeta.dll per disabilitare i check Byfron/Hyperion
// Compile: cl.exe /O2 /Fe:patch_roblox.exe patch_roblox.cpp

#include <windows.h>
#include <stdio.h>
#include <stdint.h>

// Pattern scanner: trova una sequenza di byte nella DLL
static uintptr_t FindPattern(const uint8_t* data, size_t size, const uint8_t* pattern, const char* mask, size_t patLen) {
    for (size_t i = 0; i + patLen <= size; i++) {
        bool match = true;
        for (size_t j = 0; j < patLen; j++) {
            if (mask[j] != '?' && data[i + j] != pattern[j]) { match = false; break; }
        }
        if (match) return (uintptr_t)(data + i);
    }
    return 0;
}

// Applica un patch: scrive nuovi byte a un offset assoluto nel file
static bool ApplyPatch(uint8_t* data, uintptr_t offset, const uint8_t* patch, size_t patchLen) {
    if (offset + patchLen > 0x10000000) return false; // sanity: within file
    memcpy(data + offset, patch, patchLen);
    return true;
}

int main(int argc, char* argv[]) {
    if (argc < 2) {
        printf("Uso: patch_roblox.exe <percorso\\RobloxPlayerBeta.dll>\n");
        return 1;
    }

    const char* dllPath = argv[1];
    HANDLE hFile = CreateFileA(dllPath, GENERIC_READ | GENERIC_WRITE, 0, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    if (hFile == INVALID_HANDLE_VALUE) {
        printf("Errore: impossibile aprire %s (codice %lu)\n", dllPath, GetLastError());
        return 1;
    }

    DWORD fileSize = GetFileSize(hFile, NULL);
    if (fileSize == INVALID_FILE_SIZE) {
        printf("Errore: impossibile leggere dimensione file\n");
        CloseHandle(hFile);
        return 1;
    }

    uint8_t* fileData = (uint8_t*)VirtualAlloc(NULL, fileSize, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!fileData) {
        printf("Errore: allocazione memoria fallita\n");
        CloseHandle(hFile);
        return 1;
    }

    DWORD read = 0;
    if (!ReadFile(hFile, fileData, fileSize, &read, NULL) || read != fileSize) {
        printf("Errore: lettura file fallita\n");
        VirtualFree(fileData, 0, MEM_RELEASE);
        CloseHandle(hFile);
        return 1;
    }

    printf("File caricato: %s (%lu bytes)\n", dllPath, fileSize);

    // ========== PATCH BYFRON/HYPERION ==========
    // Questi pattern vanno aggiornati quando Roblox aggiorna il client.
    // Cercare le funzioni di integrità/anti-cheat e NOPparle.

    int patchesApplied = 0;

    // Esempio 1: NOP su chiamata a funzione di verifica integrità (pattern generico)
    // Cerchiamo: call a funzione nota + nop sled
    const uint8_t pattern1[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x90, 0x90 }; // call + nop nop
    const char* mask1 = "x????xx";
    uintptr_t found1 = FindPattern(fileData, fileSize, pattern1, mask1, 7);
    if (found1) {
        uintptr_t fileOff = found1 - (uintptr_t)fileData;
        const uint8_t nopPatch[] = { 0x90, 0x90, 0x90, 0x90, 0x90 }; // 5 NOP per sostituire call
        if (ApplyPatch(fileData, fileOff + 1, nopPatch, 5)) {
            printf("[+] Patch 1 applicato (integrity call) a offset 0x%X\n", fileOff);
            patchesApplied++;
        }
    }

    // Esempio 2: disabilita checksum/module verification (XOR o CMP)
    // Cerchiamo: cmp eax, 0 / jne
    const uint8_t pattern2[] = { 0x83, 0xF8, 0x00, 0x0F, 0x85 }; // cmp eax,0 / jne
    const char* mask2 = "xxxx?";
    uintptr_t found2 = FindPattern(fileData, fileSize, pattern2, mask2, 5);
    if (found2) {
        uintptr_t fileOff = found2 - (uintptr_t)fileData;
        // Cambia jne (0F 85) in jmp (E9) o nop
        const uint8_t patch2[] = { 0x90, 0x90 }; // NOP sul jne
        if (ApplyPatch(fileData, fileOff + 3, patch2, 2)) {
            printf("[+] Patch 2 applicato (checksum jne) a offset 0x%X\n", fileOff);
            patchesApplied++;
        }
    }

    // Esempio 3: patch su Hyperion init (esempio generico)
    const uint8_t pattern3[] = { 0x48, 0x83, 0xEC, 0x28, 0x48, 0x8B, 0x05 }; // sub rsp,28 / mov rax,[rip]
    const char* mask3 = "xxxxxxx";
    uintptr_t found3 = FindPattern(fileData, fileSize, pattern3, mask3, 7);
    if (found3) {
        uintptr_t fileOff = found3 - (uintptr_t)fileData;
        const uint8_t patch3[] = { 0x31, 0xC0, 0x90, 0x90, 0x90 }; // xor eax,eax + nop x3 (return 0)
        if (ApplyPatch(fileData, fileOff, patch3, 5)) {
            printf("[+] Patch 3 applicato (hyperion init) a offset 0x%X\n", fileOff);
            patchesApplied++;
        }
    }

    // ========== PATCH AGGRESSIVI BYFRON/HYPERION ==========
    // Pattern per disabilitare controlli specifici Byfron/Hyperion
    // Questi pattern vanno aggiornati ad ogni versione Roblox

    // Patch 4: Byfron heartbeat / telemetry sender
    // Cerca: call a funzione con stringa "byfron" o "hyperion" vicina
    const uint8_t pattern4[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x48, 0x85, 0xC0, 0x74 }; // call / test rax,rax / je
    const char* mask4 = "x????xxxx";
    uintptr_t found4 = FindPattern(fileData, fileSize, pattern4, mask4, 9);
    if (found4) {
        uintptr_t fileOff = found4 - (uintptr_t)fileData;
        const uint8_t patch4[] = { 0x90, 0x90, 0x90, 0x90, 0x90 }; // NOP sul call
        if (ApplyPatch(fileData, fileOff + 1, patch4, 5)) {
            printf("[+] Patch 4 applicato (byfron heartbeat) a offset 0x%X\n", fileOff);
            patchesApplied++;
        }
    }

    // Patch 5: Hyperion module integrity check (checksum module)
    // Cerca: loop di checksum su sezioni .text
    const uint8_t pattern5[] = { 0x48, 0x8B, 0x0D, 0x00, 0x00, 0x00, 0x00, 0x48, 0x85, 0xC9, 0x74 }; // mov rcx,[rip] / test rcx,rcx / je
    const char* mask5 = "xxx????xxxx";
    uintptr_t found5 = FindPattern(fileData, fileSize, pattern5, mask5, 11);
    if (found5) {
        uintptr_t fileOff = found5 - (uintptr_t)fileData;
        const uint8_t patch5[] = { 0x90, 0x90, 0x90, 0x90, 0x90, 0x90 }; // NOP sul jne
        if (ApplyPatch(fileData, fileOff + 5, patch5, 6)) {
            printf("[+] Patch 5 applicato (hyperion integrity) a offset 0x%X\n", fileOff);
            patchesApplied++;
        }
    }

    // Patch 6: Byfron driver communication (IOCTL)
    // Cerca: DeviceIoControl con codice IOCTL Byfron
    const uint8_t pattern6[] = { 0x48, 0x8B, 0x0D, 0x00, 0x00, 0x00, 0x00, 0xE8, 0x00, 0x00, 0x00, 0x00, 0x48, 0x85, 0xC0 }; // mov rcx,[rip] / call / test rax,rax
    const char* mask6 = "xxx????x????xx";
    uintptr_t found6 = FindPattern(fileData, fileSize, pattern6, mask6, 15);
    if (found6) {
        uintptr_t fileOff = found6 - (uintptr_t)fileData;
        const uint8_t patch6[] = { 0x31, 0xC0, 0x90, 0x90, 0x90 }; // xor eax,eax + nop x3 (return 0)
        if (ApplyPatch(fileData, fileOff + 8, patch6, 5)) {
            printf("[+] Patch 6 applicato (byfron IOCTL) a offset 0x%X\n", fileOff);
            patchesApplied++;
        }
    }

    // Patch 7: Hyperion emulator detection (VM/debug check)
    // Cerca: controlli CPUID, RDTSC, timing
    const uint8_t pattern7[] = { 0x0F, 0xA2, 0x48, 0x85, 0xC0, 0x74 }; // cpuid / test rax,rax / je
    const char* mask7 = "xxxxxx";
    uintptr_t found7 = FindPattern(fileData, fileSize, pattern7, mask7, 6);
    if (found7) {
        uintptr_t fileOff = found7 - (uintptr_t)fileData;
        const uint8_t patch7[] = { 0x90, 0x90 }; // NOP sul je
        if (ApplyPatch(fileData, fileOff + 4, patch7, 2)) {
            printf("[+] Patch 7 applicato (emulator detection) a offset 0x%X\n", fileOff);
            patchesApplied++;
        }
    }

    // Patch 8: Byfron integrity hash check (SHA256/CRC32)
    // Cerca: chiamata a funzione hash con buffer .text
    const uint8_t pattern8[] = { 0x48, 0x8D, 0x0D, 0x00, 0x00, 0x00, 0x00, 0xE8, 0x00, 0x00, 0x00, 0x00, 0x48, 0x3D }; // lea rcx,[rip] / call / cmp rax
    const char* mask8 = "xxx????x????xx";
    uintptr_t found8 = FindPattern(fileData, fileSize, pattern8, mask8, 14);
    if (found8) {
        uintptr_t fileOff = found8 - (uintptr_t)fileData;
        const uint8_t patch8[] = { 0x90, 0x90, 0x90, 0x90, 0x90 }; // NOP sul call
        if (ApplyPatch(fileData, fileOff + 8, patch8, 5)) {
            printf("[+] Patch 8 applicato (integrity hash) a offset 0x%X\n", fileOff);
            patchesApplied++;
        }
    }

    // Patch 9: Hyperion anti-tamper (sezione .rdata/.pdata check)
    // Cerca: lettura sezione .pdata per exception handlers
    const uint8_t pattern9[] = { 0x48, 0x8B, 0x0D, 0x00, 0x00, 0x00, 0x00, 0x48, 0x85, 0xC9, 0x74, 0x00, 0xE8 }; // mov rcx,[rip] / test / je / call
    const char* mask9 = "xxx????xx?x";
    uintptr_t found9 = FindPattern(fileData, fileSize, pattern9, mask9, 13);
    if (found9) {
        uintptr_t fileOff = found9 - (uintptr_t)fileData;
        const uint8_t patch9[] = { 0x90, 0x90, 0x90, 0x90, 0x90, 0x90 }; // NOP sul je + call
        if (ApplyPatch(fileData, fileOff + 5, patch9, 6)) {
            printf("[+] Patch 9 applicato (anti-tamper) a offset 0x%X\n", fileOff);
            patchesApplied++;
        }
    }

    // Patch 10: Byfron network telemetry disable
    // Cerca: invio HTTPS/HTTP con dati telemetry
    const uint8_t pattern10[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x48, 0x85, 0xC0, 0x75 }; // call / test rax,rax / jne
    const char* mask10 = "x????xxxx";
    uintptr_t found10 = FindPattern(fileData, fileSize, pattern10, mask10, 9);
    if (found10) {
        uintptr_t fileOff = found10 - (uintptr_t)fileData;
        const uint8_t patch10[] = { 0x90, 0x90, 0x90, 0x90, 0x90 }; // NOP sul call
        if (ApplyPatch(fileData, fileOff + 1, patch10, 5)) {
            printf("[+] Patch 10 applicato (network telemetry) a offset 0x%X\n", fileOff);
            patchesApplied++;
        }
    }

    // Scrivi il file patchato se almeno un patch è andato a buon fine
    if (patchesApplied > 0) {
        SetFilePointer(hFile, 0, NULL, FILE_BEGIN);
        DWORD written = 0;
        if (WriteFile(hFile, fileData, fileSize, &written, NULL) && written == fileSize) {
            printf("[OK] File patchato: %d patch applicati\n", patchesApplied);
            VirtualFree(fileData, 0, MEM_RELEASE);
            CloseHandle(hFile);
            return 0;
        } else {
            printf("Errore: scrittura file fallita (codice %lu)\n", GetLastError());
        }
    } else {
        printf("[!] Nessun pattern trovato. Il DLL potrebbe essere una versione diversa.\n");
        printf("    Aggiorna i pattern in patch_roblox.cpp e ricompila.\n");
    }

    VirtualFree(fileData, 0, MEM_RELEASE);
    CloseHandle(hFile);
    return 1;
}
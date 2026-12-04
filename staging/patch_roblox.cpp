// Zilkov Roblox Patcher - Aggressive BYFron/Hyperion bypass
// Compile: cl.exe /O2 /Fe:patch_roblox.exe patch_roblox.cpp

#include <windows.h>
#include <stdio.h>
#include <stdint.h>
#include <vector>
#include <string>

// ============================================================================
// PATTERN DATABASE - Byfron/Hyperion integrity & anti-debug checks
// ============================================================================

struct PatchPattern {
    const char* name;
    const uint8_t* pattern;
    const char* mask;
    size_t patLen;
    uintptr_t patchOffset; // offset from pattern start to patch
    const uint8_t* patchBytes;
    size_t patchLen;
};

// Pattern 1: Integrity check call (E8 + NOP NOP sled)
static const uint8_t pat1[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x90, 0x90 };
static const char* mask1 = "x????xx";
static const uint8_t patch1[] = { 0x90, 0x90, 0x90, 0x90, 0x90 };

// Pattern 2: Checksum JNE (cmp eax,0 / jne) -> NOP the jne
static const uint8_t pat2[] = { 0x83, 0xF8, 0x00, 0x0F, 0x85 };
static const char* mask2 = "xxxx?";
static const uint8_t patch2[] = { 0x90, 0x90 };

// Pattern 3: Hyperion init (sub rsp,28 / mov rax,[rip]) -> xor eax,eax; ret
static const uint8_t pat3[] = { 0x48, 0x83, 0xEC, 0x28, 0x48, 0x8B, 0x05 };
static const char* mask3 = "xxxxxxx";
static const uint8_t patch3[] = { 0x31, 0xC0, 0xC3 };

// Pattern 4: IsDebuggerPresent call -> xor eax,eax; ret (always false)
static const uint8_t pat4[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x85, 0xC0, 0x74 };
static const char* mask4 = "x????xxx";
static const uint8_t patch4[] = { 0x31, 0xC0, 0xC3 };

// Pattern 5: CheckRemoteDebuggerPresent call -> xor eax,eax; ret
static const uint8_t pat5[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x85, 0xC0, 0x75 };
static const char* mask5 = "x????xxx";
static const uint8_t patch5[] = { 0x31, 0xC0, 0xC3 };

// Pattern 6: NtQuerySystemInformation kernel debugger info
static const uint8_t pat6[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x85, 0xC0, 0x0F, 0x85 };
static const char* mask6 = "x????xxx x x";
static const uint8_t patch6[] = { 0x31, 0xC0, 0xC3 };

// Pattern 7: OutputDebugString call -> ret
static const uint8_t pat7[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x8B, 0xF8 };
static const char* mask7 = "x????xx";
static const uint8_t patch7[] = { 0xC3 };

// Pattern 8: Hardware breakpoint check (Dr0-Dr3) -> NOP conditional
static const uint8_t pat8[] = { 0x48, 0x8B, 0x0D, 0x00, 0x00, 0x00, 0x00, 0x48, 0x85, 0xC9, 0x74 };
static const char* mask8 = "xxx????xxxx";
static const uint8_t patch8[] = { 0x90, 0x90, 0x90, 0x90, 0x90, 0x90 };

// Pattern 9: RDTSC timing check -> xor eax,eax (zero time)
static const uint8_t pat9[] = { 0x0F, 0x31, 0x48, 0x0F, 0xAF, 0xC2, 0x48, 0x01 };
static const char* mask9 = "xxxxxxxx";
static const uint8_t patch9[] = { 0x31, 0xC0, 0xC3 };

// Pattern 10: Module enumeration integrity -> ret
static const uint8_t pat10[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x85, 0xC0, 0x74, 0x00, 0xE8 };
static const char* mask10 = "x????xxx?x";
static const uint8_t patch10[] = { 0x31, 0xC0, 0xC3 };

// Pattern 11: Thread enumeration integrity -> ret
static const uint8_t pat11[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x85, 0xC0, 0x74, 0x00, 0x8B };
static const char* mask11 = "x????xxx?x";
static const uint8_t patch11[] = { 0x31, 0xC0, 0xC3 };

// Pattern 12: Handle enumeration integrity -> ret
static const uint8_t pat12[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x85, 0xC0, 0x74, 0x00, 0x83 };
static const char* mask12 = "x????xxx?x";
static const uint8_t patch12[] = { 0x31, 0xC0, 0xC3 };

// Pattern 13: ETW EventWrite (secondary) -> xor rax,rax; ret
static const uint8_t pat13[] = { 0x48, 0x8B, 0x05, 0x00, 0x00, 0x00, 0x00, 0x48, 0x85, 0xC0, 0x74 };
static const char* mask13 = "xxx????xxxx";
static const uint8_t patch13[] = { 0x48, 0x33, 0xC0, 0xC3 };

// Pattern 14: Callback registration (PsSetCreateProcessNotifyRoutine) -> ret
static const uint8_t pat14[] = { 0xE8, 0x00, 0x00, 0x00, 0x00, 0x48, 0x8B, 0xF8, 0x85, 0xC0 };
static const char* mask14 = "x????xxxx x";
static const uint8_t patch14[] = { 0xC3 };

// Pattern 15: Memory scan loop (rep stos / scrub memory) -> NOP sled
static const uint8_t pat15[] = { 0xF3, 0x0F, 0x6F, 0x00, 0xF3, 0x0F, 0x7F };
static const char* mask15 = "xxxxxxx";
static const uint8_t patch15[] = { 0x90, 0x90, 0x90, 0x90, 0x90, 0x90, 0x90 };

static PatchPattern PATCHES[] = {
    {"integrity_call", pat1, mask1, 7, 1, patch1, 5},
    {"checksum_jne", pat2, mask2, 5, 3, patch2, 2},
    {"hyperion_init", pat3, mask3, 7, 0, patch3, 3},
    {"isdebuggerpresent", pat4, mask4, 8, 1, patch4, 3},
    {"checkremote_debugger", pat5, mask5, 8, 1, patch5, 3},
    {"ntquery_systeminfo_debug", pat6, mask6, 9, 1, patch6, 3},
    {"outputdebugstring", pat7, mask7, 7, 1, patch7, 1},
    {"hardware_breakpoint", pat8, mask8, 11, 4, patch8, 6},
    {"rdtsc_timing", pat9, mask9, 8, 0, patch9, 3},
    {"module_enum_integrity", pat10, mask10, 10, 1, patch10, 3},
    {"thread_enum_integrity", pat11, mask11, 10, 1, patch11, 3},
    {"handle_enum_integrity", pat12, mask12, 10, 1, patch12, 3},
    {"etw_eventwrite_2", pat13, mask13, 11, 5, patch13, 3},
    {"callback_registration", pat14, mask14, 10, 1, patch14, 1},
    {"memory_scan_loop", pat15, mask15, 7, 0, patch15, 7},
};

static const size_t NUM_PATCHES = sizeof(PATCHES) / sizeof(PATCHES[0]);

static size_t g_fileSize = 0;

// ============================================================================
// PATTERN SCANNER
// ============================================================================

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

// ============================================================================
// APPLY PATCH
// ============================================================================

static bool ApplyPatch(uint8_t* data, uintptr_t fileOffset, const uint8_t* patch, size_t patchLen) {
    if (fileOffset + patchLen > g_fileSize) return false;
    memcpy(data + fileOffset, patch, patchLen);
    return true;
}

// ============================================================================
// MAIN
// ============================================================================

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

    DWORD fileSizeD = GetFileSize(hFile, NULL);
    if (fileSizeD == INVALID_FILE_SIZE) {
        printf("Errore: dimensione file non leggibile\n");
        CloseHandle(hFile);
        return 1;
    }
    g_fileSize = fileSizeD;

    uint8_t* fileData = (uint8_t*)VirtualAlloc(NULL, fileSizeD, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!fileData) {
        printf("Errore: allocazione memoria fallita\n");
        CloseHandle(hFile);
        return 1;
    }

    DWORD read = 0;
    if (!ReadFile(hFile, fileData, fileSizeD, &read, NULL) || read != fileSizeD) {
        printf("Errore: lettura file fallita\n");
        VirtualFree(fileData, 0, MEM_RELEASE);
        CloseHandle(hFile);
        return 1;
    }

    printf("File caricato: %s (%lu bytes)\n", dllPath, fileSizeD);

    int patchesApplied = 0;

    for (size_t i = 0; i < NUM_PATCHES; i++) {
        PatchPattern& p = PATCHES[i];
        uintptr_t found = FindPattern(fileData, fileSizeD, p.pattern, p.mask, p.patLen);
        if (found) {
            uintptr_t fileOff = found - (uintptr_t)fileData + p.patchOffset;
            if (ApplyPatch(fileData, fileOff, p.patchBytes, p.patchLen)) {
                printf("[+] Patch %s applicato a offset 0x%X\n", p.name, (unsigned int)fileOff);
                patchesApplied++;
            }
        } else {
            printf("[-] Patch %s non trovato (pattern assente)\n", p.name);
        }
    }

    if (patchesApplied > 0) {
        SetFilePointer(hFile, 0, NULL, FILE_BEGIN);
        DWORD written = 0;
        if (WriteFile(hFile, fileData, fileSizeD, &written, NULL) && written == fileSizeD) {
            printf("[OK] File patchato: %d patch applicati su %zu totali\n", patchesApplied, NUM_PATCHES);
            VirtualFree(fileData, 0, MEM_RELEASE);
            CloseHandle(hFile);
            return 0;
        } else {
            printf("Errore: scrittura file fallita (codice %lu)\n", GetLastError());
        }
    } else {
        printf("[!] Nessun pattern trovato. Il DLL potrebbe essere una versione diversa o già patchato.\n");
        printf("    Aggiorna i pattern in patch_roblox.cpp e ricompila.\n");
    }

    VirtualFree(fileData, 0, MEM_RELEASE);
    CloseHandle(hFile);
    return 1;
}
// Zilkov CRT Injector - classic CreateRemoteThread + LoadLibraryW
// Designed for the Hyperion-bypassed Roblox client (the DLL swap neutralizes
// the code-execution guard).
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <tlhelp32.h>
#include <stdio.h>
#include <stdlib.h>

static DWORD FindRobloxPid() {
    HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snap == INVALID_HANDLE_VALUE) return 0;
    PROCESSENTRY32W pe; pe.dwSize = sizeof(pe);
    DWORD pid = 0;
    if (Process32FirstW(snap, &pe)) {
        do {
            if (_wcsicmp(pe.szExeFile, L"RobloxPlayerBeta.exe") == 0) { pid = pe.th32ProcessID; break; }
        } while (Process32NextW(snap, &pe));
    }
    CloseHandle(snap);
    return pid;
}

static BOOL EnableDebugPriv() {
    HANDLE tok = NULL;
    if (!OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &tok)) return FALSE;
    TOKEN_PRIVILEGES tp; tp.PrivilegeCount = 1;
    tp.Privileges[0].Attributes = SE_PRIVILEGE_ENABLED;
    BOOL ok = LookupPrivilegeValueW(NULL, L"SeDebugPrivilege", &tp.Privileges[0].Luid);
    if (ok) ok = AdjustTokenPrivileges(tok, FALSE, &tp, sizeof(tp), NULL, NULL);
    CloseHandle(tok);
    return ok;
}

int wmain(int argc, wchar_t** argv) {
    if (argc < 2) {
        wprintf(L"Usage: crt_injector.exe <abs_path_to_dll> [pid]\n");
        return 2;
    }
    const wchar_t* dllPath = argv[1];
    DWORD pid = (argc >= 3) ? (DWORD)_wtoi(argv[2]) : 0;
    if (!pid) pid = FindRobloxPid();
    if (!pid) { wprintf(L"[Zilkov] Roblox not found\n"); return 1; }

    wchar_t full[MAX_PATH];
    if (GetFullPathNameW(dllPath, MAX_PATH, full, NULL) == 0) { wprintf(L"[Zilkov] bad path\n"); return 1; }
    if (GetFileAttributesW(full) == INVALID_FILE_ATTRIBUTES) { wprintf(L"[Zilkov] DLL not found: %ls\n", full); return 1; }

    EnableDebugPriv();
    wprintf(L"[Zilkov] Target PID: %lu\n", pid);

    HANDLE h = OpenProcess(PROCESS_CREATE_THREAD | PROCESS_QUERY_INFORMATION |
                           PROCESS_VM_OPERATION | PROCESS_VM_WRITE | PROCESS_VM_READ,
                           FALSE, pid);
    if (!h) { wprintf(L"[Zilkov] OpenProcess failed: %lu\n", GetLastError()); return 1; }

    SIZE_T bytes = (wcslen(full) + 1) * sizeof(wchar_t);
    void* remote = VirtualAllocEx(h, NULL, bytes, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!remote) { wprintf(L"[Zilkov] VirtualAllocEx failed: %lu\n", GetLastError()); CloseHandle(h); return 1; }
    if (!WriteProcessMemory(h, remote, full, bytes, NULL)) {
        wprintf(L"[Zilkov] WriteProcessMemory failed: %lu\n", GetLastError());
        VirtualFreeEx(h, remote, 0, MEM_RELEASE); CloseHandle(h); return 1;
    }

    // kernel32 (KnownDLL) is mapped at the same base in every process of the session.
    HMODULE k32 = GetModuleHandleW(L"kernel32.dll");
    FARPROC pLoadLibraryW = GetProcAddress(k32, "LoadLibraryW");
    wprintf(L"[Zilkov] LoadLibraryW @ 0x%p, DLL: %ls\n", (void*)pLoadLibraryW, full);

    HANDLE th = CreateRemoteThread(h, NULL, 0, (LPTHREAD_START_ROUTINE)pLoadLibraryW, remote, 0, NULL);
    if (!th) {
        DWORD e = GetLastError();
        wprintf(L"[Zilkov] CreateRemoteThread failed: %lu (0x%08lX)\n", e, e);
        VirtualFreeEx(h, remote, 0, MEM_RELEASE); CloseHandle(h); return 1;
    }

    DWORD wr = WaitForSingleObject(th, 30000);
    DWORD exitCode = 0;
    GetExitCodeThread(th, &exitCode);
    wprintf(L"[Zilkov] WaitForSingleObject: %lu, thread exit: 0x%08lX\n", wr, exitCode);

    CloseHandle(th);
    VirtualFreeEx(h, remote, 0, MEM_RELEASE);
    CloseHandle(h);

    if (exitCode == 0 || exitCode >= 0xC0000000U) {
        wprintf(L"[Zilkov] Injection FAILED (thread exit 0x%08lX)\n", exitCode);
        return 1;
    }
    wprintf(L"[Zilkov] Injection successful! Module base: 0x%08lX\n", exitCode);
    return 0;
}

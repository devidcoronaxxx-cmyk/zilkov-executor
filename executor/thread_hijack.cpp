// Thread Hijacking Implementation
// Hijacks an existing thread to execute code in target process

#include "thread_hijack.h"
#include <tlhelp32.h>
#include <vector>

namespace ThreadHijack {

    // Find a suitable thread - prefer non-main threads, avoid system threads
    static DWORD FindThreadInProcess(DWORD pid) {
        HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
        if (snap == INVALID_HANDLE_VALUE) return 0;
        
        THREADENTRY32 te = { sizeof(te) };
        std::vector<DWORD> candidates;
        
        if (Thread32First(snap, &te)) {
            do {
                if (te.th32OwnerProcessID == pid) {
                    // Skip thread 0 (invalid) and very low IDs
                    if (te.th32ThreadID > 4) {
                        candidates.push_back(te.th32ThreadID);
                    }
                }
            } while (Thread32Next(snap, &te));
        }
        CloseHandle(snap);
        
        if (candidates.empty()) return 0;
        
        // Prefer a thread that's not the main thread (usually lowest ID)
        // Return the second candidate if available, otherwise first
        return candidates.size() > 1 ? candidates[1] : candidates[0];
    }

    DWORD FindTargetThread(HANDLE hProcess, DWORD pid) {
        return FindThreadInProcess(pid);
    }

    // Suspend thread and get context
    static bool SuspendAndGetContext(HANDLE hProcess, DWORD threadId, CONTEXT* ctx) {
        HANDLE hThread = OpenThread(THREAD_GET_CONTEXT | THREAD_SET_CONTEXT | THREAD_SUSPEND_RESUME, FALSE, threadId);
        if (!hThread) return false;
        
        if (SuspendThread(hThread) == (DWORD)-1) {
            CloseHandle(hThread);
            return false;
        }
        
        ctx->ContextFlags = CONTEXT_FULL;
        bool ok = GetThreadContext(hThread, ctx);
        
        // Keep thread suspended - caller will resume after writing shellcode
        CloseHandle(hThread);
        return ok;
    }

    // Write shellcode to execute LoadLibrary or manual mapper entry
    static uintptr_t WriteShellcode(HANDLE hProcess, uintptr_t dllBase, uintptr_t entryPoint, bool isManualMap) {
        // Shellcode for manual map DllMain call or LoadLibrary
        // We'll write a small stub that calls the entry point
        
        BYTE shellcode[256] = {0};
        size_t scSize = 0;
        
        if (isManualMap) {
            // Call DllMain(hModule, DLL_PROCESS_ATTACH, nullptr)
            // x64: rcx = hModule, rdx = 1, r8 = 0, call entryPoint
            BYTE sc[] = {
                0x48, 0xB9, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,  // mov rcx, hModule
                0x48, 0xC7, 0xC2, 0x01, 0x00, 0x00, 0x00,                      // mov rdx, 1
                0x49, 0xC7, 0xC0, 0x00, 0x00, 0x00, 0x00,                      // mov r8, 0
                0x48, 0xB8, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,  // mov rax, entryPoint
                0xFF, 0xD0,                                                       // call rax
                0xC3                                                              // ret
            };
            *(uintptr_t*)(sc + 2) = dllBase;
            *(uintptr_t*)(sc + 22) = entryPoint;
            memcpy(shellcode, sc, sizeof(sc));
            scSize = sizeof(sc);
        } else {
            // LoadLibraryW(path) - path must be in memory
            // This is more complex - we'd need the path string in memory too
            // For now, manual map path is preferred
        }
        
        // Allocate executable memory
        uintptr_t addr = (uintptr_t)VirtualAllocEx(hProcess, nullptr, scSize, 
                                                    MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
        if (!addr) return 0;
        
        SIZE_T written;
        if (!WriteProcessMemory(hProcess, (LPVOID)addr, shellcode, scSize, &written) || written != scSize) {
            VirtualFreeEx(hProcess, (LPVOID)addr, 0, MEM_RELEASE);
            return 0;
        }
        
        return addr;
    }

    bool HijackThread(HANDLE hProcess, DWORD threadId, uintptr_t shellcodeAddr) {
        CONTEXT ctx = {0};
        ctx.ContextFlags = CONTEXT_FULL;
        
        HANDLE hThread = OpenThread(THREAD_GET_CONTEXT | THREAD_SET_CONTEXT | THREAD_SUSPEND_RESUME, FALSE, threadId);
        if (!hThread) return false;
        
        // Suspend thread
        if (SuspendThread(hThread) == (DWORD)-1) {
            CloseHandle(hThread);
            return false;
        }
        
        // Get current context
        if (!GetThreadContext(hThread, &ctx)) {
            ResumeThread(hThread);
            CloseHandle(hThread);
            return false;
        }
        
        // Save original RIP for potential restore
        uintptr_t originalRip = ctx.Rip;
        
        // Redirect RIP to shellcode
        ctx.Rip = (DWORD64)shellcodeAddr;
        ctx.ContextFlags = CONTEXT_CONTROL; // Only modify RIP
        
        if (!SetThreadContext(hThread, &ctx)) {
            ResumeThread(hThread);
            CloseHandle(hThread);
            return false;
        }
        
        // Resume thread - it will execute shellcode
        ResumeThread(hThread);
        CloseHandle(hThread);
        
        return true;
    }

    bool RestoreThread(HANDLE hProcess, DWORD threadId, CONTEXT* originalContext) {
        HANDLE hThread = OpenThread(THREAD_GET_CONTEXT | THREAD_SET_CONTEXT | THREAD_SUSPEND_RESUME, FALSE, threadId);
        if (!hThread) return false;
        
        if (SuspendThread(hThread) == (DWORD)-1) {
            CloseHandle(hThread);
            return false;
        }
        
        bool ok = SetThreadContext(hThread, originalContext);
        ResumeThread(hThread);
        CloseHandle(hThread);
        return ok;
    }

} // namespace ThreadHijack
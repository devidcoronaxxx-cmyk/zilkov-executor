// Thread Hijacking - complete implementation
// Hijacks an existing Roblox thread to execute DllMain without CreateRemoteThread

#include "thread_hijack.h"
#include <tlhelp32.h>
#include <vector>
#include <cstring>

namespace ThreadHijack {

    // Parameters block passed to shellcode (must be 16-byte aligned)
    struct HijackParams {
        uintptr_t hModule;      // DllMain hModule
        uintptr_t entryPoint;   // DllMain address
        uintptr_t origRip;      // Original thread RIP
        uintptr_t origRsp;      // Original thread RSP
    };

    // x64 shellcode:
    //   mov rcx, [rip + rel_hModule]     ; 7 bytes
    //   mov rdx, 1                       ; 7 bytes
    //   xor r8, r8                       ; 7 bytes
    //   mov rax, [rip + rel_entryPoint]  ; 7 bytes
    //   call rax                         ; 2 bytes  -> DllMain(hModule, DLL_PROCESS_ATTACH, 0)
    //   mov rax, [rip + rel_origRip]     ; 7 bytes
    //   mov rsp, [rip + rel_origRsp]     ; 7 bytes
    //   jmp rax                          ; 2 bytes  -> restore and continue original thread
    // Data follows: hModule, entryPoint, origRip, origRsp (32 bytes)
    static const BYTE shellcodePrefix[] = {
        0x48, 0x8B, 0x0D, 0x00, 0x00, 0x00, 0x00, // mov rcx, [rip + 0x00000000]
        0x48, 0xC7, 0xC2, 0x01, 0x00, 0x00, 0x00, // mov rdx, 1
        0x49, 0xC7, 0xC0, 0x00, 0x00, 0x00, 0x00, // xor r8, r8
        0x48, 0x8B, 0x05, 0x00, 0x00, 0x00, 0x00, // mov rax, [rip + 0x00000000]
        0xFF, 0xD0,                                  // call rax
        0x48, 0x8B, 0x05, 0x00, 0x00, 0x00, 0x00, // mov rax, [rip + 0x00000000]
        0x48, 0x8B, 0x25, 0x00, 0x00, 0x00, 0x00, // mov rsp, [rip + 0x00000000]
        0xFF, 0xE0                                   // jmp rax
    };

    static const size_t CODE_SIZE = sizeof(shellcodePrefix); // 56
    static const size_t DATA_SIZE = 4 * sizeof(uintptr_t);   // 32
    static const size_t TOTAL_SIZE = CODE_SIZE + DATA_SIZE;  // 88

    static const size_t OFF_HMODULE   = CODE_SIZE + 0;
    static const size_t OFF_ENTRYPT   = CODE_SIZE + 8;
    static const size_t OFF_ORIGRIP   = CODE_SIZE + 16;
    static const size_t OFF_ORIGRSP   = CODE_SIZE + 24;

    // RIP-relative displacement: disp = dataAddr - (instrAddr + instrLen)
    // instrLen for [rip + disp32] is 7
    static int32_t CalcRelDisp(size_t instrOffset, size_t dataOffset) {
        const size_t instrLen = 7;
        int64_t nextInstr = (int64_t)instrOffset + (int64_t)instrLen;
        int64_t disp = (int64_t)dataOffset - nextInstr;
        return (int32_t)disp;
    }

    DWORD FindThreadInProcess(DWORD pid) {
        HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
        if (snap == INVALID_HANDLE_VALUE) return 0;

        THREADENTRY32 te = { sizeof(te) };
        std::vector<DWORD> candidates;

        if (Thread32First(snap, &te)) {
            do {
                if (te.th32OwnerProcessID == pid && te.th32ThreadID > 4) {
                    candidates.push_back(te.th32ThreadID);
                }
            } while (Thread32Next(snap, &te));
        }
        CloseHandle(snap);

        if (candidates.empty()) return 0;
        return candidates.size() > 1 ? candidates[1] : candidates[0];
    }

    bool HijackThread(HANDLE hProcess, DWORD threadId, uintptr_t hModule, uintptr_t entryPoint, CONTEXT* outOriginalCtx) {
        HANDLE hThread = OpenThread(THREAD_GET_CONTEXT | THREAD_SET_CONTEXT | THREAD_SUSPEND_RESUME | THREAD_QUERY_INFORMATION, FALSE, threadId);
        if (!hThread) return false;

        CONTEXT ctx = {0};
        if (SuspendThread(hThread) == (DWORD)-1) {
            CloseHandle(hThread);
            return false;
        }
        ctx.ContextFlags = CONTEXT_FULL;
        if (!GetThreadContext(hThread, &ctx)) {
            ResumeThread(hThread);
            CloseHandle(hThread);
            return false;
        }

        if (outOriginalCtx) *outOriginalCtx = ctx;

        // Build shellcode + params buffer locally
        BYTE shellcode[TOTAL_SIZE] = {0};
        memcpy(shellcode, shellcodePrefix, CODE_SIZE);

        // Patch RIP-relative displacements
        int32_t disp = CalcRelDisp(3, OFF_HMODULE);
        memcpy(shellcode + 4, &disp, 4);

        disp = CalcRelDisp(11, OFF_ENTRYPT);
        memcpy(shellcode + 12, &disp, 4);

        disp = CalcRelDisp(19, OFF_ORIGRIP);
        memcpy(shellcode + 20, &disp, 4);

        disp = CalcRelDisp(27, OFF_ORIGRSP);
        memcpy(shellcode + 28, &disp, 4);

        // Fill params data
        HijackParams* params = (HijackParams*)(shellcode + CODE_SIZE);
        params->hModule = hModule;
        params->entryPoint = entryPoint;
        params->origRip = ctx.Rip;
        params->origRsp = ctx.Rsp;

        // Allocate RWX memory in target
        uintptr_t remoteAddr = (uintptr_t)VirtualAllocEx(hProcess, nullptr, TOTAL_SIZE, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
        if (!remoteAddr) {
            ResumeThread(hThread);
            CloseHandle(hThread);
            return false;
        }

        SIZE_T written;
        if (!WriteProcessMemory(hProcess, (LPVOID)remoteAddr, shellcode, TOTAL_SIZE, &written) || written != TOTAL_SIZE) {
            VirtualFreeEx(hProcess, (LPVOID)remoteAddr, 0, MEM_RELEASE);
            ResumeThread(hThread);
            CloseHandle(hThread);
            return false;
        }

        // Hijack thread RIP to point at shellcode
        ctx.Rip = (DWORD64)remoteAddr;
        ctx.ContextFlags = CONTEXT_CONTROL;
        if (!SetThreadContext(hThread, &ctx)) {
            VirtualFreeEx(hProcess, (LPVOID)remoteAddr, 0, MEM_RELEASE);
            ResumeThread(hThread);
            CloseHandle(hThread);
            return false;
        }

        ResumeThread(hThread);
        CloseHandle(hThread);
        return true;
    }

} // namespace ThreadHijack
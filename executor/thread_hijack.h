// Thread Hijacking Injection
// Injects by hijacking an existing thread in the target process

#pragma once
#include <windows.h>
#include <cstdint>

namespace ThreadHijack {

    // Find a suitable thread to hijack in target process
    // Returns thread ID, or 0 if none found
    DWORD FindTargetThread(HANDLE hProcess, DWORD pid);

    // Hijack a thread to execute shellcode
    // Returns true on success
    bool HijackThread(HANDLE hProcess, DWORD threadId, uintptr_t shellcodeAddr);

    // Restore hijacked thread (attempt)
    bool RestoreThread(HANDLE hProcess, DWORD threadId, CONTEXT* originalContext);

} // namespace ThreadHijack
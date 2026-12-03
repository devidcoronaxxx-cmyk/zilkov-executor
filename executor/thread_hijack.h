// Thread Hijacking Injection
// Hijacks an existing thread in the target process to execute DllMain

#pragma once
#include <windows.h>
#include <cstdint>

namespace ThreadHijack {

    // Find a suitable thread to hijack in target process
    DWORD FindTargetThread(DWORD pid);

    // Hijack a thread to call DllMain(hModule, DLL_PROCESS_ATTACH, 0)
    // Then restores the original thread context and resumes it.
    // outOriginalCtx receives the original thread context (RIP/RSP) if non-null.
    bool HijackThread(HANDLE hProcess, DWORD threadId, uintptr_t hModule, uintptr_t entryPoint, CONTEXT* outOriginalCtx = nullptr);

} // namespace ThreadHijack
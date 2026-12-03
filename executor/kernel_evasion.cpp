// Zilkov Executor - Kernel Evasion Stubs (User-Mode Wrappers)
// These functions are called from dllmain.cpp to invoke kernel evasion techniques
// where possible from user-mode, and document what requires kernel driver.

#ifndef _KERNEL_EVASION_IMPL_H
#define _KERNEL_EVASION_IMPL_H

#include <windows.h>
#include <winternl.h>
#include <intrin.h>
#include <cstdint>
#include <cstring>

#pragma intrinsic(__readgsqword)

// NTSTATUS definitions
#define STATUS_SUCCESS 0
#define STATUS_NOT_IMPLEMENTED 0xC0000002
#define STATUS_UNSUCCESSFUL 0xC0000001

// ============================================================================
// USER-MODE EVASION IMPLEMENTATIONS
// ============================================================================

// Spoof NtQuerySystemInformation for SystemProcessInformation (class 5)
// Filter out our process/threads/modules from the returned buffer
NTSTATUS SpoofSystemProcessInformation(PVOID Buffer, ULONG BufferLength) {
    // This is a user-mode hook - limited effectiveness
    // Real spoofing requires SSDT hook in kernel
    return STATUS_NOT_IMPLEMENTED;
}

// Hide thread from debugger (ThreadHideFromDebugger = 0x11)
NTSTATUS HideThreadFromDebugger(HANDLE ThreadHandle) {
    typedef NTSTATUS (NTAPI* NtSetInformationThread_t)(
        HANDLE, ULONG, PVOID, ULONG
    );
    
    static NtSetInformationThread_t pNtSetInformationThread = nullptr;
    if (!pNtSetInformationThread) {
        HMODULE ntdll = GetModuleHandleW(L"ntdll.dll");
        pNtSetInformationThread = (NtSetInformationThread_t)GetProcAddress(ntdll, "NtSetInformationThread");
    }
    
    if (pNtSetInformationThread) {
        return pNtSetInformationThread(ThreadHandle, 0x11, nullptr, 0);
    }
    return STATUS_UNSUCCESSFUL;
}

// Disable debugging for current process (ProcessDebugFlags = 0x1F)
NTSTATUS DisableProcessDebugging() {
    typedef NTSTATUS (NTAPI* NtSetInformationProcess_t)(
        HANDLE, ULONG, PVOID, ULONG
    );
    
    static NtSetInformationProcess_t pNtSetInformationProcess = nullptr;
    if (!pNtSetInformationProcess) {
        HMODULE ntdll = GetModuleHandleW(L"ntdll.dll");
        pNtSetInformationProcess = (NtSetInformationProcess_t)GetProcAddress(ntdll, "NtSetInformationProcess");
    }
    
    if (pNtSetInformationProcess) {
        ULONG debugFlags = 0x1; // Disable debugging
        return pNtSetInformationProcess(GetCurrentProcess(), 0x1F, &debugFlags, sizeof(debugFlags));
    }
    return STATUS_UNSUCCESSFUL;
}

// Clear PEB.BeingDebugged flag
VOID ClearPebBeingDebugged() {
    #ifdef _WIN64
    PPEB peb = (PPEB)__readgsqword(0x60);
    #else
    PPEB peb = (PPEB)__readfsdword(0x30);
    #endif
    if (peb) {
        *(BYTE*)((BYTE*)peb + 0x2) = 0; // BeingDebugged offset
    }
}

// Clear hardware debug registers (Dr0-Dr7)
VOID ClearDebugRegisters() {
    CONTEXT ctx = {0};
    ctx.ContextFlags = CONTEXT_DEBUG_REGISTERS;
    ctx.Dr0 = 0;
    ctx.Dr1 = 0;
    ctx.Dr2 = 0;
    ctx.Dr3 = 0;
    ctx.Dr6 = 0;
    ctx.Dr7 = 0;
    SetThreadContext(GetCurrentThread(), &ctx);
}

// Patch ETW EventWrite in ntdll.dll (user-mode)
VOID PatchEtwEventWrite() {
    HMODULE ntdll = GetModuleHandleW(L"ntdll.dll");
    if (!ntdll) return;
    
    FARPROC pEtwEventWrite = GetProcAddress(ntdll, "EtwEventWrite");
    if (!pEtwEventWrite) return;
    
    DWORD oldProtect;
    VirtualProtect(pEtwEventWrite, 16, PAGE_EXECUTE_READWRITE, &oldProtect);
    
    // xor eax, eax; ret (STATUS_SUCCESS)
    BYTE patch[] = { 0x48, 0x33, 0xC0, 0xC3 };
    memcpy(pEtwEventWrite, patch, sizeof(patch));
    
    VirtualProtect(pEtwEventWrite, 16, oldProtect, &oldProtect);
}

// Hide thread from debugger via NtSetInformationThread
VOID HideCurrentThreadFromDebugger() {
    HideThreadFromDebugger(GetCurrentThread());
}

// Disable process debugging via NtSetInformationProcess
VOID DisableCurrentProcessDebugging() {
    DisableProcessDebugging();
}

// Clear PEB BeingDebugged flag
VOID ClearCurrentPebBeingDebugged() {
    ClearPebBeingDebugged();
}

// Clear debug registers for current thread
VOID ClearCurrentDebugRegisters() {
    ClearDebugRegisters();
}

// Apply all user-mode evasion techniques
VOID ApplyUserModeEvasion() {
    PatchEtwEventWrite();
    HideCurrentThreadFromDebugger();
    DisableCurrentProcessDebugging();
    ClearCurrentPebBeingDebugged();
    ClearCurrentDebugRegisters();
}

// ============================================================================
// KERNEL DRIVER INTERFACE (if signed driver available)
// ============================================================================

#ifdef KERNEL_DRIVER_BUILD
// IOCTL codes for kernel driver communication
#define IOCTL_HIDE_PROCESS            CTL_CODE(FILE_DEVICE_UNKNOWN, 0x800, METHOD_BUFFERED, FILE_ANY_ACCESS)
#define IOCTL_HIDE_THREAD             CTL_CODE(FILE_DEVICE_UNKNOWN, 0x801, METHOD_BUFFERED, FILE_ANY_ACCESS)
#define IOCTL_HIDE_MODULE             CTL_CODE(FILE_DEVICE_UNKNOWN, 0x802, METHOD_BUFFERED, FILE_ANY_ACCESS)
#define IOCTL_HIDE_HANDLE             CTL_CODE(FILE_DEVICE_UNKNOWN, 0x803, METHOD_BUFFERED, FILE_ANY_ACCESS)
#define IOCTL_SPOOF_MEMORY            CTL_CODE(FILE_DEVICE_UNKNOWN, 0x804, METHOD_BUFFERED, FILE_ANY_ACCESS)
#define IOCTL_UNREGISTER_CALLBACKS    CTL_CODE(FILE_DEVICE_UNKNOWN, 0x805, METHOD_BUFFERED, FILE_ANY_ACCESS)
#define IOCTL_HIDE_VAD                CTL_CODE(FILE_DEVICE_UNKNOWN, 0x806, METHOD_BUFFERED, FILE_ANY_ACCESS)
#define IOCTL_DKOM_HIDE_PROCESS       CTL_CODE(FILE_DEVICE_UNKNOWN, 0x807, METHOD_BUFFERED, FILE_ANY_ACCESS)
#define IOCTL_UNREGISTER_CALLBACKS    CTL_CODE(FILE_DEVICE_UNKNOWN, 0x808, METHOD_BUFFERED, FILE_ANY_ACCESS)

// Device name for kernel driver communication
#define KERNEL_DRIVER_DEVICE L"\\Device\\ZilkovEvasion"
#define KERNEL_DRIVER_SYMLINK L"\\DosDevices\\ZilkovEvasion"

// Send IOCTL to kernel driver
NTSTATUS SendIoctlToDriver(ULONG IoctlCode, PVOID InputBuffer, ULONG InputLength, PVOID OutputBuffer, ULONG OutputLength) {
    HANDLE hDevice = CreateFileW(
        KERNEL_DRIVER_SYMLINK,
        GENERIC_READ | GENERIC_WRITE,
        0, NULL, OPEN_EXISTING, 0, NULL
    );
    
    if (hDevice == INVALID_HANDLE_VALUE) return STATUS_UNSUCCESSFUL;
    
    DWORD bytesReturned = 0;
    NTSTATUS status = NtDeviceIoControlFile(
        hDevice, NULL, NULL, NULL, NULL,
        IoctlCode, InputBuffer, InputLength, OutputBuffer, OutputLength
    );
    
    CloseHandle(hDevice);
    return status;
}
#endif // KERNEL_DRIVER_BUILD

// ============================================================================
// INITIALIZATION
// ============================================================================

VOID InitializeEvasionLayer() {
    // Apply all user-mode evasion techniques immediately
    ApplyUserModeEvasion();
    
    // Periodic re-application (some protections reset periodically)
    // Could be called from a timer thread
}

#endif // _KERNEL_EVASION_IMPL_H
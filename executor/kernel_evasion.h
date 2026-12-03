// Zilkov Executor - Kernel Evasion Header
// Defines interface for kernel-mode evasion techniques
// User-mode implementations in kernel_evasion.cpp

#ifndef _KERNEL_EVASION_H
#define _KERNEL_EVASION_H

#include <windows.h>
#include <winternl.h>
#include <cstdint>

// ============================================================================
// USER-MODE EVASION INTERFACE
// ============================================================================

VOID InitializeEvasionLayer();
VOID ApplyUserModeEvasion();
VOID PatchEtwEventWrite();
VOID HideCurrentThreadFromDebugger();
VOID DisableCurrentProcessDebugging();
VOID ClearCurrentPebBeingDebugged();
VOID ClearCurrentDebugRegisters();

// ============================================================================
// KERNEL-MODE INTERFACE (requires signed driver)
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

NTSTATUS SendIoctlToDriver(ULONG IoctlCode, PVOID InputBuffer, ULONG InputLength, PVOID OutputBuffer, ULONG OutputLength);

#endif // KERNEL_DRIVER_BUILD

// ============================================================================
// INITIALIZATION
// ============================================================================

VOID InitializeEvasionLayer();

#endif // _KERNEL_EVASION_H
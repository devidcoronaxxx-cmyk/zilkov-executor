// Zilkov Executor - BYOVD (Bring Your Own Vulnerable Driver) Loader
// Loads a vulnerable signed driver (e.g., cpuz147_x64.sys, winring0.sys, GLCKIO2.sys)
// Exploits its vulnerability to map our payload in kernel memory
// WARNING: Detected by Windows Defender / Hyperion in days. Use at your own risk.

#pragma once
#include <windows.h>
#include <winternl.h>
#include <cstdint>
#include <vector>
#include <string>

namespace BYOVD {

    // Supported vulnerable drivers
    enum class VulnDriver {
        CPUZ_147,           // cpuz147_x64.sys - MSR read/write, port I/O
        WINRING0,           // winring0.sys - MSR, port I/O, physical memory
        GLCKIO2,            // GLCKIO2.sys - Gigabyte - physical memory read/write
        DBUTIL_2_3,         // dbutil_2_3.sys - Dell - arbitrary read/write
        RTCore64,           // RTCore64.sys - Microstar - MSR, port I/O, physical memory
        ENERGY_DRIVER,      // energydrv.sys - ASUS - physical memory
        ASIO_DRIVER,        // asio.sys - ASIO - physical memory
        PHYSMEM_DRIVER      // physmem.sys - generic physical memory
    };

    // Driver info
    struct DriverInfo {
        VulnDriver type;
        const wchar_t* filename;
        const wchar_t* serviceName;
        const wchar_t* displayName;
        uint32_t ioctlCode;
        bool needsPhysicalMemory;
        bool needsMsrAccess;
        bool needsPortIO;
    };

    // Known vulnerable drivers database
    inline const DriverInfo VULN_DRIVERS[] = {
        { VulnDriver::CPUZ_147, L"cpuz147_x64.sys", L"cpuz147", L"CPU-Z Driver", 0x9C402580, false, true, false },
        { VulnDriver::WINRING0, L"winring0.sys", L"WinRing0_1_2_0", L"WinRing0", 0x9C406400, true, true, true },
        { VulnDriver::GLCKIO2, L"GLCKIO2.sys", L"GLCKIO2", L"GLCKIO2", 0x80102040, true, false, false },
        { VulnDriver::DBUTIL_2_3, L"dbutil_2_3.sys", L"DBUtil_2_3", L"Dell DBUtil", 0x9B0C1EC8, true, false, false },
        { VulnDriver::RTCore64, L"RTCore64.sys", L"RTCore64", L"RTCore64", 0x80102040, true, true, true },
        { VulnDriver::ENERGY_DRIVER, L"energydrv.sys", L"EnergyDrv", L"Energy Driver", 0x80102040, true, false, false },
        { VulnDriver::ASIO_DRIVER, L"asio.sys", L"AsIO", L"ASIO Driver", 0x80102040, true, false, false },
        { VulnDriver::PHYSMEM_DRIVER, L"physmem.sys", L"PhysMem", L"PhysMem", 0x80102040, true, false, false },
    };

    // Context for BYOVD operation
    struct BYOVDContext {
        HANDLE driverHandle = nullptr;
        SC_HANDLE scmHandle = nullptr;
        SC_HANDLE serviceHandle = nullptr;
        DriverInfo driverInfo;
        bool driverLoaded = false;
        bool serviceCreated = false;
        PVOID kernelBase = nullptr;
        PVOID payloadAddress = nullptr;
        SIZE_T payloadSize = 0;
    };

    // Initialize BYOVD context
    bool Initialize(BYOVDContext& ctx, VulnDriver driverType);

    // Load vulnerable driver (install service + start)
    bool LoadDriver(BYOVDContext& ctx, const std::wstring& driverPath);

    // Unload driver (stop service + delete)
    bool UnloadDriver(BYOVDContext& ctx);

    // Exploit vulnerability to achieve arbitrary kernel read/write
    // Returns true if exploit successful
    bool Exploit(BYOVDContext& ctx);

    // Kernel memory operations via exploited driver
    bool KernelRead(BYOVDContext& ctx, uintptr_t address, void* buffer, size_t size);
    bool KernelWrite(BYOVDContext& ctx, uintptr_t address, const void* buffer, size_t size);

    // Map payload in kernel memory via vulnerable driver
    // Returns kernel virtual address of mapped payload
    PVOID MapPayloadInKernel(BYOVDContext& ctx, const void* payload, size_t size);

    // Execute payload in kernel (via APC / thread hijack / syscall hook)
    bool ExecuteInKernel(BYOVDContext& ctx, PVOID payloadEntry, PVOID arg = nullptr);

    // Cleanup
    void Cleanup(BYOVDContext& ctx);

    // Check if driver is already loaded in system
    bool IsDriverLoaded(const std::wstring& serviceName);

    // Get driver object address via NtQuerySystemInformation
    PVOID GetDriverBaseAddress(const std::wstring& driverName);

    // Enable test signing mode (requires admin + reboot)
    bool EnableTestSigning();

    // Disable Driver Signature Enforcement (DSE) via vulnerable driver
    bool DisableDSE(BYOVDContext& ctx);

    // Hook kernel callback (PsSetCreateProcessNotifyRoutine, etc.)
    bool UnregisterKernelCallbacks(BYOVDContext& ctx);

    // Hide our process/threads via DKOM
    bool HideProcessDKOM(BYOVDContext& ctx, HANDLE pid);
    bool HideThreadDKOM(BYOVDContext& ctx, HANDLE tid);

    // Hide VAD entry for our allocation
    bool HideVAD(BYOVDContext& ctx, PVOID baseAddress, SIZE_T size);

    // Hook SSDT / IDT / MSR via vulnerable driver
    bool HookSSDT(BYOVDContext& ctx, ULONG syscallIndex, PVOID hookFunction, PVOID* originalFunction);
    bool HookIDT(BYOVDContext& ctx, UCHAR vector, PVOID hookFunction, PVOID* originalFunction);
    bool HookMSR(BYOVDContext& ctx, ULONG msr, PVOID hookFunction, PVOID* originalFunction);

    // Physical memory read/write via vulnerable driver
    bool ReadPhysicalMemory(BYOVDContext& ctx, uint64_t physicalAddress, void* buffer, size_t size);
    bool WritePhysicalMemory(BYOVDContext& ctx, uint64_t physicalAddress, const void* buffer, size_t size);

    // MSR read/write via vulnerable driver
    bool ReadMSR(BYOVDContext& ctx, ULONG msr, uint64_t* value);
    bool WriteMSR(BYOVDContext& ctx, ULONG msr, uint64_t value);

    // Port I/O via vulnerable driver
    bool ReadPort(BYOVDContext& ctx, USHORT port, ULONG* value, UCHAR size);
    bool WritePort(BYOVDContext& ctx, USHORT port, ULONG value, UCHAR size);

} // namespace BYOVD
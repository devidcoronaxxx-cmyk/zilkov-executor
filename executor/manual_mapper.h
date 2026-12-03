// Manual Mapper - loads a DLL without registering it in the PEB
// Returns the module base address in the target process, or 0 on failure

#pragma once
#include <windows.h>
#include <vector>
#include <cstdint>

namespace ManualMapper {

    // Load a DLL into target process via manual mapping
    // Returns base address in target process, or 0 on failure
    uintptr_t MapDll(HANDLE hProcess, const char* dllPath);

    // Check if a module is already manually mapped in target
    bool IsMapped(HANDLE hProcess, uintptr_t baseAddr);

    // Unmap a manually mapped DLL
    bool UnmapDll(HANDLE hProcess, uintptr_t baseAddr);

} // namespace ManualMapper
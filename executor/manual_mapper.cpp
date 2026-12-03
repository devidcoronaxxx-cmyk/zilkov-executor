// Manual Mapper Implementation
// Loads a DLL into target process without PEB registration

#include "manual_mapper.h"
#include <vector>
#include <string>
#include <cstring>

namespace ManualMapper {

    // Read entire file into memory
    static std::vector<uint8_t> ReadFile(const char* path) {
        std::vector<uint8_t> data;
        HANDLE hFile = CreateFileA(path, GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (hFile == INVALID_HANDLE_VALUE) return data;
        
        LARGE_INTEGER size;
        GetFileSizeEx(hFile, &size);
        data.resize((size_t)size.QuadPart);
        
        DWORD read = 0;
        ReadFile(hFile, data.data(), (DWORD)data.size(), &read, nullptr);
        CloseHandle(hFile);
        
        if (read != data.size()) data.clear();
        return data;
    }

    // Write memory to target process with error checking
    static bool WriteMem(HANDLE hProcess, uintptr_t addr, const void* data, size_t size) {
        SIZE_T written = 0;
        return WriteProcessMemory(hProcess, (LPVOID)addr, data, size, &written) && written == size;
    }

    // Read memory from target process
    static bool ReadMem(HANDLE hProcess, uintptr_t addr, void* data, size_t size) {
        SIZE_T read = 0;
        return ReadProcessMemory(hProcess, (LPCVOID)addr, data, size, &read) && read == size;
    }

    // Get module handle in target process (for import resolution)
    static uintptr_t GetRemoteModuleHandle(HANDLE hProcess, const char* moduleName) {
        // We'll use a simpler approach: get the module from our process and assume same base
        // This works for system DLLs (kernel32, ntdll, user32) which are at same base due to ASLR sync
        HMODULE hLocal = GetModuleHandleA(moduleName);
        return (uintptr_t)hLocal;
    }

    // Resolve import address in target process
    static uintptr_t ResolveImport(HANDLE hProcess, const char* dllName, const char* funcName) {
        uintptr_t hMod = GetRemoteModuleHandle(hProcess, dllName);
        if (!hMod) return 0;
        
        // GetProcAddress in local process - same offset in target for system DLLs
        FARPROC pLocal = GetProcAddress((HMODULE)hMod, funcName);
        if (!pLocal) return 0;
        
        uintptr_t offset = (uintptr_t)pLocal - hMod;
        return hMod + offset;
    }

    // Process relocations
    static bool ProcessRelocations(HANDLE hProcess, uintptr_t imageBase, uintptr_t delta, 
                                   const IMAGE_DATA_DIRECTORY& relocDir, const uint8_t* rawImage) {
        if (!relocDir.VirtualAddress || !relocDir.Size) return true;
        
        uintptr_t relocBase = imageBase + relocDir.VirtualAddress;
        IMAGE_BASE_RELOCATION* reloc = (IMAGE_BASE_RELOCATION*)(rawImage + relocDir.VirtualAddress);
        
        while ((uintptr_t)reloc < (uintptr_t)reloc + relocDir.Size) {
            if (!reloc->VirtualAddress || !reloc->SizeOfBlock) break;
            
            DWORD entryCount = (reloc->SizeOfBlock - sizeof(IMAGE_BASE_RELOCATION)) / sizeof(WORD);
            WORD* entries = (WORD*)((BYTE*)reloc + sizeof(IMAGE_BASE_RELOCATION));
            uintptr_t pageBase = imageBase + reloc->VirtualAddress;
            
            for (DWORD i = 0; i < entryCount; i++) {
                WORD entry = entries[i];
                WORD type = entry >> 12;
                WORD offset = entry & 0xFFF;
                
                if (type == IMAGE_REL_BASED_DIR64) {
                    uintptr_t* patchAddr = (uintptr_t*)(pageBase + offset);
                    uintptr_t value = 0;
                    if (!ReadMem(hProcess, (uintptr_t)patchAddr, &value, sizeof(uintptr_t))) return false;
                    value += delta;
                    if (!WriteMem(hProcess, (uintptr_t)patchAddr, &value, sizeof(uintptr_t))) return false;
                }
            }
            
            reloc = (IMAGE_BASE_RELOCATION*)((BYTE*)reloc + reloc->SizeOfBlock);
        }
        return true;
    }

    // Resolve imports
    static bool ResolveImports(HANDLE hProcess, uintptr_t imageBase, 
                               const IMAGE_DATA_DIRECTORY& importDir, const uint8_t* rawImage) {
        if (!importDir.VirtualAddress || !importDir.Size) return true;
        
        IMAGE_IMPORT_DESCRIPTOR* importDesc = (IMAGE_IMPORT_DESCRIPTOR*)(rawImage + importDir.VirtualAddress);
        
        while (importDesc->Name) {
            const char* dllName = (const char*)(rawImage + importDesc->Name);
            uintptr_t thunkRef = imageBase + importDesc->OriginalFirstThunk;
            uintptr_t thunkAddr = imageBase + importDesc->FirstThunk;
            
            if (!importDesc->OriginalFirstThunk) thunkRef = thunkAddr;
            
            IMAGE_THUNK_DATA64* thunkR = (IMAGE_THUNK_DATA64*)thunkRef;
            IMAGE_THUNK_DATA64* thunkA = (IMAGE_THUNK_DATA64*)thunkAddr;
            
            while (thunkR->u1.AddressOfData) {
                uintptr_t funcAddr = 0;
                
                if (thunkR->u1.Ordinal & IMAGE_ORDINAL_FLAG64) {
                    // Import by ordinal - not commonly used, skip
                } else {
                    IMAGE_IMPORT_BY_NAME* importByName = (IMAGE_IMPORT_BY_NAME*)(rawImage + thunkR->u1.AddressOfData);
                    funcAddr = ResolveImport(hProcess, dllName, (const char*)importByName->Name);
                }
                
                if (!funcAddr) return false;
                if (!WriteMem(hProcess, (uintptr_t)&thunkA->u1.Function, &funcAddr, sizeof(uintptr_t))) return false;
                
                thunkR++;
                thunkA++;
            }
            
            importDesc++;
        }
        return true;
    }

    // Call TLS callbacks
    static bool CallTlsCallbacks(HANDLE hProcess, uintptr_t imageBase, 
                                 const IMAGE_DATA_DIRECTORY& tlsDir, const uint8_t* rawImage) {
        if (!tlsDir.VirtualAddress || !tlsDir.Size) return true;
        
        IMAGE_TLS_DIRECTORY64* tls = (IMAGE_TLS_DIRECTORY64*)(rawImage + tlsDir.VirtualAddress);
        if (!tls->AddressOfCallBacks) return true;
        
        uintptr_t* callbacks = (uintptr_t*)(imageBase + (tls->AddressOfCallBacks - (uintptr_t)rawImage));
        
        for (int i = 0; callbacks[i]; i++) {
            // We can't easily call TLS callbacks from injector - they run in target context
            // For manual mapping, we typically skip TLS or handle via shellcode
        }
        return true;
    }

    // Execute DllMain in target process via shellcode
    static bool CallDllMain(HANDLE hProcess, uintptr_t imageBase, uintptr_t entryPoint) {
        // Shellcode to call DllMain(hModule, DLL_PROCESS_ATTACH, nullptr)
        // x64: rcx = hModule, rdx = dwReason, r8 = lpReserved
        // mov rcx, imageBase
        // mov rdx, 1 (DLL_PROCESS_ATTACH)
        // xor r8, r8
        // call entryPoint
        // ret
        
        BYTE shellcode[] = {
            0x48, 0xB9, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,  // mov rcx, imageBase
            0x48, 0xC7, 0xC2, 0x01, 0x00, 0x00, 0x00,                      // mov rdx, 1
            0x49, 0xC7, 0xC0, 0x00, 0x00, 0x00, 0x00,                      // mov r8, 0
            0x48, 0xB8, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,  // mov rax, entryPoint
            0xFF, 0xD0,                                                       // call rax
            0xC3                                                              // ret
        };
        
        *(uintptr_t*)(shellcode + 2) = imageBase;
        *(uintptr_t*)(shellcode + 22) = entryPoint;
        
        // Allocate executable memory for shellcode
        uintptr_t scAddr = (uintptr_t)VirtualAllocEx(hProcess, nullptr, sizeof(shellcode), 
                                                      MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
        if (!scAddr) return false;
        
        if (!WriteMem(hProcess, scAddr, shellcode, sizeof(shellcode))) {
            VirtualFreeEx(hProcess, (LPVOID)scAddr, 0, MEM_RELEASE);
            return false;
        }
        
        // Create remote thread to execute shellcode
        HANDLE hThread = CreateRemoteThread(hProcess, nullptr, 0, (LPTHREAD_START_ROUTINE)scAddr, nullptr, 0, nullptr);
        if (!hThread) {
            VirtualFreeEx(hProcess, (LPVOID)scAddr, 0, MEM_RELEASE);
            return false;
        }
        
        WaitForSingleObject(hThread, 5000);
        DWORD exitCode = 0;
        GetExitCodeThread(hThread, &exitCode);
        
        CloseHandle(hThread);
        VirtualFreeEx(hProcess, (LPVOID)scAddr, 0, MEM_RELEASE);
        
        return exitCode != 0; // DllMain returns TRUE on success
    }

    uintptr_t MapDll(HANDLE hProcess, const char* dllPath) {
        // 1. Read DLL file
        std::vector<uint8_t> rawImage = ReadFile(dllPath);
        if (rawImage.empty()) return 0;
        
        // 2. Parse PE headers
        IMAGE_DOS_HEADER* dos = (IMAGE_DOS_HEADER*)rawImage.data();
        if (dos->e_magic != IMAGE_DOS_SIGNATURE) return 0;
        
        IMAGE_NT_HEADERS64* nt = (IMAGE_NT_HEADERS64*)(rawImage.data() + dos->e_lfanew);
        if (nt->Signature != IMAGE_NT_SIGNATURE) return 0;
        if (nt->OptionalHeader.Magic != IMAGE_NT_OPTIONAL_HDR64_MAGIC) return 0;
        
        SIZE_T imageSize = nt->OptionalHeader.SizeOfImage;
        uintptr_t preferredBase = nt->OptionalHeader.ImageBase;
        
        // 3. Allocate memory in target process
        uintptr_t remoteBase = (uintptr_t)VirtualAllocEx(hProcess, (LPVOID)preferredBase, imageSize, 
                                                          MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
        if (!remoteBase) {
            // Try without preferred base
            remoteBase = (uintptr_t)VirtualAllocEx(hProcess, nullptr, imageSize, 
                                                    MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
            if (!remoteBase) return 0;
        }
        
        uintptr_t delta = remoteBase - preferredBase;
        
        // 4. Write headers
        SIZE_T headerSize = nt->OptionalHeader.SizeOfHeaders;
        if (!WriteMem(hProcess, remoteBase, rawImage.data(), headerSize)) {
            VirtualFreeEx(hProcess, (LPVOID)remoteBase, 0, MEM_RELEASE);
            return 0;
        }
        
        // 5. Write sections
        IMAGE_SECTION_HEADER* section = IMAGE_FIRST_SECTION(nt);
        for (WORD i = 0; i < nt->FileHeader.NumberOfSections; i++, section++) {
            if (section->SizeOfRawData > 0) {
                uintptr_t sectionAddr = remoteBase + section->VirtualAddress;
                if (!WriteMem(hProcess, sectionAddr, rawImage.data() + section->PointerToRawData, section->SizeOfRawData)) {
                    VirtualFreeEx(hProcess, (LPVOID)remoteBase, 0, MEM_RELEASE);
                    return 0;
                }
            }
        }
        
        // 6. Process relocations
        if (delta != 0) {
            if (!ProcessRelocations(hProcess, remoteBase, delta, nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_BASERELOC], rawImage.data())) {
                VirtualFreeEx(hProcess, (LPVOID)remoteBase, 0, MEM_RELEASE);
                return 0;
            }
        }
        
        // 7. Resolve imports
        if (!ResolveImports(hProcess, remoteBase, nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT], rawImage.data())) {
            VirtualFreeEx(hProcess, (LPVOID)remoteBase, 0, MEM_RELEASE);
            return 0;
        }
        
        // 8. Handle TLS (callbacks)
        CallTlsCallbacks(hProcess, remoteBase, nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_TLS], rawImage.data());
        
        // 9. Call DllMain
        uintptr_t entryPoint = remoteBase + nt->OptionalHeader.AddressOfEntryPoint;
        if (entryPoint) {
            if (!CallDllMain(hProcess, remoteBase, entryPoint)) {
                // DllMain failed - but we might still continue
            }
        }
        
        // 10. Set final section protections
        section = IMAGE_FIRST_SECTION(nt);
        for (WORD i = 0; i < nt->FileHeader.NumberOfSections; i++, section++) {
            DWORD protect = PAGE_READONLY;
            if (section->Characteristics & IMAGE_SCN_MEM_EXECUTE) protect = PAGE_EXECUTE_READ;
            if (section->Characteristics & IMAGE_SCN_MEM_WRITE) protect = PAGE_EXECUTE_READWRITE;
            if ((section->Characteristics & IMAGE_SCN_MEM_WRITE) && !(section->Characteristics & IMAGE_SCN_MEM_EXECUTE)) 
                protect = PAGE_READWRITE;
            
            DWORD oldProtect;
            VirtualProtectEx(hProcess, (LPVOID)(remoteBase + section->VirtualAddress), section->Misc.VirtualSize, protect, &oldProtect);
        }
        
        return remoteBase;
    }

    bool IsMapped(HANDLE hProcess, uintptr_t baseAddr) {
        MEMORY_BASIC_INFORMATION mbi;
        return VirtualQueryEx(hProcess, (LPCVOID)baseAddr, &mbi, sizeof(mbi)) == sizeof(mbi) && 
               mbi.State == MEM_COMMIT && mbi.Type == MEM_IMAGE;
    }

    bool UnmapDll(HANDLE hProcess, uintptr_t baseAddr) {
        // Call DllMain with DLL_PROCESS_DETACH first
        // For simplicity, just free the memory
        return VirtualFreeEx(hProcess, (LPVOID)baseAddr, 0, MEM_RELEASE);
    }

} // namespace ManualMapper
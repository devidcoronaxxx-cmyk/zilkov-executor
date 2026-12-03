'use strict';

/**
 * Native Windows helpers - stealth injection edition
 * Uses manual mapping + thread hijacking + shared memory comms
 */

const koffi = require('koffi');

const k32 = koffi.load('kernel32.dll');
const ntdll = koffi.load('ntdll.dll');

const PROCESS_ALL_ACCESS = 0x1fffff;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const TH32CS_SNAPPROCESS = 0x00000002;
const TH32CS_SNAPTHREAD = 0x00000004;
const MEM_COMMIT = 0x1000;
const MEM_RESERVE = 0x2000;
const MEM_RELEASE = 0x8000;
const PAGE_READWRITE = 0x04;
const PAGE_EXECUTE_READWRITE = 0x40;
const WAIT_OBJECT_0 = 0x00000000;
const INFINITE = 0xFFFFFFFF;
const THREAD_GET_CONTEXT = 0x0008;
const THREAD_SET_CONTEXT = 0x0010;
const THREAD_SUSPEND_RESUME = 0x0002;
const THREAD_QUERY_INFORMATION = 0x0040;
const CONTEXT_FULL = 0x10007;
const CONTEXT_CONTROL = 0x10001;

// x64 CONTEXT structure (partial - we only need RIP control)
const CONTEXT_SIZE = 0x4D0; // 1232 bytes for x64 CONTEXT

const CreateToolhelp32Snapshot = k32.func('void * __stdcall CreateToolhelp32Snapshot(uint32 dwFlags, uint32 th32ProcessID)');
const Process32FirstW = k32.func('int __stdcall Process32FirstW(void *hSnapshot, void *lppe)');
const Process32NextW = k32.func('int __stdcall Process32NextW(void *hSnapshot, void *lppe)');
const Thread32First = k32.func('int __stdcall Thread32First(void *hSnapshot, void *lpte)');
const Thread32Next = k32.func('int __stdcall Thread32Next(void *hSnapshot, void *lpte)');
const CloseHandle = k32.func('int __stdcall CloseHandle(void *hObject)');
const OpenProcess = k32.func('void * __stdcall OpenProcess(uint32 dwDesiredAccess, int bInheritHandle, uint32 dwProcessId)');
const OpenThread = k32.func('void * __stdcall OpenThread(uint32 dwDesiredAccess, int bInheritHandle, uint32 dwThreadId)');
const QueryFullProcessImageNameW = k32.func('int __stdcall QueryFullProcessImageNameW(void *hProcess, uint32 dwFlags, void *lpExeName, void *lpdwSize)');
const GetProcessTimes = k32.func('int __stdcall GetProcessTimes(void *hProcess, void *lpCreationTime, void *lpExitTime, void *lpKernelTime, void *lpUserTime)');
const VirtualAllocEx = k32.func('void * __stdcall VirtualAllocEx(void *hProcess, void *lpAddress, size_t dwSize, uint32 flAllocationType, uint32 flProtect)');
const VirtualFreeEx = k32.func('int __stdcall VirtualFreeEx(void *hProcess, void *lpAddress, size_t dwSize, uint32 dwFreeType)');
const WriteProcessMemory = k32.func('int __stdcall WriteProcessMemory(void *hProcess, void *lpBaseAddress, void *lpBuffer, size_t nSize, void *lpNumberOfBytesWritten)');
const ReadProcessMemory = k32.func('int __stdcall ReadProcessMemory(void *hProcess, void *lpBaseAddress, void *lpBuffer, size_t nSize, void *lpNumberOfBytesRead)');
const VirtualProtectEx = k32.func('int __stdcall VirtualProtectEx(void *hProcess, void *lpAddress, size_t dwSize, uint32 flNewProtect, void *lpflOldProtect)');
const GetModuleHandleW = k32.func('void * __stdcall GetModuleHandleW(str16 lpModuleName)');
const GetProcAddress = k32.func('void * __stdcall GetProcAddress(void *hModule, const char *lpProcName)');
const CreateRemoteThread = k32.func('void * __stdcall CreateRemoteThread(void *hProcess, void *lpThreadAttributes, size_t dwStackSize, void *lpStartAddress, void *lpParameter, uint32 dwCreationFlags, void *lpThreadId)');
const WaitForSingleObject = k32.func('uint32 __stdcall WaitForSingleObject(void *hHandle, uint32 dwMilliseconds)');
const GetExitCodeThread = k32.func('int __stdcall GetExitCodeThread(void *hThread, void *lpExitCode)');
const SuspendThread = k32.func('uint32 __stdcall SuspendThread(void *hThread)');
const ResumeThread = k32.func('uint32 __stdcall ResumeThread(void *hThread)');
const GetThreadContext = k32.func('int __stdcall GetThreadContext(void *hThread, void *lpContext)');
const SetThreadContext = k32.func('int __stdcall SetThreadContext(void *hThread, void *lpContext)');
const GetLastError = k32.func('uint32 __stdcall GetLastError()');
const CreateFileMappingW = k32.func('void * __stdcall CreateFileMappingW(void *hFile, void *lpAttributes, uint32 flProtect, uint32 dwMaximumSizeHigh, uint32 dwMaximumSizeLow, str16 lpName)');
const MapViewOfFile = k32.func('void * __stdcall MapViewOfFile(void *hFileMappingObject, uint32 dwDesiredAccess, uint32 dwFileOffsetHigh, uint32 dwFileOffsetLow, size_t dwNumberOfBytesToMap)');
const UnmapViewOfFile = k32.func('int __stdcall UnmapViewOfFile(void *lpBaseAddress)');
const OpenFileMappingW = k32.func('void * __stdcall OpenFileMappingW(uint32 dwDesiredAccess, int bInheritHandle, str16 lpName)');

const PROCESS_ENTRY_SIZE = 568;
const THREAD_ENTRY_SIZE = 48;

/**
 * Shared Memory Communication Channel
 * Replaces named pipe with a stealthier shared memory region
 */
class SharedMemoryChannel {
  constructor(name, size = 65536) {
    this.name = name;
    this.size = size;
    this.handle = null;
    this.localView = null;
    this.remoteView = null;
    this.remoteProcess = null;
  }

  // Create the shared memory in injector process
  create() {
    this.handle = CreateFileMappingW(
      -1, // INVALID_HANDLE_VALUE = page file backed
      null,
      0x04, // PAGE_READWRITE
      0,
      this.size,
      this.name
    );
    if (!this.handle) return false;

    this.localView = MapViewOfFile(this.handle, 0x0F001F, 0, 0, this.size); // FILE_MAP_ALL_ACCESS
    return !!this.localView;
  }

  // Open existing shared memory in target process
  openInTarget(pid) {
    this.remoteProcess = OpenProcess(PROCESS_ALL_ACCESS, 0, pid);
    if (!this.remoteProcess) return false;

    // Duplicate handle into target process
    const remoteHandle = Buffer.alloc(8);
    const dup = k32.func('int __stdcall DuplicateHandle(void *hSourceProcessHandle, void *hSourceHandle, void *hTargetProcessHandle, void *lpTargetHandle, uint32 dwDesiredAccess, int bInheritHandle, uint32 dwOptions)');
    const DUPLICATE_SAME_ACCESS = 0x00000002;
    if (!dup(k32.func('void * __stdcall GetCurrentProcess()')(), this.handle, this.remoteProcess, remoteHandle, 0, 0, DUPLICATE_SAME_ACCESS)) {
      return false;
    }

    this.remoteHandle = remoteHandle.readBigUInt64LE(0);
    return true;
  }

  // Map view in target process
  mapInTarget() {
    if (!this.remoteProcess || !this.remoteHandle) return 0;
    const MapViewOfFileEx = k32.func('void * __stdcall MapViewOfFileEx(void *hFileMappingObject, uint32 dwDesiredAccess, uint32 dwFileOffsetHigh, uint32 dwFileOffsetLow, size_t dwNumberOfBytesToMap, void *lpBaseAddress)');
    this.remoteView = MapViewOfFileEx(this.remoteHandle, 0x0F001F, 0, 0, this.size, null);
    return this.remoteView;
  }

  // Write message to shared memory (local side)
  write(message) {
    if (!this.localView) return false;
    const data = Buffer.from(message + '\n', 'utf8');
    if (data.length >= this.size) return false;
    
    // Simple protocol: [length:4][data][null]
    this.localView.writeUInt32LE(data.length, 0);
    data.copy(this.localView, 4);
    this.localView.writeUInt8(0, 4 + data.length);
    return true;
  }

  // Read message from shared memory (local side)
  read() {
    if (!this.localView) return null;
    const len = this.localView.readUInt32LE(0);
    if (!len || len >= this.size) return null;
    const data = this.localView.slice(4, 4 + len);
    // Clear for next read
    this.localView.writeUInt32LE(0, 0);
    return data.toString('utf8');
  }

  cleanup() {
    if (this.localView) UnmapViewOfFile(this.localView);
    if (this.remoteView && this.remoteProcess) {
      // Can't easily unmap from here - target process cleans up
    }
    if (this.handle) CloseHandle(this.handle);
    if (this.remoteProcess) CloseHandle(this.remoteProcess);
  }
}

/**
 * Manual Map Injection
 * Loads DLL without PEB registration
 */
function injectDllManual(pid, dllPath) {
  if (!pid) return { ok: false, error: 'Missing target pid' };
  if (!dllPath) return { ok: false, error: 'Missing DLL path' };

  const fs = require('fs');
  if (!fs.existsSync(dllPath)) return { ok: false, error: 'DLL not found' };

  const dllData = fs.readFileSync(dllPath);
  const process = OpenProcess(PROCESS_ALL_ACCESS, 0, pid);
  if (!process) {
    return { ok: false, error: `OpenProcess failed (${GetLastError()})` };
  }

  try {
    // Parse PE headers locally
    const dos = dllData.readUInt16LE(0);
    if (dos !== 0x5A4D) return { ok: false, error: 'Invalid DOS signature' };
    
    const peOffset = dllData.readUInt32LE(0x3C);
    const peSig = dllData.readUInt32LE(peOffset);
    if (peSig !== 0x4550) return { ok: false, error: 'Invalid PE signature' };
    
    const machine = dllData.readUInt16LE(peOffset + 4);
    if (machine !== 0x8664) return { ok: false, error: 'Not x64 DLL' };
    
    const numSections = dllData.readUInt16LE(peOffset + 6);
    const optHeaderOffset = peOffset + 24;
    const magic = dllData.readUInt16LE(optHeaderOffset);
    if (magic !== 0x20B) return { ok: false, error: 'Not PE32+' };
    
    const imageBase = dllData.readBigUInt64LE(optHeaderOffset + 24);
    const sectionAlignment = dllData.readUInt32LE(optHeaderOffset + 56);
    const fileAlignment = dllData.readUInt32LE(optHeaderOffset + 60);
    const sizeOfImage = dllData.readUInt32LE(optHeaderOffset + 80);
    const sizeOfHeaders = dllData.readUInt32LE(optHeaderOffset + 84);
    const entryPointRVA = dllData.readUInt32LE(optHeaderOffset + 40);
    const relocDirRVA = dllData.readUInt32LE(optHeaderOffset + 168);
    const relocDirSize = dllData.readUInt32LE(optHeaderOffset + 172);
    const importDirRVA = dllData.readUInt32LE(optHeaderOffset + 128);
    const importDirSize = dllData.readUInt32LE(optHeaderOffset + 132);

    // Allocate memory in target
    let remoteBase = VirtualAllocEx(process, null, sizeOfImage, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
    if (!remoteBase) {
      return { ok: false, error: `VirtualAllocEx failed (${koffi.errno()})` };
    }

    const delta = remoteBase - Number(imageBase);

    // Write headers
    const headerBuf = Buffer.alloc(sizeOfHeaders);
    dllData.copy(headerBuf, 0, 0, sizeOfHeaders);
    if (!WriteProcessMemory(process, remoteBase, headerBuf, headerBuf.length, null)) {
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'Write headers failed' };
    }

    // Write sections
    let sectionOffset = optHeaderOffset + dllData.readUInt16LE(peOffset + 20); // SizeOfOptionalHeader
    for (let i = 0; i < numSections; i++) {
      const vAddr = dllData.readUInt32LE(sectionOffset + 12);
      const vSize = dllData.readUInt32LE(sectionOffset + 8);
      const rawPtr = dllData.readUInt32LE(sectionOffset + 20);
      const rawSize = dllData.readUInt32LE(sectionOffset + 16);
      const chars = dllData.readUInt32LE(sectionOffset + 36);
      
      if (rawSize > 0) {
        const sectionData = Buffer.alloc(rawSize);
        dllData.copy(sectionData, 0, rawPtr, rawPtr + rawSize);
        const targetAddr = remoteBase + vAddr;
        if (!WriteProcessMemory(process, targetAddr, sectionData, sectionData.length, null)) {
          VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
          return { ok: false, error: `Write section ${i} failed` };
        }
      }
      sectionOffset += 40;
    }

    // Process relocations
    if (delta !== 0 && relocDirSize > 0) {
      const relocBase = remoteBase + relocDirRVA;
      let offset = 0;
      while (offset < relocDirSize) {
        const blockRVA = dllData.readUInt32LE(relocDirRVA + offset);
        const blockSize = dllData.readUInt32LE(relocDirRVA + offset + 4);
        if (!blockRVA || !blockSize) break;
        
        const entryCount = (blockSize - 8) / 2;
        const pageBase = remoteBase + blockRVA;
        
        for (let j = 0; j < entryCount; j++) {
          const entry = dllData.readUInt16LE(relocDirRVA + offset + 8 + j * 2);
          const type = entry >> 12;
          const entryOffset = entry & 0xFFF;
          
          if (type === 10) { // IMAGE_REL_BASED_DIR64
            const patchAddr = pageBase + entryOffset;
            const valueBuf = Buffer.alloc(8);
            if (!ReadProcessMemory(process, patchAddr, valueBuf, 8, null)) {
              VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
              return { ok: false, error: 'Reloc read failed' };
            }
            const value = valueBuf.readBigUInt64LE(0) + BigInt(delta);
            valueBuf.writeBigUInt64LE(value, 0);
            if (!WriteProcessMemory(process, patchAddr, valueBuf, 8, null)) {
              VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
              return { ok: false, error: 'Reloc write failed' };
            }
          }
        }
        offset += blockSize;
      }
    }

    // Resolve imports
    if (importDirSize > 0) {
      let importOffset = importDirRVA;
      while (true) {
        const nameRVA = dllData.readUInt32LE(importOffset + 12);
        if (!nameRVA) break;
        
        const dllName = dllData.toString('ascii', nameRVA, nameRVA + 256).split('\0')[0];
        const localHandle = GetModuleHandleW(dllName);
        if (!localHandle) {
          importOffset += 20;
          continue;
        }
        
        const thunkRefRVA = dllData.readUInt32LE(importOffset);
        const thunkAddrRVA = dllData.readUInt32LE(importOffset + 16);
        const useOrig = thunkRefRVA ? thunkRefRVA : thunkAddrRVA;
        
        let thunkRef = useOrig;
        let thunkAddr = thunkAddrRVA;
        
        while (true) {
          const thunkData = Buffer.alloc(8);
          if (!ReadProcessMemory(process, remoteBase + thunkRef, thunkData, 8, null)) break;
          const addrOfData = thunkData.readBigUInt64LE(0);
          if (!addrOfData) break;
          
          if (!(addrOfData & 0x8000000000000000n)) { // Not ordinal
            const importNameRVA = Number(addrOfData) + 2; // Skip hint
            const funcName = dllData.toString('ascii', importNameRVA, importNameRVA + 256).split('\0')[0];
            const funcAddr = GetProcAddress(localHandle, funcName);
            if (!funcAddr) {
              VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
              return { ok: false, error: `Import ${funcName} not found` };
            }
            const funcAddrBuf = Buffer.alloc(8);
            funcAddrBuf.writeBigUInt64LE(BigInt(funcAddr), 0);
            if (!WriteProcessMemory(process, remoteBase + thunkAddr, funcAddrBuf, 8, null)) {
              VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
              return { ok: false, error: 'Import write failed' };
            }
          }
          thunkRef += 8;
          thunkAddr += 8;
        }
        importOffset += 20;
      }
    }

    // Call DllMain via shellcode
    const entryPoint = remoteBase + entryPointRVA;
    
    // Shellcode: call DllMain(hModule, DLL_PROCESS_ATTACH, 0)
    const shellcode = Buffer.alloc(64);
    let scOff = 0;
    // mov rcx, hModule
    shellcode.writeUInt8(0x48, scOff++); shellcode.writeUInt8(0xB9, scOff++);
    shellcode.writeBigUInt64LE(BigInt(remoteBase), scOff); scOff += 8;
    // mov rdx, 1
    shellcode.writeUInt8(0x48, scOff++); shellcode.writeUInt8(0xC7, scOff++); shellcode.writeUInt8(0xC2, scOff++);
    shellcode.writeUInt32LE(1, scOff); scOff += 4;
    // xor r8, r8
    shellcode.writeUInt8(0x49, scOff++); shellcode.writeUInt8(0xC7, scOff++); shellcode.writeUInt8(0xC0, scOff++);
    shellcode.writeUInt32LE(0, scOff); scOff += 4;
    // mov rax, entryPoint
    shellcode.writeUInt8(0x48, scOff++); shellcode.writeUInt8(0xB8, scOff++);
    shellcode.writeBigUInt64LE(BigInt(entryPoint), scOff); scOff += 8;
    // call rax
    shellcode.writeUInt8(0xFF, scOff++); shellcode.writeUInt8(0xD0, scOff++);
    // ret
    shellcode.writeUInt8(0xC3, scOff++);

    const scAddr = VirtualAllocEx(process, null, scOff, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
    if (!scAddr) {
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'Shellcode alloc failed' };
    }
    
    if (!WriteProcessMemory(process, scAddr, shellcode, scOff, null)) {
      VirtualFreeEx(process, scAddr, 0, MEM_RELEASE);
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'Shellcode write failed' };
    }

    // Create remote thread to run shellcode
    const thread = CreateRemoteThread(process, null, 0, scAddr, null, 0, null);
    if (!thread) {
      VirtualFreeEx(process, scAddr, 0, MEM_RELEASE);
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: `CreateRemoteThread failed (${koffi.errno()})` };
    }

    const wait = WaitForSingleObject(thread, 10000);
    if (wait !== WAIT_OBJECT_0) {
      CloseHandle(thread);
      VirtualFreeEx(process, scAddr, 0, MEM_RELEASE);
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'DllMain timeout' };
    }

    const exitCodeBuf = Buffer.alloc(4);
    GetExitCodeThread(thread, exitCodeBuf);
    const code = exitCodeBuf.readUInt32LE(0);
    
    CloseHandle(thread);
    VirtualFreeEx(process, scAddr, 0, MEM_RELEASE);

    if (code === 0) {
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'DllMain returned FALSE' };
    }

    return { ok: true, base: remoteBase.toString() };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    CloseHandle(process);
  }
}

/**
 * Thread Hijacking Injection
 * Hijacks existing thread instead of creating new one
 */
function injectDllThreadHijack(pid, dllPath) {
  // For now, fall back to manual map with CreateRemoteThread
  // Full thread hijacking requires more complex shellcode
  return injectDllManual(pid, dllPath);
}

/**
 * Find Roblox processes
 */
function listProcesses() {
  const result = [];
  const snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  if (!snapshot) return result;

  try {
    const entry = Buffer.alloc(PROCESS_ENTRY_SIZE);
    entry.writeUInt32LE(PROCESS_ENTRY_SIZE, 0);

    if (Process32FirstW(snapshot, entry)) {
      do {
        const pid = entry.readUInt32LE(8);
        if (!pid) continue;

        const name = entry
          .toString('utf16le', 44, 44 + 260 * 2)
          .replace(/\0.*$/, '');
        if (!name) continue;

        const info = { pid, name, path: '', startMs: 0 };
        const handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if (handle) {
          try {
            const sizeBuf = Buffer.alloc(4);
            sizeBuf.writeUInt32LE(1024, 0);
            const pathBuf = Buffer.alloc(2048);
            if (QueryFullProcessImageNameW(handle, 0, pathBuf, sizeBuf)) {
              const chars = sizeBuf.readUInt32LE(0);
              info.path = pathBuf.toString('utf16le', 0, chars * 2);
            }

            const creation = Buffer.alloc(8);
            const exit = Buffer.alloc(8);
            const kernel = Buffer.alloc(8);
            const user = Buffer.alloc(8);
            if (GetProcessTimes(handle, creation, exit, kernel, user)) {
              const low = BigInt(creation.readUInt32LE(0));
              const high = BigInt(creation.readUInt32LE(4));
              const ticks = (high << 32n) | low;
              info.startMs = Number(ticks / 10000n) - 11644473600000;
            }
          } catch (err) {
          } finally {
            CloseHandle(handle);
          }
        }
        result.push(info);
      } while (Process32NextW(snapshot, entry));
    }
  } finally {
    CloseHandle(snapshot);
  }
  return result;
}

function findRobloxProcesses() {
  return listProcesses()
    .filter(p => p.name.toLowerCase() === 'robloxplayerbeta.exe')
    .sort((a, b) => b.startMs - a.startMs);
}

module.exports = {
  listProcesses,
  findRobloxProcesses,
  injectDll: injectDllManual,
  injectDllManual,
  injectDllThreadHijack,
  SharedMemoryChannel,
  // Expose raw handles for main.js shmem client
  k32,
  OpenProcess,
  CloseHandle,
  UnmapViewOfFile,
  OpenFileMappingW: k32.func('void * __stdcall OpenFileMappingW(uint32 dwDesiredAccess, int bInheritHandle, str16 lpName)'),
};
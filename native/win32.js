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

// ========== DIRECT NT API (bypass user-mode hooks on kernel32) ==========
const NtOpenProcess = ntdll.func('long __stdcall NtOpenProcess(void **, uint32, void *, void *)');
const NtAllocateVirtualMemory = ntdll.func('long __stdcall NtAllocateVirtualMemory(void *, void **, uintptr_t, uintptr_t *, uint32, uint32)');
const NtWriteVirtualMemory = ntdll.func('long __stdcall NtWriteVirtualMemory(void *, void *, void *, uintptr_t, uintptr_t *)');
const NtReadVirtualMemory = ntdll.func('long __stdcall NtReadVirtualMemory(void *, void *, void *, uintptr_t, uintptr_t *)');
const NtProtectVirtualMemory = ntdll.func('long __stdcall NtProtectVirtualMemory(void *, void **, uintptr_t *, uint32, uint32 *)');
const NtCreateThreadEx = ntdll.func('long __stdcall NtCreateThreadEx(void **, uint32, void *, void *, void *, void *, uint32, uintptr_t, uintptr_t, uintptr_t, void *)');
const NtSetInformationThread = ntdll.func('long __stdcall NtSetInformationThread(void *, uint32, void *, uint32)');
const NtQueryInformationProcess = ntdll.func('long __stdcall NtQueryInformationProcess(void *, uint32, void *, uint32, uint32 *)');
const NtUnmapViewOfSection = ntdll.func('long __stdcall NtUnmapViewOfSection(void *, void *)');

const PROCESS_CREATE_THREAD = 0x0002;
const PROCESS_VM_OPERATION = 0x0008;
const PROCESS_VM_WRITE = 0x0020;
const PROCESS_VM_READ = 0x0010;
const PROCESS_QUERY_INFORMATION = 0x0400;

const OBJ_KERNEL_HANDLE = 0x00000002;

const MEM_RESERVE_COMMIT = MEM_COMMIT | MEM_RESERVE;
const PAGE_EXECUTE_READWRITE_NT = 0x40;

const THREAD_CREATE_FLAGS_HIDE_FROM_DEBUGGER = 0x00000004;
const THREAD_ALL_ACCESS = 0x001F03FF;

const CLIENT_ID_SIZE = 16; // two pointers: UniqueProcess, UniqueThread

const OBJECT_ATTRIBUTES_SIZE = 48; // Length, RootDirectory, ObjectName, Attributes, SecurityDescriptor, SecurityQualityOfService

const THREADINFOCLASS_ThreadHideFromDebugger = 0x11;
const PROCESSINFOCLASS_ProcessDebugFlags = 0x1F;

const PROCESS_ENTRY_SIZE = 568;
const THREAD_ENTRY_SIZE = 48;

// ========== DIRECT NT API HELPERS (bypass user-mode hooks) ==========

/**
 * Open a process via NtOpenProcess (bypasses OpenProcess user-mode hooks)
 */
function ntOpenProcess(pid, desiredAccess = PROCESS_ALL_ACCESS) {
  const ObjectAttributes = Buffer.alloc(OBJECT_ATTRIBUTES_SIZE);
  ObjectAttributes.writeUInt32LE(OBJECT_ATTRIBUTES_SIZE, 0);

  const ClientId = Buffer.alloc(CLIENT_ID_SIZE);
  ClientId.writeUInt32LE(pid, 0);
  ClientId.writeUInt32LE(0, 4);

  const phProcess = Buffer.alloc(8);

  const status = NtOpenProcess(
    phProcess,
    PROCESS_CREATE_THREAD | PROCESS_VM_OPERATION | PROCESS_VM_WRITE | PROCESS_VM_READ | PROCESS_QUERY_INFORMATION,
    ObjectAttributes,
    ClientId
  );

  if (status !== 0) return null;
  return Number(phProcess.readBigUInt64LE(0));
}

/**
 * Allocate memory in target via NtAllocateVirtualMemory
 */
function ntAllocateVirtualMemory(hProcess, size) {
  const addr = Buffer.alloc(8);
  const regionSize = Buffer.alloc(8);
  regionSize.writeBigUInt64LE(BigInt(size), 0);

  const status = NtAllocateVirtualMemory(
    hProcess,
    addr,
    0,
    regionSize,
    MEM_RESERVE_COMMIT,
    PAGE_EXECUTE_READWRITE_NT
  );

  if (status !== 0) return 0;
  return Number(addr.readBigUInt64LE(0));
}

/**
 * Write memory via NtWriteVirtualMemory
 */
function ntWriteVirtualMemory(hProcess, addr, buffer) {
  const written = Buffer.alloc(8);
  const status = NtWriteVirtualMemory(hProcess, addr, buffer, buffer.length, written);
  return status === 0;
}

/**
 * Read memory via NtReadVirtualMemory
 */
function ntReadVirtualMemory(hProcess, addr, size) {
  const buf = Buffer.alloc(size);
  const read = Buffer.alloc(8);
  const status = NtReadVirtualMemory(hProcess, addr, buf, size, read);
  if (status !== 0) return null;
  return buf;
}

/**
 * Protect memory via NtProtectVirtualMemory
 */
function ntProtectVirtualMemory(hProcess, addr, size, newProtect) {
  const oldProtect = Buffer.alloc(4);
  const regionSize = Buffer.alloc(8);
  regionSize.writeBigUInt64LE(BigInt(size), 0);
  const baseAddr = Buffer.alloc(8);
  baseAddr.writeBigUInt64LE(BigInt(addr), 0);

  const status = NtProtectVirtualMemory(hProcess, baseAddr, regionSize, newProtect, oldProtect);
  return status === 0;
}

/**
 * Create thread via NtCreateThreadEx with hide-from-debugger flag
 */
function ntCreateThreadEx(hProcess, startAddress, parameter) {
  const phThread = Buffer.alloc(8);
  const ObjectAttributes = Buffer.alloc(OBJECT_ATTRIBUTES_SIZE);
  ObjectAttributes.writeUInt32LE(OBJECT_ATTRIBUTES_SIZE, 0);

  const status = NtCreateThreadEx(
    phThread,
    THREAD_ALL_ACCESS,
    ObjectAttributes,
    hProcess,
    startAddress,
    parameter,
    THREAD_CREATE_FLAGS_HIDE_FROM_DEBUGGER,
    0,
    0,
    0,
    null
  );

  if (status !== 0) return 0;
  return Number(phThread.readBigUInt64LE(0));
}

/**
 * Hide a thread from debugger via NtSetInformationThread
 */
function ntHideThreadFromDebugger(hThread) {
  NtSetInformationThread(hThread, THREADINFOCLASS_ThreadHideFromDebugger, null, 0);
}

/**
 * Set process debug flags to disable debugging
 */
function ntSetProcessDebugFlags(hProcess) {
  const flags = Buffer.alloc(4);
  flags.writeUInt32LE(1, 0);
  NtSetInformationProcess(hProcess, PROCESSINFOCLASS_ProcessDebugFlags, flags, 4);
}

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
  const process = ntOpenProcess(pid);
  if (!process) {
    return { ok: false, error: 'NtOpenProcess failed' };
  }

  ntSetProcessDebugFlags(process);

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
    let remoteBase = ntAllocateVirtualMemory(process, sizeOfImage);
    if (!remoteBase) {
      return { ok: false, error: `VirtualAllocEx failed (${koffi.errno()})` };
    }

    const delta = remoteBase - Number(imageBase);

    // Write headers
    const headerBuf = Buffer.alloc(sizeOfHeaders);
    dllData.copy(headerBuf, 0, 0, sizeOfHeaders);
    if (!ntWriteVirtualMemory(process, remoteBase, headerBuf)) {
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
        if (!ntWriteVirtualMemory(process, targetAddr, sectionData)) {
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
            const valueBuf = ntReadVirtualMemory(process, patchAddr, 8);
            if (!valueBuf) {
              VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
              return { ok: false, error: 'Reloc read failed' };
            }
            const value = valueBuf.readBigUInt64LE(0) + BigInt(delta);
            valueBuf.writeBigUInt64LE(value, 0);
            if (!ntWriteVirtualMemory(process, patchAddr, valueBuf)) {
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
          const thunkData = ntReadVirtualMemory(process, remoteBase + thunkRef, 8);
          if (!thunkData) break;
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
            if (!ntWriteVirtualMemory(process, remoteBase + thunkAddr, funcAddrBuf)) {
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

    const scAddr = ntAllocateVirtualMemory(process, scOff);
    if (!scAddr) {
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'Shellcode alloc failed' };
    }
    
    if (!ntWriteVirtualMemory(process, scAddr, shellcode)) {
      VirtualFreeEx(process, scAddr, 0, MEM_RELEASE);
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'Shellcode write failed' };
    }

    // Create remote thread to run shellcode
    const thread = ntCreateThreadEx(process, scAddr, null);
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
 * Hijacks an existing Roblox thread to call DllMain, then restores context.
 * No CreateRemoteThread — no new thread creation events for EDR/anti-cheat.
 */
function injectDllThreadHijack(pid, dllPath) {
  if (!pid) return { ok: false, error: 'Missing target pid' };
  if (!dllPath) return { ok: false, error: 'Missing DLL path' };

  const fs = require('fs');
  if (!fs.existsSync(dllPath)) return { ok: false, error: 'DLL not found' };

  const dllData = fs.readFileSync(dllPath);
  const process = ntOpenProcess(pid);
  if (!process) {
    return { ok: false, error: 'NtOpenProcess failed' };
  }

  ntSetProcessDebugFlags(process);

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
    let remoteBase = ntAllocateVirtualMemory(process, sizeOfImage);
    if (!remoteBase) {
      return { ok: false, error: `VirtualAllocEx failed (${koffi.errno()})` };
    }

    const delta = remoteBase - Number(imageBase);

    // Write headers
    const headerBuf = Buffer.alloc(sizeOfHeaders);
    dllData.copy(headerBuf, 0, 0, sizeOfHeaders);
    if (!ntWriteVirtualMemory(process, remoteBase, headerBuf)) {
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'Write headers failed' };
    }

    // Write sections
    let sectionOffset = optHeaderOffset + dllData.readUInt16LE(peOffset + 20);
    for (let i = 0; i < numSections; i++) {
      const vAddr = dllData.readUInt32LE(sectionOffset + 12);
      const rawPtr = dllData.readUInt32LE(sectionOffset + 20);
      const rawSize = dllData.readUInt32LE(sectionOffset + 16);

      if (rawSize > 0) {
        const sectionData = Buffer.alloc(rawSize);
        dllData.copy(sectionData, 0, rawPtr, rawPtr + rawSize);
        const targetAddr = remoteBase + vAddr;
        if (!ntWriteVirtualMemory(process, targetAddr, sectionData)) {
          VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
          return { ok: false, error: `Write section ${i} failed` };
        }
      }
      sectionOffset += 40;
    }

    // Process relocations
    if (delta !== 0 && relocDirSize > 0) {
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

          if (type === 10) {
            const patchAddr = pageBase + entryOffset;
            const valueBuf = ntReadVirtualMemory(process, patchAddr, 8);
            if (!valueBuf) {
              VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
              return { ok: false, error: 'Reloc read failed' };
            }
            const value = valueBuf.readBigUInt64LE(0) + BigInt(delta);
            valueBuf.writeBigUInt64LE(value, 0);
            if (!ntWriteVirtualMemory(process, patchAddr, valueBuf)) {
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
        if (!localHandle) { importOffset += 20; continue; }

        const thunkRefRVA = dllData.readUInt32LE(importOffset);
        const thunkAddrRVA = dllData.readUInt32LE(importOffset + 16);
        const useOrig = thunkRefRVA ? thunkRefRVA : thunkAddrRVA;

        let thunkRef = useOrig;
        let thunkAddr = thunkAddrRVA;

        while (true) {
          const thunkData = ntReadVirtualMemory(process, remoteBase + thunkRef, 8);
          if (!thunkData) break;
          const addrOfData = thunkData.readBigUInt64LE(0);
          if (!addrOfData) break;

          if (!(addrOfData & 0x8000000000000000n)) {
            const importNameRVA = Number(addrOfData) + 2;
            const funcName = dllData.toString('ascii', importNameRVA, importNameRVA + 256).split('\0')[0];
            const funcAddr = GetProcAddress(localHandle, funcName);
            if (!funcAddr) {
              VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
              return { ok: false, error: `Import ${funcName} not found` };
            }
            const funcAddrBuf = Buffer.alloc(8);
            funcAddrBuf.writeBigUInt64LE(BigInt(funcAddr), 0);
            if (!ntWriteVirtualMemory(process, remoteBase + thunkAddr, funcAddrBuf)) {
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

    // Find a suitable thread to hijack
    const threadSnap = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
    if (!threadSnap) {
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'Thread snapshot failed' };
    }

    let targetThreadId = 0;
    try {
      const te = Buffer.alloc(48);
      te.writeUInt32LE(48, 0);
      if (Thread32First(threadSnap, te)) {
        do {
          const ownerPid = te.readUInt32LE(8); // th32OwnerProcessID
          const threadId = te.readUInt32LE(0); // th32ThreadID
          if (ownerPid === pid && threadId > 4) {
            targetThreadId = threadId;
            break;
          }
        } while (Thread32Next(threadSnap, te));
      }
    } finally {
      CloseHandle(threadSnap);
    }

    if (!targetThreadId) {
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'No hijackable thread found' };
    }

    const entryPoint = remoteBase + Number(entryPointRVA);

    // Build thread hijack shellcode:
    // mov rcx, hModule      ; 10 bytes
    // mov rdx, 1            ; 7 bytes
    // xor r8, r8            ; 7 bytes
    // mov rax, entryPoint   ; 10 bytes
    // call rax              ; 2 bytes
    // mov rsp, origRsp      ; 8 bytes (mov rsp, imm64)
    // jmp origRip           ; 6 bytes (jmp imm64 via rax)
    // Data: hModule(8), entryPoint(8), origRip(8), origRsp(8)

    const hModule = remoteBase;
    const SHELLCODE_SIZE = 10 + 7 + 7 + 10 + 2 + 8 + 6 + 32;

    const shellcode = Buffer.alloc(SHELLCODE_SIZE);
    let off = 0;

    // mov rcx, hModule (48 B9 + 8 bytes)
    shellcode.writeUInt8(0x48, off++);
    shellcode.writeUInt8(0xB9, off++);
    shellcode.writeBigUInt64LE(BigInt(hModule), off);
    off += 8;

    // mov rdx, 1 (48 C7 C2 + 4 bytes)
    shellcode.writeUInt8(0x48, off++);
    shellcode.writeUInt8(0xC7, off++);
    shellcode.writeUInt8(0xC2, off++);
    shellcode.writeUInt32LE(1, off);
    off += 4;

    // xor r8, r8 (49 C7 C0 + 4 bytes)
    shellcode.writeUInt8(0x49, off++);
    shellcode.writeUInt8(0xC7, off++);
    shellcode.writeUInt8(0xC0, off++);
    shellcode.writeUInt32LE(0, off);
    off += 4;

    // mov rax, entryPoint (48 B8 + 8 bytes)
    shellcode.writeUInt8(0x48, off++);
    shellcode.writeUInt8(0xB8, off++);
    shellcode.writeBigUInt64LE(BigInt(entryPoint), off);
    off += 8;

    // call rax (FF D0)
    shellcode.writeUInt8(0xFF, off++);
    shellcode.writeUInt8(0xD0, off++);

    // Data area after code: hModule, entryPoint, origRip, origRsp
    const DATA_OFF = off;

    // Suspend target thread and get context
    const hThread = OpenThread(THREAD_GET_CONTEXT | THREAD_SET_CONTEXT | THREAD_SUSPEND_RESUME, FALSE, targetThreadId);
    if (!hThread) {
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'OpenThread failed' };
    }

    if (SuspendThread(hThread) === 0xFFFFFFFF) {
      CloseHandle(hThread);
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'SuspendThread failed' };
    }

    // Read original context (RIP, RSP)
    const ctxBuf = Buffer.alloc(0x4D0); // x64 CONTEXT_SIZE
    ctxBuf.writeUInt32LE(0x10007, 0); // CONTEXT_FULL
    if (!GetThreadContext(hThread, ctxBuf)) {
      ResumeThread(hThread);
      CloseHandle(hThread);
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'GetThreadContext failed' };
    }

    const origRip = ctxBuf.readBigUInt64LE(0xD0); // RIP offset in CONTEXT
    const origRsp = ctxBuf.readBigUInt64LE(0xE8); // RSP offset in CONTEXT

    // Write params data into shellcode buffer at DATA_OFF
    shellcode.writeBigUInt64LE(BigInt(hModule), DATA_OFF);
    shellcode.writeBigUInt64LE(BigInt(entryPoint), DATA_OFF + 8);
    shellcode.writeBigUInt64LE(origRip, DATA_OFF + 16);
    shellcode.writeBigUInt64LE(origRsp, DATA_OFF + 24);

    // mov rsp, [rip + disp]  ; 7 bytes
    // jmp rax                 ; 2 bytes
    // Actually we need: mov rsp, imm64 then jmp imm64
    // Simpler: mov rsp, qword ptr [rip+0]; jmp rax where rax=origRip stored after
    // Let's rewrite tail: after call rax, we do:
    // mov rax, origRip (10 bytes: 48 B8 + 8)
    // mov rsp, origRsp (10 bytes: 48 BC + 8) -- wait, 48 BC is mov rsp, imm64? No.
    // mov rsp, imm64 is 48 BC + 8 bytes? Actually it's 48 BC is not valid for imm64 to rsp directly.
    // Use: mov rax, origRsp; mov rsp, rax; mov rax, origRip; jmp rax

    // Let's rebuild the shellcode tail properly:
    // ... call rax
    // mov rax, origRsp       ; 48 B8 + 8
    // mov rsp, rax           ; 48 89 E2
    // mov rax, origRip       ; 48 B8 + 8
    // jmp rax                ; FF E0

    // Actually simpler approach: after DllMain returns, just restore and continue
    // We overwrite the last part of shellcode with restore sequence

    // Rebuild from DATA_OFF position backwards is complex. Instead, let's place
    // restore code BEFORE data and jump over data.

    // Let's just do a simpler version: shellcode calls DllMain, then
    // restores context using values stored in memory right after shellcode.
    // We'll patch the tail of shellcode.

    // Tail: after call rax at offset off-2
    // mov rax, [rip + disp] for origRsp (7 bytes)
    // mov rsp, rax (3 bytes: 48 89 E0)
    // mov rax, [rip + disp] for origRip (7 bytes)
    // jmp rax (2 bytes: FF E0)

    // We need to rewrite shellcode. Let's just rebuild it cleanly:

    const SHELLCODE_V2_SIZE = 10 + 7 + 7 + 10 + 2 + 7 + 3 + 7 + 2 + 32;
    const shellcode2 = Buffer.alloc(SHELLCODE_V2_SIZE);
    let o = 0;

    // mov rcx, hModule
    shellcode2.writeUInt8(0x48, o++); shellcode2.writeUInt8(0xB9, o++);
    shellcode2.writeBigUInt64LE(BigInt(hModule), o); o += 8;

    // mov rdx, 1
    shellcode2.writeUInt8(0x48, o++); shellcode2.writeUInt8(0xC7, o++); shellcode2.writeUInt8(0xC2, o++);
    shellcode2.writeUInt32LE(1, o); o += 4;

    // xor r8, r8
    shellcode2.writeUInt8(0x49, o++); shellcode2.writeUInt8(0xC7, o++); shellcode2.writeUInt8(0xC0, o++);
    shellcode2.writeUInt32LE(0, o); o += 4;

    // mov rax, entryPoint
    shellcode2.writeUInt8(0x48, o++); shellcode2.writeUInt8(0xB8, o++);
    shellcode2.writeBigUInt64LE(BigInt(entryPoint), o); o += 8;

    // call rax
    shellcode2.writeUInt8(0xFF, o++); shellcode2.writeUInt8(0xD0, o++);

    // mov rax, [rip + disp32] -> origRsp
    const disp1Addr = o;
    shellcode2.writeUInt8(0x48, o++); shellcode2.writeUInt8(0x8B, o++); shellcode2.writeUInt8(0x05, o++);
    const disp1 = (SHELLCODE_V2_SIZE - 32) + 16 - (o + 4); // origRsp is at DATA_OFF+16
    shellcode2.writeInt32LE(disp1, o); o += 4;

    // mov rsp, rax
    shellcode2.writeUInt8(0x48, o++); shellcode2.writeUInt8(0x89, o++); shellcode2.writeUInt8(0xE0, o++);

    // mov rax, [rip + disp32] -> origRip
    const disp2Addr = o;
    shellcode2.writeUInt8(0x48, o++); shellcode2.writeUInt8(0x8B, o++); shellcode2.writeUInt8(0x05, o++);
    const disp2 = (SHELLCODE_V2_SIZE - 32) + 24 - (o + 4); // origRip is at DATA_OFF+24
    shellcode2.writeInt32LE(disp2, o); o += 4;

    // jmp rax
    shellcode2.writeUInt8(0xFF, o++); shellcode2.writeUInt8(0xE0, o++);

    // Data: hModule(8), entryPoint(8), origRip(8), origRsp(8)
    shellcode2.writeBigUInt64LE(BigInt(hModule), o);
    shellcode2.writeBigUInt64LE(BigInt(entryPoint), o + 8);
    shellcode2.writeBigUInt64LE(origRip, o + 16);
    shellcode2.writeBigUInt64LE(origRsp, o + 24);

    // Allocate RWX memory for shellcode2
    const scAddr = VirtualAllocEx(process, null, SHELLCODE_V2_SIZE, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
    if (!scAddr) {
      ResumeThread(hThread);
      CloseHandle(hThread);
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'Shellcode alloc failed' };
    }

    if (!WriteProcessMemory(process, scAddr, shellcode2, SHELLCODE_V2_SIZE, null)) {
      VirtualFreeEx(process, scAddr, 0, MEM_RELEASE);
      ResumeThread(hThread);
      CloseHandle(hThread);
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'Shellcode write failed' };
    }

    // Set thread RIP to shellcode
    ctxBuf.writeBigUInt64LE(BigInt(scAddr), 0xD0); // RIP
    ctxBuf.writeUInt32LE(0x10001, 0xC8); // ContextFlags = CONTEXT_CONTROL at offset 0xC8
    if (!SetThreadContext(hThread, ctxBuf)) {
      VirtualFreeEx(process, scAddr, 0, MEM_RELEASE);
      ResumeThread(hThread);
      CloseHandle(hThread);
      VirtualFreeEx(process, remoteBase, 0, MEM_RELEASE);
      return { ok: false, error: 'SetThreadContext failed' };
    }

    ResumeThread(hThread);
    CloseHandle(hThread);

    // Wait a moment for DllMain to execute
    const start = Date.now();
    while (Date.now() - start < 5000) {
      // Check if thread is still running (it should have resumed normal execution)
      const exitBuf = Buffer.alloc(4);
      if (GetExitCodeThread(hThread, exitBuf) && exitBuf.readUInt32LE(0) !== 259) {
        break; // thread exited or still running normally
      }
      // small sleep via busy loop is not ideal but ok for injection
    }

    // Keep remoteBase allocated (DLL is loaded)
    return { ok: true, base: remoteBase.toString(), threadId: targetThreadId };

  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    CloseHandle(process);
  }
}

/**
 * APC Injection
 * Queues LoadLibraryW as an APC on an existing Roblox thread.
 * No new thread creation — runs when target thread enters alertable state.
 */
function injectDllAPC(pid, dllPath) {
  if (!pid) return { ok: false, error: 'Missing target pid' };
  if (!dllPath) return { ok: false, error: 'Missing DLL path' };

  const fs = require('fs');
  if (!fs.existsSync(dllPath)) return { ok: false, error: 'DLL not found' };

  const pathBuf = Buffer.from(dllPath + '\0', 'utf16le');

  const process = OpenProcess(PROCESS_ALL_ACCESS, 0, pid);
  if (!process) {
    return { ok: false, error: `OpenProcess failed (${GetLastError()})` };
  }

  let remotePath = null;
  let targetThreadId = 0;

  try {
    // Write DLL path into target process
    remotePath = VirtualAllocEx(process, null, pathBuf.length, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!remotePath) {
      return { ok: false, error: `VirtualAllocEx failed (${koffi.errno()})` };
    }

    const written = Buffer.alloc(8);
    if (!WriteProcessMemory(process, remotePath, pathBuf, pathBuf.length, written)) {
      VirtualFreeEx(process, remotePath, 0, MEM_RELEASE);
      return { ok: false, error: 'WriteProcessMemory failed' };
    }

    // Resolve LoadLibraryW in kernel32 (same base in target due to ASLR sync)
    const kernel32 = GetModuleHandleW('kernel32.dll');
    const loadLibrary = GetProcAddress(kernel32, 'LoadLibraryW');
    if (!loadLibrary) {
      VirtualFreeEx(process, remotePath, 0, MEM_RELEASE);
      return { ok: false, error: 'Could not resolve LoadLibraryW' };
    }

    // Find a target thread (prefer one likely to enter alertable state)
    const threadSnap = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
    if (!threadSnap) {
      VirtualFreeEx(process, remotePath, 0, MEM_RELEASE);
      return { ok: false, error: 'Thread snapshot failed' };
    }

    try {
      const te = Buffer.alloc(48);
      te.writeUInt32LE(48, 0);
      if (Thread32First(threadSnap, te)) {
        do {
          const ownerPid = te.readUInt32LE(8);
          const threadId = te.readUInt32LE(0);
          if (ownerPid === pid && threadId > 4) {
            targetThreadId = threadId;
            break;
          }
        } while (Thread32Next(threadSnap, te));
      }
    } finally {
      CloseHandle(threadSnap);
    }

    if (!targetThreadId) {
      VirtualFreeEx(process, remotePath, 0, MEM_RELEASE);
      return { ok: false, error: 'No hijackable thread found' };
    }

    // Queue APC
    const QueueUserAPC = k32.func('uint32 __stdcall QueueUserAPC(void *pfnAPC, void *hThread, uintptr_t dwData)');
    const queued = QueueUserAPC(loadLibrary, OpenThread(THREAD_SET_CONTEXT, FALSE, targetThreadId), remotePath);

    if (!queued) {
      VirtualFreeEx(process, remotePath, 0, MEM_RELEASE);
      return { ok: false, error: `QueueUserAPC failed (${koffi.errno()})` };
    }

    return { ok: true, threadId: targetThreadId };

  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    CloseHandle(process);
  }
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
  injectDllAPC,
  SharedMemoryChannel,
  // Expose raw handles for main.js shmem client
  k32,
  OpenProcess,
  CloseHandle,
  UnmapViewOfFile,
  OpenFileMappingW: k32.func('void * __stdcall OpenFileMappingW(uint32 dwDesiredAccess, int bInheritHandle, str16 lpName)'),
};
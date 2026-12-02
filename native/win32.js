'use strict';

/**
 * Native Windows helpers used by the Electron main process.
 *
 * Everything here is done through the Win32 API with koffi (FFI), so the
 * packaged app does not spawn console programs, PowerShell or any external
 * executable to find Roblox or inject the DLL.
 */

const koffi = require('koffi');

const k32 = koffi.load('kernel32.dll');

const PROCESS_ALL_ACCESS = 0x1fffff;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const TH32CS_SNAPPROCESS = 0x00000002;
const MEM_COMMIT = 0x1000;
const MEM_RESERVE = 0x2000;
const MEM_RELEASE = 0x8000;
const PAGE_READWRITE = 0x04;
const WAIT_OBJECT_0 = 0x00000000;

// x64 PROCESSENTRY32W layout (568 bytes):
//   0   dwSize             4
//   4   cntUsage           4
//   8   th32ProcessID      4
//   12  padding            4
//   16  th32DefaultHeapID  8
//   24  th32ModuleID       4
//   28  cntThreads         4
//   32  th32ParentProcessID 4
//   36  pcPriClassBase     4
//   40  dwFlags            4
//   44  szExeFile[260]     520
const PROCESS_ENTRY_SIZE = 568;

const CreateToolhelp32Snapshot = k32.func('void * __stdcall CreateToolhelp32Snapshot(uint32 dwFlags, uint32 th32ProcessID)');
const Process32FirstW = k32.func('int __stdcall Process32FirstW(void *hSnapshot, void *lppe)');
const Process32NextW = k32.func('int __stdcall Process32NextW(void *hSnapshot, void *lppe)');
const CloseHandle = k32.func('int __stdcall CloseHandle(void *hObject)');
const OpenProcess = k32.func('void * __stdcall OpenProcess(uint32 dwDesiredAccess, int bInheritHandle, uint32 dwProcessId)');
const QueryFullProcessImageNameW = k32.func('int __stdcall QueryFullProcessImageNameW(void *hProcess, uint32 dwFlags, void *lpExeName, void *lpdwSize)');
const GetProcessTimes = k32.func('int __stdcall GetProcessTimes(void *hProcess, void *lpCreationTime, void *lpExitTime, void *lpKernelTime, void *lpUserTime)');
const VirtualAllocEx = k32.func('void * __stdcall VirtualAllocEx(void *hProcess, void *lpAddress, size_t dwSize, uint32 flAllocationType, uint32 flProtect)');
const VirtualFreeEx = k32.func('int __stdcall VirtualFreeEx(void *hProcess, void *lpAddress, size_t dwSize, uint32 dwFreeType)');
const WriteProcessMemory = k32.func('int __stdcall WriteProcessMemory(void *hProcess, void *lpBaseAddress, void *lpBuffer, size_t nSize, void *lpNumberOfBytesWritten)');
const GetModuleHandleW = k32.func('void * __stdcall GetModuleHandleW(str16 lpModuleName)');
const GetProcAddress = k32.func('void * __stdcall GetProcAddress(void *hModule, const char *lpProcName)');
const CreateRemoteThread = k32.func('void * __stdcall CreateRemoteThread(void *hProcess, void *lpThreadAttributes, size_t dwStackSize, void *lpStartAddress, void *lpParameter, uint32 dwCreationFlags, void *lpThreadId)');
const WaitForSingleObject = k32.func('uint32 __stdcall WaitForSingleObject(void *hHandle, uint32 dwMilliseconds)');
const GetExitCodeThread = k32.func('int __stdcall GetExitCodeThread(void *hThread, void *lpExitCode)');
const GetLastError = k32.func('uint32 __stdcall GetLastError()');

/**
 * List running processes with pid, image name, full path and (when possible)
 * the UTC creation time in milliseconds.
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
              // FILETIME epoch (1601) -> Unix epoch, in milliseconds.
              info.startMs = Number(ticks / 10000n) - 11644473600000;
            }
          } catch (err) {
            /* process may have exited between snapshot and query */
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

/** Return running RobloxPlayerBeta processes, newest first. */
function findRobloxProcesses() {
  return listProcesses()
    .filter((p) => p.name.toLowerCase() === 'robloxplayerbeta.exe')
    .sort((a, b) => b.startMs - a.startMs);
}

/**
 * Inject a DLL with CreateRemoteThread + LoadLibraryW.
 * Returns { ok, exitCode, error }.
 */
function injectDll(pid, dllPath) {
  if (!pid) return { ok: false, error: 'Missing target pid' };
  if (!dllPath) return { ok: false, error: 'Missing DLL path' };

  // UTF-16LE path + NUL terminator.
  const pathBuf = Buffer.from(dllPath + '\0', 'utf16le');

  const process = OpenProcess(PROCESS_ALL_ACCESS, 0, pid);
  if (!process) {
    return { ok: false, error: `OpenProcess failed (${GetLastError()})` };
  }

  let remotePath = null;
  let thread = null;

  try {
    remotePath = VirtualAllocEx(process, null, pathBuf.length, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!remotePath) {
      return { ok: false, error: `VirtualAllocEx failed (${koffi.errno()})` };
    }

    const written = Buffer.alloc(8);
    if (!WriteProcessMemory(process, remotePath, pathBuf, pathBuf.length, written)) {
      return { ok: false, error: `WriteProcessMemory failed (${koffi.errno()})` };
    }

    const kernel32 = GetModuleHandleW('kernel32.dll');
    const loadLibrary = GetProcAddress(kernel32, 'LoadLibraryW');
    if (!loadLibrary) {
      return { ok: false, error: 'Could not resolve LoadLibraryW' };
    }

    thread = CreateRemoteThread(process, null, 0, loadLibrary, remotePath, 0, null);
    if (!thread) {
      return { ok: false, error: `CreateRemoteThread failed (${koffi.errno()})` };
    }

    const wait = WaitForSingleObject(thread, 15000);
    if (wait !== WAIT_OBJECT_0) {
      return { ok: false, error: 'Timed out waiting for the remote thread' };
    }

    const exitCodeBuf = Buffer.alloc(4);
    GetExitCodeThread(thread, exitCodeBuf);
    const code = exitCodeBuf.readUInt32LE(0);

    // A module handle >= 0xC0000000 means LoadLibrary failed.
    if (code >= 0xc0000000) {
      return { ok: false, exitCode: code, error: `LoadLibraryW failed (0x${code.toString(16)})` };
    }

    return { ok: true, exitCode: code };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    if (thread) CloseHandle(thread);
    if (remotePath) VirtualFreeEx(process, remotePath, 0, MEM_RELEASE);
    CloseHandle(process);
  }
}

module.exports = {
  listProcesses,
  findRobloxProcesses,
  injectDll,
};

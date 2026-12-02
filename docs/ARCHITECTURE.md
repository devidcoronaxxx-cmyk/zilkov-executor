# Architecture

This document describes how Zilkov moves a Lua script from the editor into a live Roblox
client.

```
┌──────────────────────────────┐
│  Electron renderer (UI)      │
│  index.html · renderer.js    │
└──────────────┬───────────────┘
               │ ipcRenderer (contextBridge)
┌──────────────▼───────────────┐
│  Electron main process       │
│  main.js                     │
│  · injection orchestration   │
│  · named-pipe server         │
└──────────────┬───────────────┘
               │ \\.\pipe\ZilkovExecutor (NDJSON)
┌──────────────▼───────────────┐
│  executor.dll  (inside       │
│  RobloxPlayerBeta.exe)       │
│  · offsets / DataModel       │
│  · lua_State resolution      │
│  · script execution          │
└──────────────┬───────────────┘
               │ Lua C API
┌──────────────▼───────────────┐
│  Luau state of the client    │
└──────────────────────────────┘
```

## 1. Startup and staging

`main.js` finds every Roblox version folder under
`%LOCALAPPDATA%\Roblox\Versions\version-*` and copies the loader files into the active
one **before** the client starts. The client snapshots that folder at launch, so files
must be in place first; dropping them in afterwards is not enough.

The app then launches `RobloxPlayerBeta.exe` (or restarts it if it was already running)
and waits for the game window to finish loading.

## 2. In-process injection

`main.js` uses `native/win32.js`, which calls the Win32 API through
[koffi](https://koffi.dev) — no child process, no PowerShell, no console window:

1. Enumerates processes with `CreateToolhelp32Snapshot` / `Process32NextW`, and reads
   image paths and creation times with `QueryFullProcessImageNameW` / `GetProcessTimes`.
2. Opens the target process with `OpenProcess`.
3. Allocates a buffer with `VirtualAllocEx` containing the full path of `executor.dll`.
4. Resolves `LoadLibraryW` with `GetModuleHandleW` + `GetProcAddress`.
5. Calls `CreateRemoteThread(..., LoadLibraryW, remotePath, ...)`.
6. Waits for the thread and inspects the exit code — anything `>= 0xC0000000` is
   treated as a failure.

`DllMain(DLL_PROCESS_ATTACH)` then runs inside the client.

## 3. Executor DLL

`executor/dllmain.cpp`:

- Resolves the module base of `RobloxPlayerBeta.dll`.
- Reads the `FakeDataModel` pointer and walks `FakeDataModel → DataModel → ScriptContext`.
- Creates the named-pipe server `\\.\pipe\ZilkovExecutor` on a worker thread.
- Answers `INJECTED` on connect so the UI can flip to the connected state.
- On `execute`, finds the main-thread `lua_State` through
  `lua_State->global_State->mainthread` and runs the source.

Execution is guarded by `luaD_rawrunprotected`, with `exec_func.h` providing a static
`__cdecl` callback. Every offset used here lives in the `offsets` namespace at the top
of `dllmain.cpp` and must be refreshed when Roblox ships a new client.

### Offset set (example: version `2c6fd5e09aaf4cfa`, client 0.748.0.10422)

| Symbol | Offset |
|---|---|
| `FakeDataModel` | `0x8E16368` |
| `DataModel` | `0x1F8` |
| `ScriptContext` | `0x438` |
| `ScriptContextToLuaState` | `0x200` / `0x208` |
| `luaL_loadstring` | `0x255B230` |
| `lua_pcall` | `0x254D740` |
| `luaD_rawrunprotected` | `0x1964AB5` |
| `Luau_Execute` | `0x258EAC0` |

## 4. Pipe protocol

Newline-delimited JSON. Every message has a `type` and a `payload`.

```jsonc
// client → DLL
{ "type": "execute", "payload": { "script": "print('hi')" } }

// DLL → client
{ "type": "injected", "payload": { "version": "8.0.0" } }
{ "type": "log",      "payload": { "level": "info", "message": "…" } }
{ "type": "error",    "payload": { "message": "…" } }
```

The main process parses each line, forwards `injected` / `log` / `error` to the renderer
over IPC and resolves `execute` requests with `execute:<status>`.

## 5. UI

`renderer.js` owns the editor tabs, script hub, terminal and notification overlay. It
never talks to the pipe directly: everything goes through the `contextBridge` API in
`preload.js` (`injectDLL`, `execute`, `onInjectProgress`, `onInjectComplete`,
`onDllConnected`, `onLog`, …).

## 6. Build and packaging

- `npm run build` runs electron-builder for `nsis` + `portable` targets.
- `extraResources` copies `injector/bypass/` (loader DLLs) and `executor.dll` next to
  `app.asar`, so the packaged app can stage them into the Roblox folder at runtime.
- koffi and its `@koromix/koffi-win32-x64` native binary are unpacked from the asar
  (`asarUnpack`) so the FFI module loads in the packaged app.
- The website in `website/` is a separate Next.js app deployed on Vercel.

## Threat model / safety notes

- The injector requires elevated privileges to open the client process.
- The DLL only exposes a local named pipe; it does not open network sockets.
- Scripts run with the same privileges as the client — treat downloaded scripts as
  untrusted code.
- No telemetry is collected by the app or the DLL.

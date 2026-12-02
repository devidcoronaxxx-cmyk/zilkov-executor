<div align="center">

<img src="assets/icon.png" width="96" alt="Zilkov" />

# Zilkov Executor

**A level 8 Roblox script executor for Windows — Electron UI, native injector, Lua execution core.**

[Website](https://zilkov-executor.vercel.app) · [Download](https://github.com/devidcoronaxxx-cmyk/zilkov-executor/releases/latest) · [Discord](https://discord.gg/zilkov)

![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078D6?logo=windows)
![Electron](https://img.shields.io/badge/Electron-28-47848F?logo=electron)
![License](https://img.shields.io/badge/license-MIT-00e6b8)
![Version](https://img.shields.io/badge/version-8.0.0-00e6b8)

</div>

---

## What is Zilkov?

Zilkov is a **fully open-source** Roblox executor. It is a desktop app built with
Electron, backed by a native Windows DLL that talks to the client over a named pipe.
Injection is done in-process through the Win32 API (via
[koffi](https://koffi.dev)): the app never opens a terminal or spawns helper
executables to find Roblox or load the DLL.

The whole execution chain is documented in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md):
UI → named pipe → executor DLL → Roblox's Luau state.

> **Disclaimer** — Zilkov is not affiliated with, endorsed by, or supported by Roblox
> Corporation. Using an executor violates the Roblox Terms of Service and can get your
> account banned. Use it at your own risk. The project is published for educational and
> research purposes.

---

## Features

- **Partial UNC coverage** — a growing subset of the UNC API is implemented; full sUNC conformance is **not** claimed and is still in progress.
- **Native in-process injection** — Win32 loader (koffi FFI), no external helper executables.
- **Script hub** — searchable interface that pulls scripts from public sources.
- **Multi-instance** — attach to any running Roblox client.
- **Live console** — prints, warnings and errors streamed from the client.
- **Auto-attach** — reconnect toggle for the running client.
- **Installer + portable** — NSIS installer with file associations, or a single exe.
- **Honest about limits** — no "100% undetectable" promises. Byfron/Hyperion is updated continuously and bans are a real risk.

---

## Repository layout

```
.
├── main.js                  Electron main process, injection orchestration, pipe server
├── native/win32.js          Win32 process/injection helpers (koffi FFI, no child processes)
├── preload.js               Secure contextBridge API exposed to the renderer
├── renderer.js              UI logic: editor, tabs, script hub, console, notifications
├── index.html               App shell
├── style.css                App theme
├── plugins/                 Script hub + plugin loader examples
├── assets/                  Icons, installer hooks, license
├── executor/                Native executor DLL (C++)
│   ├── dllmain.cpp          DLL entry, pipe protocol, offsets, execution core
│   ├── exec_func.h          Lua entry callback used by luaD_rawrunprotected
│   ├── luau_offsets.cpp     Offset discovery helper
│   ├── build.bat            MSVC build script
│   └── lua/                 Lua 5.4.6 sources (vendored)
├── website/                 Next.js + Tailwind landing page (deployed on Vercel)
├── docs/ARCHITECTURE.md     How the whole thing works
└── CONTRIBUTING.md          Development setup and pull-request guidelines
```

---

## Building from source

### Prerequisites

| Tool | Version |
|---|---|
| Windows | 10 / 11, 64-bit |
| Node.js | 20+ |
| Visual Studio 2022 | Desktop C++ workload (MSVC 14.38+) |
| Lua | 5.4.6 (vendored, build once) |

### 1. Executor DLL

Build Lua first (only needed once):

```bat
cd executor\lua\lua-5.4.6\src
cl /O2 /c /MD *.c
lib /OUT:lua54.lib *.obj
```

Then build the DLL:

```bat
cd executor
build.bat
copy executor.dll ..
```

`build.bat` uses hard-coded MSVC paths — adjust `CL_PATH`, `INCLUDE` and `LIBPATH`
if your Visual Studio lives somewhere else.

### 2. Desktop app

```bat
npm install
npm start            # run from source
npm run build        # NSIS installer + portable exe in dist/
```

> Running from source needs the build artefacts in place: `executor.dll` in the repo
> root and the loader files in `injector/bypass/`. The packaged build copies them via
> `extraResources` in `package.json`.

### 3. Website

```bat
cd website
npm install
npm run dev          # http://localhost:3000
npm run build
```

---

## How injection works

1. The app stages the loader files next to the Roblox client **before** it launches.
2. `RobloxPlayerBeta.exe` starts; the staged module is picked up during startup.
3. The app injects `executor.dll` from inside the Electron main process:
   `OpenProcess` → `VirtualAllocEx` → `WriteProcessMemory` →
   `CreateRemoteThread(LoadLibraryW)`, all through koffi. No console window and no
   external injector executable.
4. `DllMain` resolves the offsets for the running build, creates the
   `\\.\pipe\ZilkovExecutor` server and starts its worker thread.
5. The UI connects to the pipe, performs the `INJECTED` handshake and sends
   `execute` messages.
6. The DLL locates the main-thread `lua_State` and runs the script with
   `luaL_loadstring` + `luaD_rawrunprotected` / `lua_pcall`.

Full details, including the pipe protocol and offset structure, are in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Project status

| Component | Status |
|---|---|
| Electron UI, tabs, script hub, console | ✅ Stable |
| Named-pipe IPC + handshake | ✅ Working |
| DLL injection into the client | ✅ Working |
| Offset discovery per Roblox build | ✅ Working |
| Luau execution path | 🚧 In progress |
| UNC / sUNC conformance suite | 🚧 In progress |

The injection chain is proven end-to-end. The execution layer (calling Luau from a
foreign thread safely) is the current focus; see the open issues for details.

> **Note on distribution** — the patched client loader and the handshake module binary
> used by release builds are **not** committed to this repository. They are not
> redistributable. The source for everything we own is here; release builds are produced
> from this tree plus those local binaries.

---

## Contributing

Issues and pull requests are welcome. Please read [`CONTRIBUTING.md`](CONTRIBUTING.md)
before opening a PR, and keep discussions technical and respectful.

## License

[MIT](LICENSE) © 2026 Zilkov

Third-party components keep their own licenses:

- [Lua 5.4.6](https://www.lua.org/license.html) — MIT
- [Electron](https://github.com/electron/electron/blob/main/LICENSE) — MIT
- [Next.js](https://github.com/vercel/next.js/blob/canary/license.md) — MIT
- [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss/blob/master/LICENSE) — MIT

# Contributing to Zilkov

Thanks for taking the time to contribute. This document covers the local setup, the
conventions used in the codebase and what makes a good pull request.

## Getting started

```bat
git clone https://github.com/devidcoronaxxx-cmyk/zilkov-executor.git
cd zilkov-executor
npm install
```

Build the native pieces (see the README for the full walkthrough):

```bat
cd executor && build.bat && copy executor.dll ..
cd ..\injector && build_crt.bat
cd ..\website && npm install
```

You need Visual Studio 2022 with the C++ workload and Node.js 20+.

## Repository conventions

- **JavaScript** — no framework in the Electron app; plain modules, 2-space indent,
  single quotes, semicolons.
- **C++** — C++17, Win32 API, no third-party libraries beyond the vendored Lua.
  Keep offset tables grouped at the top of the file they belong to.
- **Website** — Next.js App Router + Tailwind. Components live in `website/src`.
- **Commits** — short imperative subject (`fix: handle missing version folder`), one
  logical change per commit.

## Pull requests

1. Fork the repo and create a topic branch.
2. Keep the diff focused; avoid drive-by reformatting.
3. Test on a real Windows machine:
   - app launches and renders;
   - injection reaches the `INJECTED` handshake;
   - no new console errors.
4. Describe **what** changed and **how** you verified it.
5. Update `docs/ARCHITECTURE.md` if you touch the injection chain or pipe protocol.

## Reporting bugs

Open an issue with:

- Windows version and Roblox client version;
- the exact steps to reproduce;
- relevant lines from `zilkov_executor.log` and the app console;
- expected vs. actual behaviour.

Please do **not** paste full memory dumps or personal information.

## Code of conduct

Be technical, be kind. Harassment, doxxing and malicious contributions are not welcome
and will be removed.

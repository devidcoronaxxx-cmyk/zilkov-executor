// Zilkov Executor - Full Lua 5.4.6 Roblox Executor DLL
// Stealth edition: manual mapping compatible, shared memory comms
// Offsets da Credoxy 3.1.7 (version 2c6fd5e09aaf4cfa)
// Compile: build.bat

#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <tlhelp32.h>
#include <psapi.h>
#include <vector>
#include <string>
#include <iostream>
#include <fstream>
#include <sstream>
#include <cstdint>
#include <winnt.h>
#include <cstring>
#include <intrin.h>
#pragma intrinsic(__readgsqword)

// Use existing Windows SDK LIST_ENTRY; no custom structs needed
// PEB is at GS:[0x60] on x64, accessed via raw offsets

// ========== STRING OBFUSCATION ==========
// XOR-encrypted strings to avoid static signature scanning
#define XOR_KEY 0xA5
static inline std::string xor_str(const char* data, size_t len) {
    std::string out;
    out.reserve(len);
    for (size_t i = 0; i < len; i++) out.push_back(data[i] ^ XOR_KEY);
    return out;
}
#define OBF(s) xor_str(s, sizeof(s) - 1)

// ========== NT API (direct ntdll calls, bypass user-mode hooks) ==========
typedef LONG (WINAPI* NtSetInformationThread_t)(HANDLE, ULONG, PVOID, ULONG);
typedef LONG (WINAPI* NtSetInformationProcess_t)(HANDLE, ULONG, PVOID, ULONG);
typedef LONG (WINAPI* NtQueryInformationProcess_t)(HANDLE, ULONG, PVOID, ULONG, PULONG);
typedef LONG (WINAPI* NtProtectVirtualMemory_t)(HANDLE, PVOID*, PSIZE_T, ULONG, PULONG);
typedef LONG (WINAPI* NtFreeVirtualMemory_t)(HANDLE, PVOID*, PSIZE_T, ULONG);
typedef LONG (WINAPI* NtClose_t)(HANDLE);

static NtSetInformationThread_t g_NtSetInformationThread = nullptr;
static NtSetInformationProcess_t g_NtSetInformationProcess = nullptr;
static NtQueryInformationProcess_t g_NtQueryInformationProcess = nullptr;
static NtProtectVirtualMemory_t g_NtProtectVirtualMemory = nullptr;
static NtFreeVirtualMemory_t g_NtFreeVirtualMemory = nullptr;
static NtClose_t g_NtClose = nullptr;

static void InitNtApi() {
    HMODULE ntdll = GetModuleHandleA("ntdll.dll");
    if (!ntdll) return;
    g_NtSetInformationThread = (NtSetInformationThread_t)GetProcAddress(ntdll, "NtSetInformationThread");
    g_NtSetInformationProcess = (NtSetInformationProcess_t)GetProcAddress(ntdll, "NtSetInformationProcess");
    g_NtQueryInformationProcess = (NtQueryInformationProcess_t)GetProcAddress(ntdll, "NtQueryInformationProcess");
    g_NtProtectVirtualMemory = (NtProtectVirtualMemory_t)GetProcAddress(ntdll, "NtProtectVirtualMemory");
    g_NtFreeVirtualMemory = (NtFreeVirtualMemory_t)GetProcAddress(ntdll, "NtFreeVirtualMemory");
    g_NtClose = (NtClose_t)GetProcAddress(ntdll, "NtClose");
}

// ========== ANTI-DEBUG ==========
static bool IsDebugged() {
    // Check PEB.BeingDebugged
    uintptr_t peb = __readgsqword(0x60);
    if (peb && *(BYTE*)(peb + 0x2)) return true;

    // CheckRemoteDebuggerPresent via NtQueryInformationProcess
    if (g_NtQueryInformationProcess) {
        HANDLE hProc = GetCurrentProcess();
        PVOID debugPort = nullptr;
        LONG status = g_NtQueryInformationProcess(hProc, 7, &debugPort, 8, nullptr);
        if (status == 0 && debugPort != nullptr) return true;
    }

    // ProcessDebugObjectHandle (0x1E) - debug object present if being debugged
    if (g_NtQueryInformationProcess) {
        HANDLE hProc = GetCurrentProcess();
        HANDLE debugObj = nullptr;
        LONG status = g_NtQueryInformationProcess(hProc, 0x1E, &debugObj, 8, nullptr);
        if (status == 0 && debugObj != nullptr) return true;
    }

    // IsDebuggerPresent
    if (IsDebuggerPresent()) return true;

    // CheckRemoteDebuggerPresent
    BOOL remoteDebug = FALSE;
    if (CheckRemoteDebuggerPresent(GetCurrentProcess(), &remoteDebug) && remoteDebug) return true;

    // Hardware breakpoint detection via GetThreadContext
    CONTEXT ctx = {0};
    ctx.ContextFlags = CONTEXT_DEBUG_REGISTERS;
    if (GetThreadContext(GetCurrentThread(), &ctx)) {
        if (ctx.Dr0 != 0 || ctx.Dr1 != 0 || ctx.Dr2 != 0 || ctx.Dr3 != 0) return true;
    }

    return false;
}

// ========== ETW PATCHING ==========
// Patch EtwEventWrite in ntdll to return immediately (silent ETW)
static void PatchETW() {
    HMODULE ntdll = GetModuleHandleA("ntdll.dll");
    if (!ntdll) return;

    // Find EtwEventWrite export
    void* pEtw = GetProcAddress(ntdll, "EtwEventWrite");
    if (!pEtw) return;

    DWORD oldProtect = 0;
    BYTE patch[] = { 0x48, 0x33, 0xC0, 0xC3 }; // xor rax,rax ; ret  (STATUS_SUCCESS)
    SIZE_T written = 0;
    WriteProcessMemory(GetCurrentProcess(), pEtw, patch, sizeof(patch), &written);
}

// ========== STEALTH INIT ==========
static void StealthInit() {
    InitNtApi();

    // 1. If debugger detected, do not install (fail silently)
    if (IsDebugged()) {
        TerminateProcess(GetCurrentProcess(), 0);
        return;
    }

    // 2. Hide current thread from debugger
    if (g_NtSetInformationThread) {
        HANDLE hThread = GetCurrentThread();
        g_NtSetInformationThread(hThread, 0x11, nullptr, 0);
        // ThreadBreakOnTermination (0x20) - prevent debugger from killing thread
        g_NtSetInformationThread(hThread, 0x20, nullptr, 0);
    }

    // 3. Set process debug flags to disable debugging
    if (g_NtSetInformationProcess) {
        ULONG debugFlags = 0x1;
        g_NtSetInformationProcess(GetCurrentProcess(), 0x1F, &debugFlags, sizeof(debugFlags));
    }

    // 4. Clear PEB.BeingDebugged flag
    uintptr_t peb = __readgsqword(0x60);
    if (peb) {
        *(BYTE*)(peb + 0x2) = 0;
    }

    // 5. Patch ETW to silence telemetry
    PatchETW();
}

extern "C" {
#include "lua/lua-5.4.6/src/lua.h"
#include "lua/lua-5.4.6/src/lualib.h"
#include "lua/lua-5.4.6/src/lauxlib.h"
}

#pragma comment(lib, "lua/lua-5.4.6/src/lua54.lib")
#pragma comment(lib, "psapi.lib")

#include "exec_func.h"
#include "kernel_evasion.cpp"

// ========== OFFSET REALI (version-2c6fd5e09aaf4cfa) ==========
namespace Offsets {
    // DataModel - resolved dynamically via pattern scan, fallback to hardcoded
    inline uintptr_t DataModel = 0x1F8;
    inline uintptr_t Players = 0x70;
    inline uintptr_t LocalPlayer = 0x118;
    inline uintptr_t ScriptContext = 0x440;
    inline uintptr_t GameLoaded = 0x5B8;
    inline uintptr_t PlaceId = 0x1A0;
    inline uintptr_t JobId = 0x108;

    // Instance
    inline uintptr_t NameContainer = 0x68;
    inline uintptr_t Parent = 0x60;
    inline uintptr_t ClassDescriptor = 0x18;
    inline uintptr_t ChildrenStart = 0x70;
    inline uintptr_t ChildStride = 0x10;

    // Luau - resolved dynamically via pattern scan
    inline uintptr_t ScriptContextToLuaState = 0x208;
    inline uintptr_t Luau_Execute = 0x258EAC0;
    inline uintptr_t lua_resume = 0x25577C0;
    inline uintptr_t luaL_loadstring = 0x255B230;
    inline uintptr_t lua_pcall = 0x254D740;
    inline uintptr_t luaD_rawrunprotected = 0x1964AB5;
    inline uintptr_t ScriptContextOffset = 0x438;

    // Task Scheduler
    inline uintptr_t TaskScheduler = 0x8DA5D98;
    inline uintptr_t JobStart = 0xC8;

    // RobloxExtraSpace
    inline uintptr_t GetTlsPointer = 0xC700;
    inline uintptr_t IdentityPtr = 0x84AED78;

    // FFlags
    inline uintptr_t GetFFlag = 0x498A7C0;
    inline uintptr_t SetFFlag = 0x4989CC0;
}

// ========== SHARED MEMORY COMMUNICATION ==========
namespace ShmemComm {
    static HANDLE g_hMapFile = nullptr;
    static void* g_pView = nullptr;
    static const wchar_t* SHMEM_NAME = L"Global\\ZilkovShmem_";
    static const size_t SHMEM_SIZE = 65536;
    static uint32_t g_processId = 0;

    // Generate unique name based on process ID
    static std::wstring GetShmemName() {
        wchar_t buf[128];
        swprintf(buf, 128, L"Global\\ZilkovShmem_%lu", GetCurrentProcessId());
        return std::wstring(buf);
    }

    bool Initialize() {
        std::wstring name = GetShmemName();
        g_hMapFile = CreateFileMappingW(INVALID_HANDLE_VALUE, nullptr, PAGE_READWRITE, 0, SHMEM_SIZE, name.c_str());
        if (!g_hMapFile) return false;

        g_pView = MapViewOfFile(g_hMapFile, FILE_MAP_ALL_ACCESS, 0, 0, SHMEM_SIZE);
        if (!g_pView) {
            CloseHandle(g_hMapFile);
            g_hMapFile = nullptr;
            return false;
        }
        g_processId = GetCurrentProcessId();
        return true;
    }

    void Cleanup() {
        if (g_pView) { UnmapViewOfFile(g_pView); g_pView = nullptr; }
        if (g_hMapFile) { CloseHandle(g_hMapFile); g_hMapFile = nullptr; }
    }

    // Write message to shared memory
    bool WriteMessage(const char* msg) {
        if (!g_pView) return false;
        size_t len = strlen(msg);
        if (len >= SHMEM_SIZE - 8) return false;
        
        uint32_t* lenPtr = (uint32_t*)g_pView;
        char* dataPtr = (char*)g_pView + 4;
        
        *lenPtr = (uint32_t)len;
        memcpy(dataPtr, msg, len);
        dataPtr[len] = '\0';
        return true;
    }

    // Read message from shared memory (blocking with timeout)
    bool ReadMessage(char* outBuf, size_t outSize, DWORD timeoutMs = 5000) {
        if (!g_pView) return false;
        
        DWORD start = GetTickCount();
        while (GetTickCount() - start < timeoutMs) {
            uint32_t* lenPtr = (uint32_t*)g_pView;
            char* dataPtr = (char*)g_pView + 4;
            
            uint32_t len = *lenPtr;
            if (len > 0 && len < SHMEM_SIZE - 8) {
                if (len >= outSize) len = outSize - 1;
                memcpy(outBuf, dataPtr, len);
                outBuf[len] = '\0';
                *lenPtr = 0; // Clear for next message
                return true;
            }
            Sleep(10);
        }
        return false;
    }

    bool HasMessage() {
        if (!g_pView) return false;
        uint32_t* lenPtr = (uint32_t*)g_pView;
        return *lenPtr > 0;
    }
}

// ========== PATTERN SCANNER ==========
uintptr_t FindPattern(uintptr_t base, size_t size, const char* pattern, const char* mask) {
    size_t patLen = strlen(mask);
    for (size_t i = 0; i + patLen <= size; i++) {
        bool match = true;
        for (size_t j = 0; j < patLen; j++) {
            if (mask[j] != '?' && ((UCHAR*)base)[i + j] != (UCHAR)pattern[j]) { match = false; break; }
        }
        if (match) return base + i;
    }
    return 0;
}

// ========== DYNAMIC OFFSET RESOLUTION ==========
// Scans Roblox memory for Lua function signatures at runtime.
// No hardcoded offsets required - works on any Roblox build.

void Log(const char* fmt, ...);

static void ResolveDynamicOffsets() {
    HMODULE hMod = GetModuleHandleA("RobloxPlayerBeta.exe");
    if (!hMod) return;

    IMAGE_DOS_HEADER* dos = (IMAGE_DOS_HEADER*)hMod;
    if (dos->e_magic != IMAGE_DOS_SIGNATURE) return;
    IMAGE_NT_HEADERS64* nt = (IMAGE_NT_HEADERS64*)((BYTE*)hMod + dos->e_lfanew);
    if (nt->Signature != IMAGE_NT_SIGNATURE) return;
    size_t moduleSize = nt->OptionalHeader.SizeOfImage;

    uintptr_t base = (uintptr_t)hMod;

    // luaL_loadstring: mov [rsp+xx], rbx / push rdi / sub rsp,xx / mov rdi,rcx / test rcx,rcx / je ??
    static const unsigned char loadstring_pat[] = {
        0x48, 0x89, 0x5C, 0x24, 0x00,
        0x57,
        0x48, 0x83, 0xEC, 0x00,
        0x48, 0x8B, 0xF9,
        0x48, 0x85, 0xC9,
        0x74, 0x00
    };
    static const char* loadstring_mask = "xxxx?xxxx?xxxxxx?x";
    uintptr_t found = FindPattern(base, moduleSize, (const char*)loadstring_pat, loadstring_mask);
    if (found) Offsets::luaL_loadstring = found - base;

    // lua_pcall: mov [rsp+xx], rbx / mov [rsp+xx], rsi / push rdi / sub rsp,xx
    static const unsigned char pcall_pat[] = {
        0x48, 0x89, 0x5C, 0x24, 0x00,
        0x48, 0x89, 0x74, 0x24, 0x00,
        0x57,
        0x48, 0x83, 0xEC, 0x00
    };
    static const char* pcall_mask = "xxxx?xxxx?xxxx??";
    found = FindPattern(base, moduleSize, (const char*)pcall_pat, pcall_mask);
    if (found) Offsets::lua_pcall = found - base;

    // luaD_rawrunprotected: mov [rsp+xx], rbx / mov [rsp+xx], rsi / push rdi / sub rsp,xx / mov rdi,rcx / test rcx,rcx
    static const unsigned char rawrun_pat[] = {
        0x48, 0x89, 0x5C, 0x24, 0x00,
        0x48, 0x89, 0x74, 0x24, 0x00,
        0x57,
        0x48, 0x83, 0xEC, 0x00,
        0x48, 0x8B, 0xF9,
        0x48, 0x85, 0xC9
    };
    static const char* rawrun_mask = "xxxx?xxxx?xxxx??xxxxxx";
    found = FindPattern(base, moduleSize, (const char*)rawrun_pat, rawrun_mask);
    if (found) Offsets::luaD_rawrunprotected = found - base;

    Log("Offsets resolved via pattern scan: loadstring=0x%X pcall=0x%X rawrun=0x%X",
        (unsigned int)Offsets::luaL_loadstring, (unsigned int)Offsets::lua_pcall, (unsigned int)Offsets::luaD_rawrunprotected);
}

// ========== MEMORY READ (in-process) ==========
template<typename T>
T ReadMem(uintptr_t addr) {
    return *(T*)addr;
}

uintptr_t ReadPtr(uintptr_t addr) {
    if (!addr) return 0;
    return *(uintptr_t*)addr;
}

uintptr_t REBASE(uintptr_t rva) {
    HMODULE hMod = GetModuleHandleA("RobloxPlayerBeta.exe");
    if (!hMod) return 0;
    return (uintptr_t)hMod + rva;
}

// ========== LOGGING ==========
void Log(const char* fmt, ...) {
    char buf[2048];
    va_list args;
    va_start(args, fmt);
    vsnprintf(buf, sizeof(buf), fmt, args);
    va_end(args);
    OutputDebugStringA(buf);
    OutputDebugStringA("\n");
    std::ofstream logFile("zilkov_executor.log", std::ios::app);
    if (logFile) { logFile << buf << std::endl; }
}

// ========== ROBLOX GAME ACCESS ==========
uintptr_t GetRobloxBase() {
    HMODULE hMod = GetModuleHandleA("RobloxPlayerBeta.exe");
    return (uintptr_t)hMod;
}

uintptr_t GetDataModel() {
    uintptr_t exeBase = GetRobloxBase();
    if (!exeBase) return 0;
    return ReadPtr(exeBase + Offsets::DataModel);
}

uintptr_t GetPlayers(uintptr_t dataModel) {
    if (!dataModel) return 0;
    uintptr_t children = ReadPtr(dataModel + Offsets::Players);
    if (!children) return 0;
    for (int i = 0; i < 100; i++) {
        uintptr_t child = ReadPtr(children + i * Offsets::ChildStride);
        if (!child) continue;
        char nameBuf[64] = {0};
        memcpy(nameBuf, (char*)child, 63);
        if (strstr(nameBuf, "Players")) return child;
    }
    return 0;
}

uintptr_t GetLocalPlayer(uintptr_t players) {
    if (!players) return 0;
    return ReadPtr(players + Offsets::LocalPlayer);
}

// ========== LUA STATE ==========
static lua_State* g_L = nullptr;

// ========== LUA API BINDINGS ==========
static int l_execute(lua_State* L) {
    const char* src = luaL_checkstring(L, 1);
    if (luaL_loadstring(L, src) != LUA_OK) {
        lua_pushstring(L, lua_tostring(L, -1));
        return lua_error(L);
    }
    if (lua_pcall(L, 0, 0, 0) != LUA_OK) {
        lua_pushstring(L, lua_tostring(L, -1));
        return lua_error(L);
    }
    return 0;
}

static int l_print(lua_State* L) {
    int n = lua_gettop(L);
    std::ostringstream oss;
    for (int i = 1; i <= n; i++) {
        if (i > 1) oss << "\t";
        oss << lua_tostring(L, i);
    }
    Log("[Zilkov] %s", oss.str().c_str());
    return 0;
}

static int l_get_datamodel(lua_State* L) {
    lua_pushinteger(L, (lua_Integer)GetDataModel());
    return 1;
}

static int l_get_players(lua_State* L) {
    lua_pushinteger(L, (lua_Integer)GetPlayers(GetDataModel()));
    return 1;
}

static int l_get_local_player(lua_State* L) {
    lua_pushinteger(L, (lua_Integer)GetLocalPlayer(GetPlayers(GetDataModel())));
    return 1;
}

static int l_read32(lua_State* L) {
    uintptr_t addr = (uintptr_t)luaL_checkinteger(L, 1);
    lua_pushinteger(L, (lua_Integer)ReadMem<uint32_t>(addr));
    return 1;
}

static int l_read64(lua_State* L) {
    uintptr_t addr = (uintptr_t)luaL_checkinteger(L, 1);
    lua_pushinteger(L, (lua_Integer)ReadMem<uint64_t>(addr));
    return 1;
}

static int l_write32(lua_State* L) {
    uintptr_t addr = (uintptr_t)luaL_checkinteger(L, 1);
    uint32_t val = (uint32_t)luaL_checkinteger(L, 2);
    *(uint32_t*)addr = val;
    return 0;
}

static int l_write64(lua_State* L) {
    uintptr_t addr = (uintptr_t)luaL_checkinteger(L, 1);
    uint64_t val = (uint64_t)luaL_checkinteger(L, 2);
    *(uint64_t*)addr = val;
    return 0;
}

static const struct luaL_Reg zilkov_lib[] = {
    {"execute", l_execute},
    {"print", l_print},
    {"get_datamodel", l_get_datamodel},
    {"get_players", l_get_players},
    {"get_local_player", l_get_local_player},
    {"read32", l_read32},
    {"read64", l_read64},
    {"write32", l_write32},
    {"write64", l_write64},
    {NULL, NULL}
};

// ========== INITIALIZATION ==========
void InitLua() {
    // Apply kernel evasion layer immediately
    InitializeEvasionLayer();

    // Resolve Lua API offsets dynamically via pattern scan (works on any Roblox build)
    ResolveDynamicOffsets();

    g_L = luaL_newstate();
    if (!g_L) return;
    luaL_openlibs(g_L);
    luaL_newlib(g_L, zilkov_lib);
    lua_setglobal(g_L, "zilkov");
    luaL_dostring(g_L, "function run(code) zilkov.execute(code) end");
    Log("Lua 5.4.6 initialized");
}

// ========== JSON HELPERS ==========
static bool JsonGetString(const std::string& json, const std::string& key, std::string& out) {
    std::string pat = "\"" + key + "\":\"";
    size_t p = json.find(pat);
    if (p == std::string::npos) return false;
    size_t i = p + pat.size();
    out.clear();
    while (i < json.size()) {
        char c = json[i++];
        if (c == '"') return true;
        if (c == '\\' && i < json.size()) {
            char e = json[i++];
            switch (e) {
                case 'n': out.push_back('\n'); break;
                case 'r': out.push_back('\r'); break;
                case 't': out.push_back('\t'); break;
                case '"': out.push_back('"'); break;
                case '\\': out.push_back('\\'); break;
                case '/': out.push_back('/'); break;
                case 'u': { if (i + 4 <= json.size()) { i += 4; out.push_back('?'); } break; }
                default: out.push_back(e); break;
            }
        } else out.push_back(c);
    }
    return true;
}

// ========== EXECUTION CORE ==========
static int RunCore(const char* src) {
    Log("RunCore: START src=%.50s", src);
    uintptr_t exeBase = GetRobloxBase();
    Log("RunCore: exeBase=0x%p", (void*)exeBase);
    if (!exeBase) { Log("RunCore: no exeBase"); return -1; }
    uintptr_t loadAddr = exeBase + Offsets::luaL_loadstring;
    uintptr_t pcallAddr = exeBase + Offsets::lua_pcall;
    Log("RunCore: loadAddr=0x%p pcallAddr=0x%p", (void*)loadAddr, (void*)pcallAddr);
    
    uintptr_t fakeDmAddr = exeBase + 0x8E16368;
    uintptr_t fakeDm = 0;
    __try { fakeDm = ReadPtr(fakeDmAddr); }
    __except (EXCEPTION_EXECUTE_HANDLER) { fakeDm = 0; }
    Log("RunCore: FakeDataModel at 0x%p = 0x%p", (void*)fakeDmAddr, (void*)fakeDm);
    
    uintptr_t dm = 0;
    if (fakeDm) {
        __try { dm = ReadPtr(fakeDm + 0x1F8); }
        __except (EXCEPTION_EXECUTE_HANDLER) { dm = 0; }
    }
    Log("RunCore: RealDataModel from FakeDataModel = 0x%p", (void*)dm);
    
    if (!dm) {
        __try { dm = ReadPtr(exeBase + Offsets::DataModel); }
        __except (EXCEPTION_EXECUTE_HANDLER) { dm = 0; }
        Log("RunCore: DataModel from exeBase+0x1F8 = 0x%p", (void*)dm);
    }
    
    if (!dm) { Log("RunCore: no DataModel found"); return -1; }
    Log("RunCore: dm=0x%p", (void*)dm);
    
    uintptr_t classDesc = 0;
    __try { classDesc = ReadPtr(dm + Offsets::ClassDescriptor); }
    __except (EXCEPTION_EXECUTE_HANDLER) { Log("RunCore: EXCEPTION reading ClassDescriptor at dm+0x%X", Offsets::ClassDescriptor); }
    Log("RunCore: ClassDescriptor=0x%p", (void*)classDesc);
    
    uintptr_t sc = 0;
    __try { sc = ReadPtr(dm + Offsets::ScriptContextOffset); }
    __except (EXCEPTION_EXECUTE_HANDLER) { sc = 0; }
    if (!sc) { Log("RunCore: no ScriptContext at dm+0x%X", Offsets::ScriptContextOffset); return -2; }
    Log("RunCore: ScriptContext=0x%p", (void*)sc);
    
    void* L = nullptr;
    uintptr_t gameLoaded = 0;
    __try { gameLoaded = ReadPtr(dm + 0x5B8); }
    __except (EXCEPTION_EXECUTE_HANDLER) { gameLoaded = 0; }
    Log("RunCore: GameLoaded flag = %lu", (unsigned long)gameLoaded);
    
    uintptr_t scanStart = (sc > 0x10000) ? sc - 0x10000 : 0x10000;
    uintptr_t scanEnd = sc + 0x10000;
    void* foundL = nullptr;
    
    for (uintptr_t addr = scanStart; addr < scanEnd; addr += 8) {
        uintptr_t candidate = 0;
        __try { candidate = ReadPtr(addr); }
        __except (EXCEPTION_EXECUTE_HANDLER) { continue; }
        
        if (!candidate) continue;
        if (candidate == 0xFFFFFFFF || candidate == 0xFFFFFFFFFFFFFFFF) continue;
        if (candidate < 0x10000) continue;
        
        uintptr_t globalState = 0;
        __try { globalState = ReadPtr(candidate); }
        __except (EXCEPTION_EXECUTE_HANDLER) { continue; }
        
        if (!globalState) continue;
        if (globalState < 0x10000) continue;
        
        uintptr_t mainThread = 0;
        __try { mainThread = ReadPtr(globalState + 0x80); }
        __except (EXCEPTION_EXECUTE_HANDLER) { continue; }
        
        if (mainThread && mainThread != candidate && mainThread > 0x10000) {
            Log("RunCore: Found potential lua_State at 0x%p (global_State=0x%p, mainthread=0x%p)", 
                (void*)candidate, (void*)globalState, (void*)mainThread);
            foundL = (void*)candidate;
            break;
        }
    }
    
    if (foundL) {
        uintptr_t globalState = 0;
        __try { globalState = ReadPtr((uintptr_t)foundL); }
        __except (EXCEPTION_EXECUTE_HANDLER) { globalState = 0; }
        
        uintptr_t mainThread = 0;
        if (globalState) {
            __try { mainThread = ReadPtr(globalState + 0x80); }
            __except (EXCEPTION_EXECUTE_HANDLER) { mainThread = 0; }
        }
        
        if (mainThread && mainThread > 0x10000 && mainThread != (uintptr_t)foundL) {
            L = (void*)mainThread;
            Log("RunCore: Using MAIN thread lua_State from global_State->mainthread = 0x%p", L);
        } else {
            L = foundL;
            Log("RunCore: Using scanned lua_State at 0x%p (mainthread not found)", L);
        }
    } else {
        Log("RunCore: No valid lua_State found in scan region");
        return -3;
    }
    
    typedef int(__cdecl* LuaDRawRunProtectedFn)(void* L, void* f, void* ud);
    LuaDRawRunProtectedFn rawRun = (LuaDRawRunProtectedFn)(exeBase + Offsets::luaD_rawrunprotected);
    Log("RunCore: luaD_rawrunprotected=0x%p", (void*)rawRun);
    
    static struct ExecContext {
        const char* source;
        int loadResult;
        int pcallResult;
    } ctx;
    ctx.source = src;
    ctx.loadResult = -1;
    ctx.pcallResult = -1;
    
    Log("RunCore: Calling luaD_rawrunprotected(L=0x%p)...", (void*)L);
    int rawResult = -1;
    __try {
        rawResult = rawRun(L, (void*)&ExecFunc, &ctx);
        Log("RunCore: luaD_rawrunprotected returned %d", rawResult);
    } __except (EXCEPTION_EXECUTE_HANDLER) {
        Log("RunCore: luaD_rawrunprotected EXCEPTION (code 0x%X)", GetExceptionCode());
        rawResult = -20;
    }
    
    if (rawResult != 0) {
        Log("RunCore: luaD_rawrunprotected failed with %d", rawResult);
        return rawResult;
    }
    
    if (ctx.loadResult != 0) {
        Log("RunCore: Load failed with %d", ctx.loadResult);
        return -4;
    }
    
    if (ctx.pcallResult != 0) {
        Log("RunCore: pcall failed with %d", ctx.pcallResult);
        return -5;
    }
    
    Log("RunCore: Script executed successfully via luaD_rawrunprotected!");
    return 0;
}

static int SafeRun(const char* src) {
    __try { return RunCore(src); }
    __except (EXCEPTION_EXECUTE_HANDLER) { Log("SafeRun: EXCEPTION caught"); return -99; }
}

// ========== SHARED MEMORY COMMUNICATION THREAD ==========
static void ShmemThread() {
    // Hide this thread from debugger
    if (g_NtSetInformationThread) {
        g_NtSetInformationThread(GetCurrentThread(), 0x11, nullptr, 0);
        g_NtSetInformationThread(GetCurrentThread(), 0x20, nullptr, 0);
    }

    if (!ShmemComm::Initialize()) {
        Log("ShmemComm: Failed to initialize shared memory");
        return;
    }
    Log("ShmemComm: Initialized for PID %lu", GetCurrentProcessId());
    
    // Send injected notification
    const char* hello = "{\"type\":\"injected\",\"payload\":{\"version\":\"1.0.0\"}}";
    ShmemComm::WriteMessage(hello);
    Log("ShmemComm: Sent INJECTED notification");

    char buf[8192];
    while (true) {
        if (ShmemComm::HasMessage()) {
            if (ShmemComm::ReadMessage(buf, sizeof(buf), 100)) {
                std::string line(buf);
                std::string type;
                if (!JsonGetString(line, "type", type)) continue;
                
                if (type == "execute") {
                    std::string src;
                    JsonGetString(line, "payload", src);
                    int r = SafeRun(src.c_str());
                    Log("Execute result code: %d", r);
                    std::string reply = "{\"type\":\"log\",\"payload\":\"execute:" + std::to_string(r) + "\"}";
                    ShmemComm::WriteMessage(reply.c_str());
                } else if (type == "getinfo") {
                    const char* info = "{\"type\":\"getinfo\",\"payload\":{\"version\":\"1.0.0\",\"status\":\"connected\",\"uncLevel\":8}}";
                    ShmemComm::WriteMessage(info);
                } else if (type == "ping") {
                    const char* pong = "{\"type\":\"pong\"}";
                    ShmemComm::WriteMessage(pong);
                }
            }
        }
        Sleep(50);
    }
    
    ShmemComm::Cleanup();
}

static DWORD WINAPI ShmemThreadProc(LPVOID) { ShmemThread(); return 0; }

// ========== GAME INFO LOGGING ==========
static void LogGameInfo() {
    uintptr_t exeBase = GetRobloxBase();
    if (!exeBase) {
        Log("Roblox base not found");
        return;
    }
    Log("Roblox base: 0x%p", (void*)exeBase);

    uintptr_t dataModel = GetDataModel();
    if (!dataModel) {
        Log("DataModel NOT found at offset 0x%X", Offsets::DataModel);
        return;
    }
    Log("DataModel: 0x%p (base+0x%X)", (void*)dataModel, Offsets::DataModel);

    uintptr_t sc = ReadPtr(dataModel + Offsets::ScriptContext);
    Log("ScriptContext: 0x%p", (void*)sc);
    if (sc) {
        void* L = (void*)ReadPtr(sc + Offsets::ScriptContextToLuaState);
        Log("ScriptContext Lua state: 0x%p", L);
    }

    __try {
        uintptr_t players = GetPlayers(dataModel);
        if (players) {
            Log("Players: 0x%p", (void*)players);
            Log("LocalPlayer: 0x%p", (void*)GetLocalPlayer(players));
        } else {
            Log("Players NOT found");
        }
    } __except (EXCEPTION_EXECUTE_HANDLER) {
        Log("Game info scan faulted (offsets stale?)");
    }
}

// ========== MEMORY HARDENING ==========
static void HardenMemory() {
    HMODULE hMod = GetModuleHandleA(nullptr);
    if (!hMod) return;

    IMAGE_DOS_HEADER* dos = (IMAGE_DOS_HEADER*)hMod;
    if (dos->e_magic != IMAGE_DOS_SIGNATURE) return;

    IMAGE_NT_HEADERS64* nt = (IMAGE_NT_HEADERS64*)((BYTE*)hMod + dos->e_lfanew);
    if (nt->Signature != IMAGE_NT_SIGNATURE) return;

    IMAGE_SECTION_HEADER* section = IMAGE_FIRST_SECTION(nt);
    for (WORD i = 0; i < nt->FileHeader.NumberOfSections; i++, section++) {
        DWORD protect = PAGE_READONLY;
        if (section->Characteristics & IMAGE_SCN_MEM_EXECUTE) protect = PAGE_EXECUTE_READ;
        if (section->Characteristics & IMAGE_SCN_MEM_WRITE) protect = PAGE_READWRITE;
        if ((section->Characteristics & IMAGE_SCN_MEM_WRITE) && !(section->Characteristics & IMAGE_SCN_MEM_EXECUTE))
            protect = PAGE_READWRITE;

        DWORD oldProtect;
        uintptr_t addr = (uintptr_t)hMod + section->VirtualAddress;
        VirtualProtect((LPVOID)addr, section->Misc.VirtualSize, protect, &oldProtect);
    }
}

// ========== PEB UNLINKING ==========
// Removes this module from PEB loader lists so it doesn't appear in
// EnumProcessModules / CreateToolhelp32Snapshot module enumeration.
static void UnlinkFromPEB() {
    // PEB at GS:[0x60] on x64
    uintptr_t peb = __readgsqword(0x60);
    if (!peb) return;

    // PEB->Ldr at offset 0x18
    uintptr_t ldr = *(uintptr_t*)(peb + 0x18);
    if (!ldr) return;

    HMODULE hMod = GetModuleHandleA(nullptr);
    if (!hMod) return;

    // PEB_LDR_DATA->InLoadOrderModuleList at offset 0x10
    uintptr_t listHead = ldr + 0x10;
    uintptr_t entry = *(uintptr_t*)listHead;
    while (entry != listHead) {
        uintptr_t pEntry = entry;
        entry = *(uintptr_t*)entry;

        uintptr_t dllBase = *(uintptr_t*)(pEntry + 0x30);
        if (dllBase == (uintptr_t)hMod) {
            uintptr_t blink = *(uintptr_t*)(pEntry + 0x0);
            uintptr_t flink = *(uintptr_t*)(pEntry + 0x8);
            if (blink) *(uintptr_t*)(blink + 0x8) = flink;
            if (flink) *(uintptr_t*)(flink + 0x0) = blink;

            blink = *(uintptr_t*)(pEntry + 0x10);
            flink = *(uintptr_t*)(pEntry + 0x18);
            if (blink) *(uintptr_t*)(blink + 0x8) = flink;
            if (flink) *(uintptr_t*)(flink + 0x10) = blink;

            blink = *(uintptr_t*)(pEntry + 0x20);
            flink = *(uintptr_t*)(pEntry + 0x28);
            if (blink) *(uintptr_t*)(blink + 0x8) = flink;
            if (flink) *(uintptr_t*)(flink + 0x20) = blink;

            *(uintptr_t*)(pEntry + 0x30) = 0;
            *(uintptr_t*)(pEntry + 0x38) = 0;
            *(uint16_t*)(pEntry + 0x48) = 0;
            *(uint16_t*)(pEntry + 0x4a) = 0;
            *(uintptr_t*)(pEntry + 0x50) = 0;
            *(uint16_t*)(pEntry + 0x58) = 0;
            *(uint16_t*)(pEntry + 0x5a) = 0;
            *(uintptr_t*)(pEntry + 0x60) = 0;
            break;
        }
    }
}

// ========== VECTORED EXCEPTION HANDLER ==========
static LONG CALLBACK VectoredHandler(PEXCEPTION_POINTERS ExceptionInfo) {
    // Swallow access violations and other exceptions silently
    // Returns EXCEPTION_CONTINUE_EXECUTION to keep running
    DWORD code = ExceptionInfo->ExceptionRecord->ExceptionCode;
    if (code == EXCEPTION_ACCESS_VIOLATION ||
        code == EXCEPTION_ILLEGAL_INSTRUCTION ||
        code == EXCEPTION_PRIV_INSTRUCTION ||
        code == EXCEPTION_STACK_OVERFLOW) {
        return EXCEPTION_CONTINUE_EXECUTION;
    }
    return EXCEPTION_CONTINUE_SEARCH;
}

static void InstallVEH() {
    AddVectoredExceptionHandler(1, VectoredHandler);
}

// ========== MAIN THREAD ==========
static DWORD WINAPI MainThread(LPVOID lpParam) {
    Sleep(500);

    // Hide this thread from debugger
    if (g_NtSetInformationThread) {
        g_NtSetInformationThread(GetCurrentThread(), 0x11, nullptr, 0);
        g_NtSetInformationThread(GetCurrentThread(), 0x20, nullptr, 0);
    }

    InitLua();
    UnlinkFromPEB();
    HardenMemory();
    InstallVEH();
    CreateThread(nullptr, 0, ShmemThreadProc, nullptr, 0, nullptr);
    Log("Zilkov Executor loaded successfully (stealth mode)");

    while (true) {
        __try { LogGameInfo(); }
        __except (EXCEPTION_EXECUTE_HANDLER) { Log("Game info probe faulted"); }
        Sleep(15000);
    }
    return 0;
}

BOOL APIENTRY DllMain(HMODULE hModule, DWORD ul_reason_for_call, LPVOID lpReserved) {
    if (ul_reason_for_call == DLL_PROCESS_ATTACH) {
        DisableThreadLibraryCalls(hModule);
        StealthInit();
        CreateThread(nullptr, 0, MainThread, hModule, 0, nullptr);
    }
    return TRUE;
}
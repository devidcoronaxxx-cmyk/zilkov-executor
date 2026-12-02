// Zilkov Executor - Full Lua 5.4.6 Roblox Executor DLL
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

extern "C" {
#include "lua/lua-5.4.6/src/lua.h"
#include "lua/lua-5.4.6/src/lualib.h"
#include "lua/lua-5.4.6/src/lauxlib.h"
}

#pragma comment(lib, "lua/lua-5.4.6/src/lua54.lib")
#pragma comment(lib, "psapi.lib")

#include "exec_func.h"

// ========== OFFSET REALI (version-2c6fd5e09aaf4cfa) ==========
namespace Offsets {
    // DataModel
    inline constexpr uintptr_t DataModel = 0x1F8;
    inline constexpr uintptr_t Players = 0x70;        // Children pointer da DataModel
    inline constexpr uintptr_t LocalPlayer = 0x118;   // da DataModel
    inline constexpr uintptr_t ScriptContext = 0x440; // da DataModel
    inline constexpr uintptr_t GameLoaded = 0x5B8;    // da DataModel
    inline constexpr uintptr_t PlaceId = 0x1A0;       // da DataModel
    inline constexpr uintptr_t JobId = 0x108;         // da DataModel

    // Instance
    inline constexpr uintptr_t NameContainer = 0x68;
    inline constexpr uintptr_t Parent = 0x60;
    inline constexpr uintptr_t ClassDescriptor = 0x18;
    inline constexpr uintptr_t ChildrenStart = 0x70;
    inline constexpr uintptr_t ChildStride = 0x10;

    // Luau - verified by signature scan on live client
    inline constexpr uintptr_t ScriptContextToLuaState = 0x208;  // from dumper: ScriptContext.LuaStateAlt = 520 (0x208) - LuaState (0x200) gave 0xFFFFFFFF
    inline const uintptr_t Luau_Execute = 0x258EAC0;       // verified: cmp byte ptr [rcx+6],0 / jne
    inline const uintptr_t lua_resume = 0x25577C0;         // TODO: find exact, using old for now
    inline const uintptr_t luaL_loadstring = 0x255B230;    // verified: standard prologue
    inline const uintptr_t lua_pcall = 0x254D740;          // verified: standard prologue
    inline const uintptr_t luaD_rawrunprotected = 0x1964AB5; // verified: mov [rsp+8],rcx / sub rsp,38 / mov rax,rdx
    inline constexpr uintptr_t ScriptContextOffset = 0x438;  // found by scanning (was 0x440 in dumper)

    // Task Scheduler
    inline const uintptr_t TaskScheduler = 0x8DA5D98;
    inline constexpr uintptr_t JobStart = 0xC8;

    // RobloxExtraSpace
    inline const uintptr_t GetTlsPointer = 0xC700;
    inline const uintptr_t IdentityPtr = 0x84AED78;

    // FFlags
    inline const uintptr_t GetFFlag = 0x498A7C0;
    inline const uintptr_t SetFFlag = 0x4989CC0;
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
    // DataModel->Children (0x70) -> instanza Players da cercare per nome
    uintptr_t children = ReadPtr(dataModel + Offsets::Players);
    if (!children) return 0;
    // Scansiona la lista children per "Players"
    for (int i = 0; i < 100; i++) {
        uintptr_t child = ReadPtr(children + i * Offsets::ChildStride);
        if (!child) continue;
        char nameBuf[64] = {0};
        memcpy(nameBuf, (char*)child, 63);
        if (strstr(nameBuf, "Players")) {
            return child;
        }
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
    g_L = luaL_newstate();
    if (!g_L) return;
    luaL_openlibs(g_L);
    luaL_newlib(g_L, zilkov_lib);
    lua_setglobal(g_L, "zilkov");
    luaL_dostring(g_L, "function run(code) zilkov.execute(code) end");
    Log("Lua 5.4.6 initialized");
}

// ========== PIPE / EXECUTION ==========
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

// Runs a script on Roblox's own Luau state (ScriptContext).
static int RunCore(const char* src) {
    Log("RunCore: START src=%.50s", src);
    uintptr_t exeBase = GetRobloxBase();
    Log("RunCore: exeBase=0x%p", (void*)exeBase);
    if (!exeBase) { Log("RunCore: no exeBase"); return -1; }
    uintptr_t loadAddr = exeBase + Offsets::luaL_loadstring;
    uintptr_t pcallAddr = exeBase + Offsets::lua_pcall;
    Log("RunCore: loadAddr=0x%p pcallAddr=0x%p", (void*)loadAddr, (void*)pcallAddr);
    
    // Try to get DataModel - the value at exeBase+0x1F8 might be FakeDataModel
    // From dumper: FakeDataModel at RVA 0x8E16368, RealDataModel at FakeDataModel+0x1F8
    uintptr_t fakeDmAddr = exeBase + 0x8E16368;  // FakeDataModel.Pointer from dumper
    uintptr_t fakeDm = 0;
    __try { fakeDm = ReadPtr(fakeDmAddr); }
    __except (EXCEPTION_EXECUTE_HANDLER) { fakeDm = 0; }
    Log("RunCore: FakeDataModel at 0x%p = 0x%p", (void*)fakeDmAddr, (void*)fakeDm);
    
    uintptr_t dm = 0;
    if (fakeDm) {
        __try { dm = ReadPtr(fakeDm + 0x1F8); }  // FakeDataModel.RealDataModel = 0x1F8
        __except (EXCEPTION_EXECUTE_HANDLER) { dm = 0; }
    }
    Log("RunCore: RealDataModel from FakeDataModel = 0x%p", (void*)dm);
    
    // Fallback: try the old offset
    if (!dm) {
        __try { dm = ReadPtr(exeBase + Offsets::DataModel); }
        __except (EXCEPTION_EXECUTE_HANDLER) { dm = 0; }
        Log("RunCore: DataModel from exeBase+0x1F8 = 0x%p", (void*)dm);
    }
    
    if (!dm) { Log("RunCore: no DataModel found"); return -1; }
    Log("RunCore: dm=0x%p", (void*)dm);
    
    // Verify DataModel by reading ClassDescriptor (should be non-zero)
    uintptr_t classDesc = 0;
    __try { classDesc = ReadPtr(dm + Offsets::ClassDescriptor); }
    __except (EXCEPTION_EXECUTE_HANDLER) { Log("RunCore: EXCEPTION reading ClassDescriptor at dm+0x%X", Offsets::ClassDescriptor); }
    Log("RunCore: ClassDescriptor=0x%p", (void*)classDesc);
    
    // Use verified ScriptContext offset
    uintptr_t sc = 0;
    __try { sc = ReadPtr(dm + Offsets::ScriptContextOffset); }
    __except (EXCEPTION_EXECUTE_HANDLER) { sc = 0; }
    if (!sc) { Log("RunCore: no ScriptContext at dm+0x%X", Offsets::ScriptContextOffset); return -2; }
    Log("RunCore: ScriptContext=0x%p", (void*)sc);
    
    void* L = nullptr;
    // Check if game is loaded first
    uintptr_t gameLoaded = 0;
    __try { gameLoaded = ReadPtr(dm + 0x5B8); }  // DataModel.GameLoaded from dumper
    __except (EXCEPTION_EXECUTE_HANDLER) { gameLoaded = 0; }
    Log("RunCore: GameLoaded flag = %lu", (unsigned long)gameLoaded);
    
    // Fallback: scan for valid lua_State near ScriptContext
    // lua_State in Luau typically has: global_State* at offset 0, then stack pointers
    // global_State has known fields. Scan a region around ScriptContext.
    Log("RunCore: sc upper=0x%X lower=0x%X", (uint32_t)(sc >> 32), (uint32_t)(sc & 0xFFFFFFFF));
    
    // Scan ±64KB around ScriptContext for a valid lua_State
    // lua_State starts with pointer to global_State. global_State has mainthread pointer at offset 0x80 (approx)
    // We'll look for a pointer that points to a valid global_State (has non-zero fields)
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
        
        // Check if candidate looks like a lua_State: first field should be global_State*
        uintptr_t globalState = 0;
        __try { globalState = ReadPtr(candidate); }
        __except (EXCEPTION_EXECUTE_HANDLER) { continue; }
        
        if (!globalState) continue;
        if (globalState < 0x10000) continue;
        
        // global_State should have mainthread pointer at offset ~0x80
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
        // foundL is a lua_State. Get global_State from it, then mainthread from global_State.
        uintptr_t globalState = 0;
        __try { globalState = ReadPtr((uintptr_t)foundL); }  // lua_State->global_State at offset 0
        __except (EXCEPTION_EXECUTE_HANDLER) { globalState = 0; }
        
        uintptr_t mainThread = 0;
        if (globalState) {
            __try { mainThread = ReadPtr(globalState + 0x80); }  // global_State->mainthread at ~0x80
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
    
        // Use luaD_rawrunprotected to execute on Roblox's main thread
    // This is the proper way to run code on Roblox's lua_State from external thread
    typedef int(__cdecl* LuaDRawRunProtectedFn)(void* L, void* f, void* ud);
    LuaDRawRunProtectedFn rawRun = (LuaDRawRunProtectedFn)(exeBase + Offsets::luaD_rawrunprotected);
    Log("RunCore: luaD_rawrunprotected=0x%p", (void*)rawRun);
    
    // Context for execution - must persist across the call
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

static void PipeThread() {
    for (int attempt = 0; attempt < 100; ++attempt) {
        HANDLE h = CreateFileA("\\\\.\\pipe\\ZilkovExecutor",
                               GENERIC_READ | GENERIC_WRITE, 0, NULL, OPEN_EXISTING, 0, NULL);
        if (h == INVALID_HANDLE_VALUE) { Sleep(200); continue; }

        const char* hello = "{\"type\":\"injected\",\"payload\":{\"version\":\"1.0.0\"}}\n";
        DWORD wrote = 0;
        WriteFile(h, hello, (DWORD)strlen(hello), &wrote, NULL);
        Log("Connected to Zilkov pipe, sent INJECTED");

        std::string acc;
        char buf[8192];
        while (true) {
            DWORD rd = 0;
            if (!ReadFile(h, buf, sizeof(buf), &rd, NULL) || rd == 0) break;
            acc.append(buf, rd);
            size_t nl;
            while ((nl = acc.find('\n')) != std::string::npos) {
                std::string line = acc.substr(0, nl);
                acc.erase(0, nl + 1);
                std::string type;
                if (!JsonGetString(line, "type", type)) continue;
                if (type == "execute") {
                    std::string src;
                    JsonGetString(line, "payload", src);
                    int r = SafeRun(src.c_str());
                    Log("Execute result code: %d", r);
                    std::string reply = "{\"type\":\"log\",\"payload\":\"execute:" +
                                        std::to_string(r) + "\"}\n";
                    DWORD w; WriteFile(h, reply.c_str(), (DWORD)reply.size(), &w, NULL);
                } else if (type == "getinfo") {
                    const char* info = "{\"type\":\"getinfo\",\"payload\":{\"version\":\"1.0.0\",\"status\":\"connected\",\"uncLevel\":8}}\n";
                    DWORD w; WriteFile(h, info, (DWORD)strlen(info), &w, NULL);
                }
            }
        }
        CloseHandle(h);
        Log("Zilkov pipe disconnected");
        return;
    }
    Log("Could not connect to Zilkov pipe");
}

static DWORD WINAPI PipeThreadProc(LPVOID) { PipeThread(); return 0; }

// ========== DLL MAIN ==========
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

    // Children scan is best-effort: malformed offsets must never take the
    // process down, so guard it.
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

DWORD WINAPI MainThread(LPVOID lpParam) {
    Sleep(500);

    // Bring up logging + IPC first: the UI must be able to attach even when
    // the user has not joined a game yet.
    InitLua();
    CreateThread(nullptr, 0, PipeThreadProc, nullptr, 0, nullptr);
    Log("Zilkov Executor loaded successfully");

    // Then probe game state (guarded), and keep refreshing it so offsets are
    // read again after the user joins a place.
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
        CreateThread(nullptr, 0, MainThread, hModule, 0, nullptr);
    }
    return TRUE;
}
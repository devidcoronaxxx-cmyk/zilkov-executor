// Context for luaD_rawrunprotected execution
static struct ExecContext {
    const char* source;
    int loadResult;
    int pcallResult;
} g_execContext;

// Static C function for luaD_rawrunprotected (__cdecl)
// This runs on Roblox's main thread inside the protected call
static int __cdecl ExecFunc(void* L, void* ud) {
    ExecContext* ctx = (ExecContext*)ud;
    if (!ctx || !ctx->source) return -1;
    
    HMODULE hMod = GetModuleHandleA("RobloxPlayerBeta.exe");
    if (!hMod) return -2;
    uintptr_t base = (uintptr_t)hMod;
    
    // Roblox's Lua API - use verified offsets
    typedef int(__cdecl* LuaLoadStringFn)(void* L, const char* s);
    typedef int(__cdecl* LuaPcallFn)(void* L, int nargs, int nresults, int errfunc);
    
    LuaLoadStringFn loadFn = (LuaLoadStringFn)(base + 0x255B230);  // luaL_loadstring
    LuaPcallFn pcallFn = (LuaPcallFn)(base + 0x254D740);           // lua_pcall
    
    ctx->loadResult = loadFn(L, ctx->source);
    if (ctx->loadResult == 0) {
        ctx->pcallResult = pcallFn(L, 0, 0, 0);
    }
    return 0;
}

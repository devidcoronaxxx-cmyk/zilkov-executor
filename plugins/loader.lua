-- Plugin loader with hot-reload support
local plugins = {}

function requirePlugin(name)
  if not plugins[name] then
    local success, module = pcall(require, "plugins." .. name)
    if success then
      plugins[name] = module
    else
      error("Failed to load plugin: " .. tostring(module))
    end
  end
  return plugins[name]
end

function hotReloadPlugin(name)
  if plugins[name] then
    package.loaded["plugins." .. name] = nil
    require(name)  -- Re-load with hot-reload
  end
end

return {
  plugins = plugins,
  requirePlugin = requirePlugin,
  hotReloadPlugin = hotReloadPlugin
}
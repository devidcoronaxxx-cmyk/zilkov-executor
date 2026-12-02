# Plugin System

## Structure
- `plugins/` directory contains .lua or .luau files
- Each file is a module with exported functions
- Hot-reload via `require` or `hotReloadPlugin`

## Basic Usage
```lua
local loader = require("loader")
loader.requirePlugin("example")  -- Load example.lua
plugins.example.sayHello()  -- Call function
```

## Hot-Reload
```lua
loader.hotReloadPlugin("example")  -- Reload example.lua
```
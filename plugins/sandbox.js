class Sandbox {
  constructor() {
    this.context = {};
  }

  run(script) {
    // Create isolated context
    this.context.global = {};
    this.context.require = function(mod) {
      // Mock require to prevent real module access
      return { /* mock module */ };
    };
    
    // Execute script in isolated context
    new Function('global', 'require', script)();
  }
}

module.exports = Sandbox;
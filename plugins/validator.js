class Validator {
  constructor() {
    this.sandbox = require('./sandbox');
  }

  validate(script) {
    // Check for malicious patterns
    const forbiddenPatterns = [
      /require\s*['"].*['"]/,
      /os\./,
      /process\./,
      /socket\./,
      /child_process/
    ];
    
    for (const pattern of forbiddenPatterns) {
      if (pattern.test(script)) {
        throw new Error('Script contains forbidden operations');
      }
    }

    // Run in sandbox
    try {
      this.sandbox.run(script);
      return true;
    } catch (err) {
      throw new Error('Validation failed: ' + err.message);
    }
  }
}

module.exports = Validator;
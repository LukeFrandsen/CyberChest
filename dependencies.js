const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);
async function detectNmap(candidates = ['nmap', '/opt/homebrew/bin/nmap', '/usr/local/bin/nmap', '/usr/bin/nmap']) {
  for (const binary of candidates) {
    try { const { stdout } = await run(binary, ['--version'], { timeout: 5000, maxBuffer: 65536 }); return { binary, version: stdout.split('\n')[0] }; } catch {}
  }
  throw new Error('Nmap was not found. Install Nmap (macOS: brew install nmap), then restart CyberChest.');
}
module.exports = { detectNmap };

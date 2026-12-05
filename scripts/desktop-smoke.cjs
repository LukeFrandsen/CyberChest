// Runs real Electron workflows against isolated disposable projects, never user data.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const delay = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cyberchest-desktop-'));
  const executable = process.env.CYBERCHEST_TEST_APP || require('electron');
  const port = Number(process.env.CYBERCHEST_TEST_PORT || 9334);
  const launch = () => spawn(executable, [...(process.env.CYBERCHEST_TEST_APP ? [] : ['.']), '--remote-debugging-port=' + port, '--user-data-dir=' + path.join(root, 'profile')], { cwd: path.join(__dirname, '..'), env: { ...process.env, CYBERCHEST_PROJECTS_ROOT: path.join(root, 'projects') }, stdio: ['ignore', 'ignore', 'pipe'] });
  let child, ws, id = 0; const pending = new Map(); const evidence = [];
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const key = ++id; const timer = setTimeout(() => { pending.delete(key); reject(new Error('Timed out: ' + method)); }, 45000);
    pending.set(key, message => { clearTimeout(timer); message.error ? reject(Error(message.error.message)) : resolve(message.result); }); ws.send(JSON.stringify({ id: key, method, params }));
  });
  async function connect() {
    child = launch(); child.stderr.on('data', () => {});
    let tab;
    for (let i = 0; i < 200; i++) {
      try { tab = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find(t => t.type === 'page'); if (tab) break; } catch {}
      await delay(100);
    }
    if (!tab) throw Error('Desktop did not start.');
    ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    ws.onmessage = event => { const message = JSON.parse(event.data); if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); } };
    ws.onclose = () => { for (const resolve of pending.values()) resolve({ error: { message: 'Desktop connection closed' } }); pending.clear(); };
    for (let i = 0; i < 200; i++) {
      try { if (await evaluate("typeof byId === 'function' && typeof starting !== 'undefined' && !starting && !!window.cyberChest")) return; } catch {}
      await delay(100);
    }
    throw Error('Renderer did not become ready.');
  }
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  async function close() {
    const active = child; if (!active || active.exitCode !== null) return;
    const exit = new Promise(resolve => active.once('exit', resolve));
    await call('Browser.close').catch(() => {}); ws?.close();
    await Promise.race([exit, delay(5000)]); if (active.exitCode === null) active.kill('SIGTERM');
  }
  try {
    await connect();
    const initial = await evaluate(await fs.readFile(path.join(__dirname, 'desktop-workflows.js'), 'utf8')); evidence.push(...initial.evidence);
    const extra = await evaluate(await fs.readFile(path.join(__dirname, 'desktop-errors.js'), 'utf8')); evidence.push(...extra.evidence);
    await close(); await connect();
    const persisted = await evaluate(`(async()=>{await loadProjects();await selectProject(${JSON.stringify(initial.projectId)});await openNote(${JSON.stringify(initial.note)});return byId('note-content').value.includes('CyberChest note revised 456')&&byId('note-content').value.includes('Nmap scan')})()`);
    if (!persisted) throw Error('Journal failed after full application restart');
    evidence.push('M08 journal and saved scan text persist after full application restart');
    const result = { date: new Date().toISOString(), executable, evidence };
    await fs.mkdir(path.join(__dirname, '../test-results'), { recursive: true });
    await fs.writeFile(path.join(__dirname, '../test-results/desktop.json'), JSON.stringify(result, null, 2));
    await evaluate("switchTool('notes')"); await delay(100);
    const shot = await call('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(__dirname, '../test-results/desktop.png'), Buffer.from(shot.data, 'base64'));
    console.log(JSON.stringify(result, null, 2));
  } finally { await close(); await fs.rm(root, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });

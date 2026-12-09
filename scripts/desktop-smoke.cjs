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
  const launch = () => spawn(executable, [...(process.env.CYBERCHEST_TEST_APP ? [] : ['.']), '--inspect=' + (port + 1), '--remote-debugging-port=' + port, '--user-data-dir=' + path.join(root, 'profile')], { cwd: path.join(__dirname, '..'), env: { ...process.env, CYBERCHEST_PROJECTS_ROOT: path.join(root, 'projects') }, stdio: ['ignore', 'ignore', 'pipe'] });
  let child, ws, mainWs, mainEvaluate, id = 0; const pending = new Map(); const evidence = [];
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
  async function configureProjectAdapters() {
    const targets = await (await fetch('http://127.0.0.1:' + (port + 1) + '/json/list')).json();
    mainWs = new WebSocket(targets[0].webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { mainWs.onopen = resolve; mainWs.onerror = reject; });
    let serial = 0; const requests = new Map();
    mainWs.onmessage = event => { const message = JSON.parse(event.data); if (message.id) { requests.get(message.id)?.(message); requests.delete(message.id); } };
    mainEvaluate = expression => new Promise((resolve, reject) => {
      const requestId = ++serial, timeout = setTimeout(() => { requests.delete(requestId); reject(Error('Main inspector timeout')); }, 10000);
      requests.set(requestId, message => { clearTimeout(timeout); if (message.error || message.result.exceptionDetails) reject(Error(JSON.stringify(message))); else resolve(message.result.result.value); });
      mainWs.send(JSON.stringify({ id: requestId, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
    await fs.mkdir(path.join(root, 'test-trash'), { recursive: true });
    // Only the test process is adapted. No production test hooks or user data.
    await mainEvaluate(`globalThis.ccTestNativeTrash=process.mainModule.require('electron').shell.trashItem;
      globalThis.ccTestSaveResult={canceled:true};
      process.mainModule.require('electron').dialog.showSaveDialog=async()=>globalThis.ccTestSaveResult;
      process.mainModule.require('electron').shell.trashItem=async folder=>{
        await process.mainModule.require('node:fs/promises').rename(folder,process.mainModule.require('node:path').join(${JSON.stringify(path.join(root, 'test-trash'))},process.mainModule.require('node:path').basename(folder)));
      };true`);
  }
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  async function close() {
    const active = child; if (!active || active.exitCode !== null) return;
    const exit = new Promise(resolve => active.once('exit', resolve));
    await call('Browser.close').catch(() => {}); ws?.close(); mainWs?.close();
    await Promise.race([exit, delay(5000)]); if (active.exitCode === null) active.kill('SIGTERM');
  }
  try {
    await connect();
    const initial = await evaluate(await fs.readFile(path.join(__dirname, 'desktop-workflows.js'), 'utf8')); evidence.push(...initial.evidence);
    const extra = await evaluate(await fs.readFile(path.join(__dirname, 'desktop-errors.js'), 'utf8')); evidence.push(...extra.evidence);
    await configureProjectAdapters();
    const actions = await evaluate(await fs.readFile(path.join(__dirname, 'desktop-project-actions.js'), 'utf8')); evidence.push(...actions.evidence);
    await fs.mkdir(path.join(__dirname, '../test-results'), { recursive: true });
    const dialogShot = await call('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(__dirname, '../test-results/project-delete-dialog.png'), Buffer.from(dialogShot.data, 'base64'));
    // Escape closes the modal and preserves the project, like Cancel.
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await delay(50);
    if (await evaluate('deleteProjectDialog.open')) throw Error('Escape did not close deletion dialog');
    evidence.push('Escape cancels project deletion');
    const reportPath = path.join(root, 'Final Project Report.md');
    await mainEvaluate(`globalThis.ccTestSaveResult={canceled:false,filePath:${JSON.stringify(reportPath)}};true`);
    await evaluate(`(async()=>{byId('export-project').click();for(let i=0;i<200&&projectActionBusy;i++)await new Promise(r=>setTimeout(r,25));if(!byId('global-status').textContent.includes('report exported'))throw Error('Standalone export failed');return true})()`);
    evidence.push('standalone report export leaves original project intact');
    await evaluate(`(async()=>{byId('delete-project').click();for(let i=0;i<100&&!deleteProjectDialog.open;i++)await new Promise(r=>setTimeout(r,25));byId('delete-project-confirmation').value='Final Export Demo';byId('delete-project-confirmation').dispatchEvent(new Event('input'));byId('export-delete-project').click();for(let i=0;i<200&&projectActionBusy;i++)await new Promise(r=>setTimeout(r,25));if(deleteProjectDialog.open||activeProjectId||currentNote||!byId('note-editor').hidden||!byId('project-form').hidden||byId('notes-project').value||byId('nmap-project').value)throw Error('Deleted project UI did not clear');return true})()`);
    const report = await fs.readFile(reportPath, 'utf8');
    if (!report.includes('Overview') || !report.includes('Unicode café') || !report.includes('Saved final edit.') || !report.includes('Table of contents')) throw Error('Incomplete combined report');
    await fs.access(path.join(root, 'test-trash', actions.projectId, 'project.json'));
    evidence.push('export-then-delete produces complete external report and clears selection, editor and project form');
    // Exercise Electron's real OS Trash integration once, on a generated fixture.
    await mainEvaluate(`process.mainModule.require('electron').shell.trashItem=globalThis.ccTestNativeTrash;true`);
    const plainDeleted = await evaluate(`(async()=>{const p=await api.createProject({name:'Disposable Delete Check'});await loadProjects();await selectProject(p.project.id);byId('delete-project').click();for(let i=0;i<100&&!deleteProjectDialog.open;i++)await new Promise(r=>setTimeout(r,25));byId('delete-project-confirmation').value=p.project.name;byId('delete-project-confirmation').dispatchEvent(new Event('input'));byId('confirm-delete-project').click();for(let i=0;i<200&&projectActionBusy;i++)await new Promise(r=>setTimeout(r,25));if(deleteProjectDialog.open||!(await api.listProjects()).ok||(await api.projectDetails(p.project.id)).ok)throw Error('OS Trash deletion failed');return p.project.id})()`);
    evidence.push('Delete project moves a disposable fixture through real Electron OS Trash integration');
    // Remove only this known test fixture, never other Trash contents.
    await fs.rm(path.join(os.homedir(), '.Trash', plainDeleted), { recursive: true, force: true });
    await close(); await connect();
    const deletedAbsent = await evaluate(`(async()=>{const result=await api.listProjects();return !result.projects.some(p=>p.id===${JSON.stringify(actions.projectId)})})()`);
    if(!deletedAbsent) throw Error('Deleted project returned after restart');
    evidence.push('deleted project stays absent after full application restart');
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

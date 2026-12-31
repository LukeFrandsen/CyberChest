const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
test('trusted IPC persists notes, protects duplicates, handles export cancellation and project-open errors', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cc-ipc-'));
  const handlers = new Map(), lifecycle = new Map(); let win, cancel = false;
  const dialogs = { showSaveDialog: async () => ({ canceled: cancel, filePath: path.join(root, 'export.md') }), showMessageBoxSync: () => 0 };
  class Window {
    constructor() {
      win = this;
      this.webContents = { mainFrame: { url: '' }, session: { setPermissionRequestHandler() {} }, setWindowOpenHandler() {}, on() {}, send() {}, isDestroyed: () => false };
    }
    on() {} loadURL(url) { this.webContents.mainFrame.url = url; } isDestroyed() { return false; }
  }
  const electron = {
    BrowserWindow: Window, ipcMain: { handle: (name, fn) => handlers.set(name, fn), on() {} },
    shell: { openPath: async () => 'Test folder access denied' }, dialog: dialogs,
    app: { getPath: () => root, whenReady: () => Promise.resolve(), on: (name, fn) => lifecycle.set(name, fn), quit() {} }
  };
  const mainFile = path.join(__dirname, '../main.js'), realRequire = createRequire(mainFile);
  try {
    vm.runInNewContext(await fs.readFile(mainFile, 'utf8'), {
      require: name => name === 'electron' ? electron : realRequire(name),
      __dirname: path.dirname(mainFile), process: { platform: process.platform, env: { ...process.env, CYBERCHEST_PROJECTS_ROOT: path.join(root, 'projects') } },
      setInterval, clearInterval, setTimeout, clearTimeout, console
    }, { filename: mainFile });
    await new Promise(resolve => setImmediate(resolve));
    const event = { sender: win.webContents, senderFrame: win.webContents.mainFrame };
    const invoke = (name, input) => handlers.get(name)(event, input);
    await assert.rejects(handlers.get('projects:list')({ sender: {} }), /Untrusted/);
    const project = await invoke('projects:create', { name: 'Test' }); assert.equal(project.ok, true);
    const input = { projectId: project.project.id, name: 'Entry', content: '# Entry\nPersistent content' };
    assert.equal((await invoke('notes:save', input)).ok, true);
    assert.equal((await invoke('notes:save', { ...input, content: 'overwrite' })).ok, false);
    assert.equal((await invoke('notes:read', input)).content, input.content);
    assert.equal((await invoke('notes:export', input)).ok, true);
    assert.equal(await fs.readFile(path.join(root, 'export.md'), 'utf8'), input.content);
    const screenshot = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=';
    const image = await invoke('notes:image-save', {projectId:project.project.id,data:screenshot});
    assert.equal(image.ok,true);
    assert.equal((await invoke('notes:image-read',{projectId:project.project.id,relative:image.relative})).data,screenshot);
    const other = await invoke('projects:create',{name:'Other'});
    assert.equal((await invoke('notes:image-read',{projectId:other.project.id,relative:image.relative})).ok,false);
    const messages = [{role:'user',content:'Screenshot evidence',images:[screenshot]}];
    const memory={goal:'Test objective',style:'quick',contextSize:4096};
    assert.equal((await invoke('ai:history-save',{projectId:project.project.id,messages,memory})).ok,true);
    const savedChat=await invoke('ai:history-read',project.project.id);
    assert.equal(savedChat.memory.goal,memory.goal);
    assert.equal(savedChat.memory.style,memory.style);
    assert.equal(savedChat.memory.contextSize,4096);
    assert.ok(!(await invoke('ai:history-read',other.project.id)).memory?.goal);
    assert.deepEqual(JSON.parse(JSON.stringify((await invoke('ai:history-read',project.project.id)).messages)),messages);
    assert.equal((await invoke('ai:history-read',other.project.id)).messages.length,0);
    assert.equal((await invoke('ai:history-save',{projectId:project.project.id,messages:[{role:'system',content:'invalid'}]})).ok,false);
    await fs.rm(path.join(root,'projects',other.project.id),{recursive:true,force:true});
    await assert.rejects(handlers.get('notes:image-save')({sender:{}},{}),/Untrusted/);
    cancel = true; assert.equal((await invoke('notes:export', input)).cancelled, true);
    assert.equal((await invoke('projects:open-folder', project.project.id)).error, 'Test folder access denied');
    await fs.mkdir(path.join(root, 'projects/broken')); await fs.writeFile(path.join(root, 'projects/broken/project.json'), '{broken');
    const listed = await invoke('projects:list'); assert.equal(listed.projects.length, 1); assert.equal(listed.warnings.length, 1);
    assert.equal((await invoke('nmap:preview', { target: ' .. invalid', preset: 'basic' })).ok, false);
    assert.equal((await invoke('nmap:cancel')).ok, false);
    assert.ok(lifecycle.has('will-quit')); assert.ok(!lifecycle.has('before-quit'));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

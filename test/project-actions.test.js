const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

test('project report and deletion IPC preserve data, validate confirmation and serialize mutations', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cc-project-actions-'));
  const projectsRoot = path.join(root, 'projects'), trash = path.join(root, 'trash');
  await fs.mkdir(trash);
  const handlers = new Map(); let win, pickerCalls = 0, trashCalls = 0, trashFails = false, onPick;
  let saveResult = { canceled: false, filePath: path.join(root, 'report.md') };
  class Window {
    constructor() { win = this; this.webContents = { mainFrame: { url: '' }, session: { setPermissionRequestHandler() {} }, setWindowOpenHandler() {}, on() {}, send() {}, isDestroyed: () => false }; }
    on() {} loadURL(url) { this.webContents.mainFrame.url = url; } isDestroyed() { return false; }
  }
  const electron = {
    BrowserWindow: Window, ipcMain: { handle: (name, fn) => handlers.set(name, fn), on() {} },
    shell: { trashItem: async folder => { trashCalls++; if (trashFails) throw Error('Test trash unavailable'); await fs.rename(folder, path.join(trash, path.basename(folder))); } },
    dialog: { showSaveDialog: async () => { pickerCalls++; if (onPick) await onPick(); return saveResult; } },
    app: { getPath: () => root, whenReady: () => Promise.resolve(), on() {}, quit() {} }
  };
  const mainFile = path.join(__dirname, '../main.js'), realRequire = createRequire(mainFile);
  try {
    vm.runInNewContext(await fs.readFile(mainFile, 'utf8'), {
      require: name => name === 'electron' ? electron : realRequire(name), __dirname: path.dirname(mainFile),
      process: { platform: process.platform, env: { ...process.env, CYBERCHEST_PROJECTS_ROOT: projectsRoot } },
      setInterval, clearInterval, setTimeout, clearTimeout, console
    }, { filename: mainFile });
    await new Promise(resolve => setImmediate(resolve));
    const event = { sender: win.webContents, senderFrame: win.webContents.mainFrame };
    const invoke = (name, input) => handlers.get(name)(event, input);
    const create = async name => { const result = await invoke('projects:create', { name, target: '127.0.0.1', description: 'Final demonstration' }); assert.equal(result.ok, true); return result.project; };
    const a = await create('Final Demo'), b = await create('Keep Me');
    const folder = path.join(projectsRoot, a.id);
    const deletion = { id: a.id, confirmationName: a.name };
    await invoke('notes:save', { projectId: a.id, name: 'Zulu', content: '# Zulu\nLast note' });
    await invoke('notes:save', { projectId: a.id, name: 'Alpha', content: '# Alpha\nFirst note' });
    await fs.writeFile(path.join(folder, 'files', 'keep.bin'), 'attachment');

    await t.test('untrusted requests, incorrect confirmation, invalid IDs and symlink projects cannot delete', async () => {
      await assert.rejects(handlers.get('projects:delete')({ sender: {} }, deletion), /Untrusted/);
      for (const input of [undefined, { id: a.id }, { ...deletion, confirmationName: 'final demo' }, { ...deletion, id: '../escape' }, { ...deletion, id: 'missing' }]) assert.equal((await invoke('projects:delete', input)).ok, false);
      await fs.symlink(folder, path.join(projectsRoot, 'linked'));
      assert.equal((await invoke('projects:delete', { id: 'linked', confirmationName: a.name })).ok, false);
      assert.equal(trashCalls, 0); assert.equal(pickerCalls, 0);
    });
    await t.test('report export includes all saved notes in order and preserves project', async () => {
      assert.equal((await invoke('projects:export', a.id)).ok, true);
      const report = await fs.readFile(saveResult.filePath, 'utf8');
      assert.ok(report.includes('Final Demo') && report.includes('First note') && report.includes('Last note'));
      assert.ok(report.indexOf('Alpha') < report.indexOf('Zulu')); assert.equal(trashCalls, 0);
      assert.equal((await invoke('projects:details', a.id)).notes.length, 2);
    });
    await t.test('cancelled or failed export-before-delete never deletes', async () => {
      saveResult = { canceled: true };
      assert.equal((await invoke('projects:delete', { ...deletion, exportFirst: true })).cancelled, true);
      assert.equal((await invoke('projects:export', a.id)).cancelled, true);
      saveResult = { canceled: false, filePath: path.join(root, 'missing', 'report.md') };
      assert.equal((await invoke('projects:delete', { ...deletion, exportFirst: true })).ok, false);
      assert.equal(trashCalls, 0); assert.equal((await invoke('projects:details', a.id)).ok, true);
    });
    await t.test('report destinations inside project storage and symlink aliases are rejected', async () => {
      await fs.symlink(folder, path.join(root, 'alias'));
      for (const destination of [path.join(folder, 'report.md'), path.join(root, 'alias', 'report.md'), path.join(projectsRoot, b.id, 'report.md')]) {
        saveResult = { canceled: false, filePath: destination };
        const result = await invoke('projects:delete', { ...deletion, exportFirst: true });
        assert.equal(result.ok, false); assert.match(result.error, /outside/);
        await assert.rejects(fs.stat(destination), /ENOENT/);
      }
      assert.equal(trashCalls, 0);
    });
    await t.test('renaming during picker requires fresh confirmation and trash failure preserves folder', async () => {
      saveResult = { canceled: false, filePath: path.join(root, 'report.md') };
      onPick = async () => { await invoke('projects:update', { id: a.id, name: 'Renamed Demo' }); };
      const result = await invoke('projects:delete', { ...deletion, exportFirst: true });
      assert.equal(result.ok, false); assert.match(result.error, /name changed/); assert.equal(trashCalls, 0);
      onPick = null; trashFails = true;
      const failure = await invoke('projects:delete', { id: a.id, confirmationName: 'Renamed Demo', exportFirst: true });
      assert.equal(failure.ok, false); assert.match(failure.error, /Report saved/);
      assert.ok((await fs.readFile(saveResult.filePath, 'utf8')).includes('First note'));
      assert.equal((await invoke('projects:details', a.id)).ok, true); trashFails = false;
    });
    await t.test('concurrent detail loads and note saves cannot recreate a deleted folder', async () => {
      const c = await create('Concurrent Delete');
      const [deleted] = await Promise.all([
        invoke('projects:delete', { id: c.id, confirmationName: c.name }),
        invoke('projects:details', c.id),
        invoke('notes:save', { projectId: c.id, name: 'Concurrent', content: 'save raced with deletion' })
      ]);
      assert.equal(deleted.ok, true);
      await assert.rejects(fs.stat(path.join(projectsRoot, c.id)), /ENOENT/);
      assert.equal((await invoke('projects:details', b.id)).ok, true);
    });
    await t.test('export-then-delete keeps external report, removes whole project and cannot resurrect through queued reads/saves', async () => {
      const result = await invoke('projects:delete', { id: a.id, confirmationName: 'Renamed Demo', exportFirst: true });
      assert.equal(result.ok, true); assert.equal(result.exported, true);
      assert.ok((await fs.readFile(saveResult.filePath, 'utf8')).includes('First note'));
      assert.equal(await fs.readFile(path.join(trash, a.id, 'files', 'keep.bin'), 'utf8'), 'attachment');
      const [details, save] = await Promise.all([
        invoke('projects:details', a.id), invoke('notes:save', { projectId: a.id, name: 'Late', content: 'late' })
      ]);
      assert.equal(details.ok, false); assert.equal(save.ok, false);
      await assert.rejects(fs.stat(folder), /ENOENT/);
      const listed = await invoke('projects:list'); assert.deepEqual(Array.from(listed.projects, p => p.id), [b.id]);
      assert.equal((await invoke('projects:details', b.id)).ok, true);
    });
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

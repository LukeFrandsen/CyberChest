const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { saveNote, safeSegment, atomicWrite, serialized } = require('../storage');
test('names reject traversal after trimming', () => {
  for (const name of [' .. ', '.', '/', 'a/b', 'a\\b', '\0', '', ' ']) assert.throws(() => safeSegment(name));
});
test('notes persist, reject duplicate creation and stale edits, and preserve originals on rename', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cc-notes-'));
  await fs.mkdir(path.join(dir, 'notes'));
  try {
    assert.equal(await saveNote(dir, { name: 'Test', content: 'one' }), 'Test.md');
    await assert.rejects(saveNote(dir, { name: 'Test', content: 'lost' }), /already exists/);
    await saveNote(dir, { name: 'Test.md', originalName: 'Test.md', expectedContent: 'one', content: 'two' });
    assert.equal(await fs.readFile(path.join(dir, 'notes/Test.md'), 'utf8'), 'two');
    await assert.rejects(saveNote(dir, { name: 'Test.md', originalName: 'Test.md', expectedContent: 'one', content: 'lost' }), /changed on disk/);
    await saveNote(dir, { name: 'Copy', originalName: 'Test.md', content: 'copy' });
    assert.equal(await fs.readFile(path.join(dir, 'notes/Test.md'), 'utf8'), 'two');
    await assert.rejects(saveNote(dir, { name: 'Copy', originalName: 'Test.md', content: 'lost' }), /already exists/);
    const file = path.join(dir, 'counter.json'); await atomicWrite(file, '0');
    await Promise.all(Array.from({length: 20}, () => serialized(async () => { const n = Number(await fs.readFile(file, 'utf8')); await atomicWrite(file, String(n + 1)); })));
    assert.equal(await fs.readFile(file, 'utf8'), '20');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
function safeSegment(value, label = 'Name') {
  if (typeof value !== 'string') throw new Error(label + ' is invalid.');
  const name = value.trim();
  if (!name || name === '.' || name === '..' || /[\x00-\x1f/\\]/.test(name) || name.length > 255) throw new Error(label + ' is invalid.');
  return name;
}
async function atomicWrite(file, content) {
  const temp = path.join(path.dirname(file), '.' + randomUUID() + '.tmp');
  try {
    const handle = await fs.open(temp, 'wx', 0o600);
    try { await handle.writeFile(content, 'utf8'); await handle.sync(); } finally { await handle.close(); }
    await fs.rename(temp, file);
  } finally { await fs.rm(temp, { force: true }); }
}
// Serialize read/modify/write operations so rapid saves cannot lose each other.
let pending = Promise.resolve();
function serialized(task) { const next = pending.then(task); pending = next.catch(() => {}); return next; }
async function saveNote(folder, input) {
  const requested = safeSegment(input.name, 'Note name');
  const name = /\.md$/i.test(requested) ? requested : requested + '.md';
  const content = String(input.content ?? '');
  if (content.length > 5_000_000) throw new Error('Note is too large.');
  const file = path.join(folder, 'notes', name);
  if (!input.originalName || name !== input.originalName) {
    // Exclusive creation prevents both duplicate creation and rename-overwrite.
    try { await fs.writeFile(file, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 }); }
    catch (error) { if (error.code === 'EEXIST') throw new Error('A note with that name already exists. Choose another name.'); throw error; }
  } else {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Note must be a regular file.');
    const existing = await fs.readFile(file, 'utf8');
    if (typeof input.expectedContent !== 'string' || existing !== input.expectedContent) throw new Error('This note changed on disk. Reopen it before saving; your edits are still in the editor.');
    await atomicWrite(file, content);
  }
  // A changed title intentionally creates a copy, preserving the original note.
  return name;
}
module.exports = { safeSegment, atomicWrite, serialized, saveNote };

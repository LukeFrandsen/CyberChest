const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');

// Metadata and filenames are prose, while each note body remains Markdown.
function escapeMarkdown(value) {
  return String(value ?? '').replace(/\\/g, '\\\\')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/([`*_{}\[\]()#+.!|~-])/g, '\\$1');
}
function field(value) {
  const text = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  return escapeMarkdown(text || 'Not specified');
}
function compareNames(a, b) {
  const left = a.toLowerCase(), right = b.toLowerCase();
  return left < right ? -1 : left > right ? 1 : a < b ? -1 : a > b ? 1 : 0;
}

async function buildProjectReport(folder, metadata, exportedAt = new Date().toISOString()) {
  const notesFolder = path.join(folder, 'notes');
  const directory = await fs.lstat(notesFolder);
  if (directory.isSymbolicLink() || !directory.isDirectory()) throw new Error('Notes must be a regular folder.');
  const entries = await fs.readdir(notesFolder);
  const names = entries.filter(name => /\.md$/i.test(name)).sort(compareNames);
  const notes = [];
  for (const name of names) {
    const file = path.join(notesFolder, name);
    const stat = await fs.lstat(file);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('Note must be a regular file: ' + name);
    // Do not follow a note replaced by a symlink between lstat and open.
    let handle;
    try {
      handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
      if (!(await handle.stat()).isFile()) throw new Error('Note must be a regular file: ' + name);
      notes.push({ name, content: await handle.readFile('utf8') });
    } catch (error) {
      throw new Error('Could not read note ' + name + ': ' + error.message);
    } finally { if (handle) await handle.close(); }
  }
  const lines = [
    '# ' + field(metadata?.name), '',
    '## Project details', '',
    '- **Target / scope:** ' + field(metadata?.target),
    '- **Status:** ' + field(metadata?.status),
    '- **Created:** ' + field(metadata?.createdAt),
    '- **Updated:** ' + field(metadata?.updatedAt),
    '- **Exported:** ' + field(exportedAt), '',
    '### Description', '',
    escapeMarkdown(String(metadata?.description ?? '').trim() || 'No description provided.'), '',
    '## Table of contents', ''
  ];
  if (!notes.length) lines.push('No saved notes in this project.', '');
  else {
    notes.forEach(({ name }, index) => lines.push('- [' + (index + 1) + '. ' + field(name) + '](#note-' + (index + 1) + ')'));
    lines.push('');
    notes.forEach(({ name, content }, index) => {
      lines.push('---', '', '<a id="note-' + (index + 1) + '"></a>', '', '## ' + (index + 1) + '. ' + field(name), '', content, '');
    });
  }
  return lines.join('\n');
}

module.exports = { buildProjectReport };

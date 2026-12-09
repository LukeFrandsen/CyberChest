const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { buildProjectReport } = require('../project-report');

async function fixture(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'cc-project-report-'));
  await fs.mkdir(path.join(folder, 'notes'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  return folder;
}
const metadata = { name: 'Final Demo', target: '127.0.0.1', status: 'Complete', description: 'A final project.', createdAt: '2026-12-01', updatedAt: '2026-12-09' };

test('report escapes metadata, preserves complete note bodies, orders filenames and gives unique anchors', async t => {
  const folder = await fixture(t);
  const files = { 'beta.MD': '## Beta\n\n`command`\n', 'Alpha.md': '# Alpha\n\n[link](https://example.com)\n\n', 'Résumé.md': 'Unicode: café 漢字 🚀', 'zeta.md': '# Alpha\nRepeated body heading', 'notes.txt': 'EXCLUDED TXT' };
  for (const [name, content] of Object.entries(files)) await fs.writeFile(path.join(folder, 'notes', name), content);
  await fs.mkdir(path.join(folder, 'scans'));
  await fs.writeFile(path.join(folder, 'scans', 'scan.md'), 'EXCLUDED SCAN');
  const report = await buildProjectReport(folder, { ...metadata, name: '[Demo](bad) <script>', target: 'x\n# fake', description: '**bold**\n<script> & [link](bad)' }, '2026-12-09T12:00:00Z');
  assert.ok(report.startsWith('# \\[Demo\\]\\(bad\\) &lt;script&gt;'));
  assert.ok(report.includes('x \\# fake'));
  assert.ok(report.includes('\\*\\*bold\\*\\*\n&lt;script&gt; &amp; \\[link\\]\\(bad\\)'));
  assert.ok(report.includes('**Exported:** 2026\\-12\\-09T12:00:00Z'));
  for (const [name, content] of Object.entries(files)) if (/\.md$/i.test(name)) assert.ok(report.includes('\n\n' + content + '\n'), name);
  assert.ok(report.indexOf('1. Alpha') < report.indexOf('2. beta'));
  assert.ok(report.indexOf('2. beta') < report.indexOf('3. Résumé'));
  assert.ok(report.indexOf('3. Résumé') < report.indexOf('4. zeta'));
  assert.equal((report.match(/<a id="note-\d+"><\/a>/g) || []).length, 4);
  for (let n = 1; n <= 4; n++) assert.ok(report.includes('](#note-' + n + ')'));
  assert.ok(!report.includes('EXCLUDED'));
});

test('empty projects export details and an explicit empty state', async t => {
  const folder = await fixture(t);
  const report = await buildProjectReport(folder, metadata, 'fixed timestamp');
  for (const value of ['Final Demo', 'Complete', 'A final project', 'fixed timestamp', 'No saved notes']) assert.ok(report.includes(value));
  assert.ok(!report.includes('<a id="note-'));
  const defaults = await buildProjectReport(folder, {});
  assert.ok(defaults.includes('Not specified'));
  assert.ok(defaults.includes('No description provided'));
});

test('notes directory symlinks are rejected', async t => {
  const folder = await fixture(t);
  const outside = path.join(folder, 'outside'); await fs.mkdir(outside);
  await fs.rm(path.join(folder, 'notes'), { recursive: true });
  await fs.symlink(outside, path.join(folder, 'notes'));
  await assert.rejects(buildProjectReport(folder, metadata), /regular folder/);
});

test('symlink and nonregular Markdown entries are rejected rather than omitted', async t => {
  const folder = await fixture(t), notes = path.join(folder, 'notes');
  await fs.writeFile(path.join(folder, 'outside.md'), 'External private text');
  await fs.symlink(path.join(folder, 'outside.md'), path.join(notes, 'link.md'));
  await assert.rejects(buildProjectReport(folder, metadata), /regular file: link.md/);
  await fs.unlink(path.join(notes, 'link.md'));
  await fs.mkdir(path.join(notes, 'folder.MD'));
  await assert.rejects(buildProjectReport(folder, metadata), /regular file: folder.MD/);
});

test('an unreadable note fails the report instead of producing a partial export', async t => {
  if (typeof process.getuid === 'function' && process.getuid() === 0) { t.skip('root can read files regardless of permissions'); return; }
  const folder = await fixture(t), file = path.join(folder, 'notes', 'locked.md');
  await fs.writeFile(file, 'Do not silently omit me'); await fs.chmod(file, 0);
  t.after(() => fs.chmod(file, 0o600).catch(() => {}));
  await assert.rejects(buildProjectReport(folder, metadata), /Could not read note locked.md/);
});

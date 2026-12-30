const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { constants } = require('node:fs');
const MAX_IMAGE = 6 * 1024 * 1024;
const ASSET_RE = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;
function decodeImage(data) {
  if (typeof data !== 'string' || data.length > Math.ceil(MAX_IMAGE / 3) * 4 + 100)
    throw Error('Image exceeds the 6 MB limit.');
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
  if (!match || match[2].length % 4 !== 0) throw Error('Only PNG, JPEG and WebP images are supported.');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_IMAGE || bytes.toString('base64') !== match[2]) throw Error('Invalid image.');
  const [mime, ext] = [match[1], match[1] === 'jpeg' ? 'jpg' : match[1]];
  const valid = mime === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : mime === 'jpeg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    : bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP';
  if (!valid) throw Error('Image file signature does not match its type.');
  return { bytes, ext, mime, base64: match[2] };
}
async function regularDirectory(dir) {
  const stat = await fs.lstat(dir);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Attachment folder must be a regular directory.');
}
async function assetsDir(folder, create = false) {
  const notes = path.join(folder, 'notes'); await regularDirectory(notes);
  const assets = path.join(notes, 'assets');
  if (create) await fs.mkdir(assets, { recursive: true, mode: 0o700 });
  await regularDirectory(assets); return assets;
}
async function saveImage(folder, data) {
  const { bytes, ext } = decodeImage(data);
  const name = randomUUID() + '.' + ext;
  await fs.writeFile(path.join(await assetsDir(folder, true), name), bytes, { flag: 'wx', mode: 0o600 });
  return 'assets/' + name;
}
function assetName(relative) {
  if (typeof relative !== 'string' || !relative.startsWith('assets/') || !ASSET_RE.test(relative.slice(7))) throw Error('Invalid attachment path.');
  return relative.slice(7);
}
async function readImage(folder, relative) {
  const name = assetName(relative);
  const file = path.join(await assetsDir(folder), name);
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_IMAGE) throw Error('Invalid attachment.');
  const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  let bytes; try { bytes = await handle.readFile(); } finally { await handle.close(); }
  const ext = path.extname(name).slice(1);
  const data = 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext) + ';base64,' + bytes.toString('base64');
  decodeImage(data); return data;
}
function imageReferences(markdown) {
  return [...new Set([...String(markdown).matchAll(/!\[[^\]\n]*\]\((assets\/[0-9a-f-]{36}\.(?:png|jpg|webp))\)/g)].map(match => match[1]))];
}
async function exportImages(folder, markdown, destination) {
  const refs = imageReferences(markdown); if (!refs.length) return;
  const target = path.join(path.dirname(destination), 'assets');
  await fs.mkdir(target, { recursive: true, mode: 0o700 }); await regularDirectory(target);
  for (const relative of refs) {
    const name = assetName(relative), { bytes } = decodeImage(await readImage(folder, relative));
    const file = path.join(target, name);
    try { await fs.writeFile(file, bytes, { flag: 'wx', mode: 0o600 }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; const stat = await fs.lstat(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== bytes.length || !(await fs.readFile(file)).equals(bytes)) throw Error('Export attachment conflicts with an existing file.');
    }
  }
}
module.exports = { decodeImage, saveImage, readImage, imageReferences, exportImages, MAX_IMAGE };

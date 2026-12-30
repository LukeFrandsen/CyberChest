const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs=require('node:fs/promises'), os=require('node:os'), path=require('node:path');
const {decodeImage,saveImage,readImage,imageReferences,exportImages}=require('../image-assets');
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=';
test('attachments round trip, portable links, and export assets',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'cc-img-'));
  try {
    const project=path.join(root,'project'); await fs.mkdir(path.join(project,'notes'),{recursive:true});
    const exportDir=path.join(root,'export'); await fs.mkdir(exportDir);
    const ref=await saveImage(project,png);
    assert.match(ref,/^assets\/[a-f0-9-]+\.png$/);
    assert.equal(await readImage(project,ref),png);
    const text='![Screenshot]('+ref+')';
    assert.deepEqual(imageReferences(text),[ref]);
    await exportImages(project,text,path.join(exportDir,'note.md'));
    assert.deepEqual(await fs.readFile(path.join(exportDir,ref)),decodeImage(png).bytes);
    await assert.rejects(readImage(project,'assets/../project.json'),/Invalid attachment path/);
    await fs.rm(path.join(project,'notes',ref)); await fs.symlink(path.join(exportDir,ref),path.join(project,'notes',ref));
    await assert.rejects(readImage(project,ref),/Invalid attachment/);
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});
test('reject invalid images and references',()=>{
  assert.throws(()=>decodeImage('data:image/svg+xml;base64,PHN2Zz4='));
  assert.throws(()=>decodeImage('data:image/png;base64,YWJjZA=='));
  assert.deepEqual(imageReferences('![Outside](../test.png)'),[]);
});

const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const registry=require('../src/tools');
const {validateAction}=require('../agent-tools');
const {CAPABILITIES}=require('../local-ai');
const {scaffold}=require('../scripts/add-tool.cjs');
test('workbench shares a complete, unique registry with AI and validated navigation',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../src/index.html'),'utf8');
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const t of registry.tools){
    if(t.module) assert.ok(fs.existsSync(path.join(__dirname,'../src/tools',t.id+'.js')));
    else {assert.ok(ids.includes(t.id+'-workspace')); assert.ok(ids.includes(t.guide));}
    assert.equal(CAPABILITIES[t.id],t.capability);
    assert.equal(validateAction({action:'open_tab',tab:t.id},{mode:'interactive'}).tab,t.id);
  }
  assert.throws(()=>validateAction({action:'open_tab',tab:'invalid'},{mode:'interactive'}));
  assert.throws(()=>registry.catalog([...registry.tools,registry.tools[0]]));
});
test('tool generator creates working bundled module and rejects duplicates and path traversal',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cc-reg-'));
  try{
    fs.mkdirSync(path.join(root,'src'));
    const file=path.join(root,'src/tools.js');
    fs.copyFileSync(path.join(__dirname,'../src/tools.js'),file);
    const moduleFile=scaffold(root,'demo-tool','Demo');
    delete require.cache[require.resolve(file)];
    assert.ok(require(file).ids.includes('demo-tool'));
    const window={CCModules:{}},document={createElement:()=>({})};
    require('node:vm').runInNewContext(fs.readFileSync(moduleFile,'utf8'),{window,document});
    let view,project={name:'A'};
    const hooks=window.CCModules['demo-tool']({root:{append:n=>view=n},guide:{},project:()=>project});
    assert.match(view.textContent,/A$/);project={name:'B'};hooks.projectChanged();assert.match(view.textContent,/B$/);
    assert.throws(()=>scaffold(root,'demo-tool','Duplicate'));
    assert.throws(()=>scaffold(root,'../escape','Escape'));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

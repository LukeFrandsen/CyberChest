const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {createRequire} = require('node:module');
test('agent IPC requires one-time explicit approval, logs denial/success and resets on project changes', async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'cc-agent-ipc-'));
  const handlers=new Map(); let win, confirm=0, calls=0;
  const lab=path.join(root,'lab'); await fs.mkdir(lab); await fs.writeFile(path.join(lab,'test.txt'),'Approved test evidence');
  class Window {
    constructor(){win=this; this.webContents={mainFrame:{url:''},session:{setPermissionRequestHandler(){}},setWindowOpenHandler(){},on(){},send(){},isDestroyed:()=>false};}
    on(){} loadURL(url){this.webContents.mainFrame.url=url;} isDestroyed(){return false;}
  }
  const electron={BrowserWindow:Window,ipcMain:{handle:(name,fn)=>handlers.set(name,fn),on(){}},shell:{},dialog:{showMessageBox:async(_win,options)=>{calls++;assert.equal(options.defaultId,0);return {response:confirm};},showOpenDialog:async()=>({canceled:false,filePaths:[lab]})},app:{getPath:()=>root,getVersion:()=> '1.4.0',whenReady:()=>Promise.resolve(),on(){}}};
  const main=path.join(__dirname,'../main.js'), realRequire=createRequire(main);
  const realAI=realRequire('./local-ai');
  let incomplete=false;
  let content='```cyberchest-action\n{"action":"docs","query":"nmap"}\n```';
  try {
    vm.runInNewContext(await fs.readFile(main,'utf8'),{require:name=>name==='electron'?electron:name==='./local-ai'?{...realAI,chat:async({onFinish})=>{onFinish({incomplete});return content;}}:name==='./dependencies'?{detectNmap:async()=>({binary:'nmap'})}:realRequire(name),__dirname:path.dirname(main),process:{platform:process.platform,env:{CYBERCHEST_PROJECTS_ROOT:path.join(root,'projects')}},setInterval,clearInterval,setTimeout,clearTimeout,console,AbortController,fetch});
    await new Promise(resolve=>setImmediate(resolve));
    const event={sender:win.webContents,senderFrame:win.webContents.mainFrame};
    const invoke=(name,input)=>handlers.get(name)(event,input);
    const pr=(await invoke('projects:create',{name:'Lab',target:'127.0.0.1'})).project;
    const pr2=(await invoke('projects:create',{name:'Other'})).project;
    const args={projectId:pr.id,messages:[{role:'user',content:'test'}],model:'test'};
    await assert.rejects(handlers.get('ai:agent-approve')({sender:{}},'fake'),/Untrusted/);
    await invoke('ai:agent-configure',{projectId:pr.id,mode:'assistant'});
    assert.equal((await invoke('ai:chat',args)).proposal,null);
    assert.equal((await invoke('ai:agent-configure',{projectId:pr.id,mode:'read-only'})).ok,true);
    assert.equal((await invoke('ai:agent-folder',{projectId:pr.id})).ok,true);
    incomplete=true;
    const partial=await invoke('ai:chat',args);
    assert.equal(partial.incomplete,true);
    assert.equal(partial.proposal,null);
    incomplete=false;
    let p=(await invoke('ai:chat',args)).proposal;
    assert.ok(p.token);
    assert.equal((await invoke('ai:agent-approve','unrecognized')).ok,false);
    assert.equal(calls,0);
    assert.equal((await invoke('ai:agent-approve',p.token)).cancelled,true);
    assert.equal((await invoke('ai:agent-approve',p.token)).ok,false);
    assert.equal(calls,1);
    content='```cyberchest-action\n{"action":"read_file","path":"test.txt"}\n```';
    p=(await invoke('ai:chat',args)).proposal;
    confirm=1;
    const read=await invoke('ai:agent-approve',p.token);
    assert.equal(read.ok,true,read.error);
    assert.match(read.content,/Approved test evidence/);
    let entries=(await invoke('ai:agent-log',pr.id)).entries;
    assert.ok(entries.some(e=>e.status==='completed'));
    assert.ok(entries.some(e=>e.status==='declined'));
    assert.equal(JSON.stringify(entries).includes('Approved test evidence'),false);
    p=(await invoke('ai:chat',args)).proposal;
    await invoke('ai:agent-configure',{projectId:pr2.id,mode:'assistant'});
    assert.equal((await invoke('ai:agent-approve',p.token)).ok,false);
    assert.equal((await invoke('ai:agent-log',pr2.id)).entries.length,0);
  } finally {await fs.rm(root,{recursive:true,force:true});}
});

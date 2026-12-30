// Real Electron UI test with mocked loopback model responses and disposable storage.
const fs=require('node:fs/promises'), os=require('node:os'), path=require('node:path');
const {spawn}=require('node:child_process');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=';
(async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'cc-ai-desktop-'));
  const port=Number(process.env.CYBERCHEST_AI_TEST_PORT||9354), child=spawn(require('electron'),['.','--remote-debugging-port='+port,'--inspect='+(port+1),'--user-data-dir='+path.join(root,'profile')],{cwd:path.join(__dirname,'..'),env:{...process.env,CYBERCHEST_PROJECTS_ROOT:path.join(root,'projects')},stdio:['ignore','ignore','pipe']});
  let stderr='';child.stderr.on('data',data=>stderr=(stderr+data).slice(-4000)); let seq=0;
  async function connect(p, type) {
    for(let i=0;i<120;i++) {
      try {
        const target=(await (await fetch('http://127.0.0.1:'+p+'/json/list')).json()).find(t=>!type||t.type===type);
        if(target) { const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});return ws; }
      } catch {}
      await delay(100);
    }throw Error('Electron debug connection unavailable: '+stderr);
  }
  function rpc(ws,method,params={}) {
    return new Promise((resolve,reject)=>{
      const id=++seq;
      const listener=event=>{const data=JSON.parse(event.data); if(data.id!==id)return; clearTimeout(timer);ws.removeEventListener('message',listener);if(data.error||data.result?.exceptionDetails)reject(Error(JSON.stringify(data.error||data.result.exceptionDetails)));else resolve(data.result);};
      const timer=setTimeout(()=>{ws.removeEventListener('message',listener);reject(Error('Timed out '+method));},30000);
      ws.addEventListener('message',listener);ws.send(JSON.stringify({id,method,params}));
    });
  }
  const evaluate=(ws,expression)=>rpc(ws,'Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true}).then(r=>r.result.value);
  let win,main;
  try {
    win=await connect(port,'page'); main=await connect(port+1);
    await evaluate(main,`globalThis.fetch=async (url,options)=>({ok:true,json:async()=>String(url).endsWith('/api/tags')?{models:[{name:'huihui_ai/qwen3.5-abliterated:4B',size:3300000000}]}:{message:{content:JSON.parse(options.body).messages.some(m=>m.images?.length)?'Screenshot received. Journal supports evidence.':'Text received.'}}});true`);
    for(let i=0;i<100;i++){if(await evaluate(win,'typeof window.ccAI !== "undefined"'))break;await delay(100);}
    const result=await evaluate(win,`(async()=>{
      const wait=async fn=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,30));}throw Error('Timed out waiting for UI')};
      const project=await api.createProject({name:'AI Evidence Fixture'});await loadProjects();await selectProject(project.project.id);switchTool('notes');
      const note=await api.saveNote({projectId:project.project.id,name:'Evidence',content:'# Evidence\\n'});await openNote(note.name);
      const blob=Uint8Array.from(atob('${png}'),c=>c.charCodeAt(0)), file=new File([blob],'fixture.png',{type:'image/png'}), transfer=new DataTransfer();transfer.items.add(file);
      byId('note-content').dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));await wait(()=>byId('note-images').querySelector('img'));await saveCurrentNote();
      if(!byId('note-content').value.includes('assets/'))throw Error('Missing Markdown attachment');
      byId('note-images').querySelector('button:last-child').click();await wait(()=>byId('ai-attachments').querySelector('img')&&!byId('ai-send').disabled);
      byId('ai-form').requestSubmit();await wait(()=>byId('ai-messages').textContent.includes('Screenshot received.'));
      [...byId('ai-messages').querySelectorAll('button')].find(b=>b.textContent==='Save to journal').click();await wait(()=>byId('note-content').value.includes('Screenshot received.'));
      await saveCurrentNote();
      const saved=await api.readNote({projectId:project.project.id,name:note.name});const history=await api.aiHistoryRead(project.project.id);
      if(!saved.content.includes('AI analysis')||history.messages.length!==2)throw Error('Journal or chat persistence failed');
      return {project:project.project.id,body:saved.content,history:history.messages.length};
    })()`);
    console.log('Desktop AI: paste image into journal, preview, analyze attached screenshot, save AI response with image, persist both: PASS',JSON.stringify({history:result.history,assets:(result.body.match(/assets\//g)||[]).length}));
    await evaluate(win,`switchTool('ai');true`); const shot=await rpc(win,'Page.captureScreenshot',{format:'png'});
    await fs.mkdir(path.join(__dirname,'../test-results'),{recursive:true}); await fs.writeFile(path.join(__dirname,'../test-results/ai-chat.png'),Buffer.from(shot.data,'base64'));
  } finally { try{if(win) await rpc(win,'Browser.close')}catch{};win?.close();main?.close();if(child.exitCode===null)child.kill('SIGTERM');await delay(500);await fs.rm(root,{recursive:true,force:true}); }
})().catch(e=>{console.error(e);process.exitCode=1;});

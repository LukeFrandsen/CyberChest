// Runs inside the isolated Electron smoke session. Only the CI machine tests
// the live OS clipboard, so running tests locally won't disturb a user's data.
module.exports=async function({win,main,evaluate,rpc,delay}) {
  const ui=code=>evaluate(win,code), app=code=>evaluate(main,code);
  await ui(`(()=>{
    for(const dialog of document.querySelectorAll('dialog')){
      const close=[...dialog.querySelectorAll('button')].find(b=>b.textContent==='×');
      if(!close||!close.getAttribute('aria-label'))throw Error('Missing close button '+dialog.id);
      dialog.showModal();close.click();
      if(dialog.open)throw Error('Close failed '+dialog.id);
    }
    for(const id of ['project-dialog','note-dialog','delete-project-dialog']){
      const d=byId(id);d.showModal();d.querySelector('.form-actions [value=cancel]').click();
      if(d.open)throw Error('Cancel required input '+id);
    }
    byId('find-tool').click();true;
  })()`);
  await rpc(win,'Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await rpc(win,'Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await delay(100);
  const markdown='## Evidence review\n\n**Two entries** were recorded.\n\n| Source | Status |\n|---|---|\n| Journal | Saved |\n| Image | Attached |\n\n1. Select the entry.\n2. Check the timestamp.\n\nWarning: preliminary.\n\n## Technical details\n\n```json\n{"ok":true}\n```\n<img src=x onerror=alert(1)> ![img](https://example.invalid/x)';
  await app(`globalThis.fetch=async (url,options)=>{
    if(String(url).endsWith('/api/tags'))return {ok:true,json:async()=>({models:[{name:'huihui_ai/qwen3.5-abliterated:4B',size:3300000000}]})};
    const body=JSON.parse(options.body);
    if(!body.stream||!body.messages.at(-1).content.includes('Check saved evidence')||body.options.num_ctx!==8192)throw Error('Missing saved goal or settings');
    return {ok:true,body:(async function*(){
      yield Buffer.from(JSON.stringify({message:{content:'## Evidence review\\n'}})+'\\n');
      await new Promise(resolve=>setTimeout(resolve,800));
      yield Buffer.from(JSON.stringify({message:{content:${JSON.stringify(markdown.slice('## Evidence review'.length+1))}},done:true})+'\\n');
    })()};
  };true`);
  await ui(`(async()=>{
    const wait=async (fn,msg)=>{for(let i=0;i<180;i++){if(fn())return;await new Promise(r=>setTimeout(r,30))}throw Error(msg+' '+byId('ai-status').textContent)};
    if(byId('palette').open)throw Error('Escape failed');
    switchTool('ai');await wait(()=>!byId('memory-open').disabled,'Memory unavailable');
    byId('ai-preferences').click();
    if(!byId('settings-dialog').open||byId('pref-model').options.length===0)throw Error('Settings not ready');
    byId('pref-contextSize').value='8192';byId('pref-level').value='beginner';byId('pref-metrics').checked=true;
    byId('library-shelf').open=true;byId('ref-search').value='DHCP';byId('ref-search').dispatchEvent(new Event('input'));
    if(!byId('ref-results').textContent.includes('2131'))throw Error('Reference search failed');
    byId('settings-form').requestSubmit();
    byId('memory-open').click();byId('memory-constraints').value='No router access';byId('goal-input').value='Check saved evidence';byId('memory-form').requestSubmit();
    byId('reply-style').value='technical';byId('reply-style').dispatchEvent(new Event('change'));
    const prompt=byId('ai-prompt');prompt.value='What evidence has been recorded?';prompt.dispatchEvent(new Event('input'));
    byId('ai-form').requestSubmit();
    await wait(()=>byId('ai-stream')?.textContent.includes('Drafting locally'),'No generation progress');
    await wait(()=>document.querySelector('.ai-message.assistant table'),'No Markdown table');
    const answer=document.querySelector('.ai-message.assistant:last-child');
    for(const sel of ['h2','strong','ol','table td','.reply-warning','details summary','code.hljs','button']){
      if(!answer.querySelector(sel))throw Error('Missing '+sel+' '+answer.innerHTML.slice(0,500));
    }
    if(answer.querySelector('img,script,a'))throw Error('Unsafe Markdown');
    const saved=await api.aiHistoryRead(activeProjectId);
    if(saved.memory?.level!=='beginner'||saved.memory.constraints!=='No router access'||!saved.memory.metrics)throw Error('Settings not saved');
    if(!answer.querySelector('.reply-metrics')||!answer.querySelector('.reply-references')||!answer.textContent.includes('AI interpretation'))throw Error('Missing provenance');
    if(saved.memory?.goal!=='Check saved evidence'||saved.memory?.style!=='technical')throw Error('Memory not persisted');
    return true;
  })()`);
  const fs=require('node:fs/promises'),path=require('node:path');
  for(const [id,file] of [['ai-preferences','ai-settings'],['memory-open','investigation']]){
    await ui("byId('"+id+"').click();true");await delay(180);
    const image=await rpc(win,'Page.captureScreenshot',{format:'png'});
    await fs.writeFile(path.join(__dirname,'../test-results',file+'.png'),Buffer.from(image.data,'base64'));
    await ui("document.querySelector('dialog[open]').close();true");
  }
  if(process.env.GITHUB_ACTIONS){
    await app(`(()=>{
      const {Menu,clipboard}=process.mainModule.require('electron');
      globalThis.testPopup=Menu.prototype.popup;
      Menu.prototype.popup=function(){globalThis.testRoles=this.items.map(i=>[i.role,i.enabled]);};
      clipboard.writeText('Disposable paste test');return true;
    })()`);
    const rightClick=async point=>{
      for(const type of ['mousePressed','mouseReleased'])await rpc(win,'Input.dispatchMouseEvent',{type,button:'right',clickCount:1,...point});
      await delay(200);
      return app('globalThis.testRoles||[]');
    };
    const point=await ui(`(()=>{const p=byId('ai-prompt');p.focus();p.value='Selected text';p.select();const r=p.getBoundingClientRect();return {x:r.x+13,y:r.y+12}})()`);
    const roles=await rightClick(point);
    if(!['copy','paste','cut'].every(role=>roles.some(([name,enabled])=>name===role&&enabled)))throw Error('Native menu '+JSON.stringify(roles));
    await app("process.mainModule.require('electron').BrowserWindow.getAllWindows()[0].webContents.copy();true");
    await delay(180);
    if(await app("process.mainModule.require('electron').clipboard.readText()")!=='Selected text')throw Error('Copy failed');
    await app(`(()=>{const e=process.mainModule.require('electron');e.clipboard.writeText('Disposable paste test');e.BrowserWindow.getAllWindows()[0].webContents.paste();return true;})()`);
    await delay(200);
    if(await ui("byId('ai-prompt').value")!=='Disposable paste test')throw Error('Paste failed');
    await app("globalThis.testRoles=[];true");
    await ui("switchTool('terminal');true");await delay(250);
    const terminal=await ui(`(()=>{
      term.selectAll();
      const rect=byId('terminal-screen').getBoundingClientRect();
      return {x:rect.left+24,y:rect.top+20};
    })()`);
    const terminalRoles=await rightClick(terminal);
    if(!['copy','paste'].every(role=>terminalRoles.some(([name,enabled])=>name===role&&enabled)))throw Error('Terminal menu '+JSON.stringify(terminalRoles));
    await app("process.mainModule.require('electron').BrowserWindow.getAllWindows()[0].webContents.copy();true");
    await delay(200);
    const copied=await app("process.mainModule.require('electron').clipboard.readText()");
    if(!copied || copied!==await ui('term.getSelection()'))throw Error('Terminal selection copy failed');
    await ui("term.clearSelection();switchTool('ai');byId('ai-prompt').value='';byId('ai-prompt').dispatchEvent(new Event('input'));true");
    await app("process.mainModule.require('electron').Menu.prototype.popup=globalThis.testPopup;true");
    console.log('Native right-click menu, clipboard copy and paste PASS');
  }
  console.log('Dialog exit controls, goal, preferences, streaming, safe Markdown, code and tables PASS');
};

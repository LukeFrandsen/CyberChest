// Reuse the desktop smoke test's isolated profile and mock Ollama service.
const fs=require('node:fs/promises'),path=require('node:path');
module.exports=async({evaluate,win,rpc,delay})=>{
  const run=code=>evaluate(win,code);
  await rpc(win,'Emulation.setDeviceMetricsOverride',{width:1280,height:820,deviceScaleFactor:1,mobile:false});
  await delay(200);
  const check=await run(`(async()=>{
    const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
    const wait=async fn=>{for(let i=0;i<160;i++){if(fn())return;await new Promise(r=>setTimeout(r,50))}throw Error('Workbench readiness timeout')};
    await wait(()=>window.workbench&&nodes.size&&running);
    const selected=byId('workspace-project');
    assert(selected.value===activeProjectId,'project selector lost selection');
    const tree=byId('computer-tree'),screen=byId('terminal-screen'),draft=byId('ai-prompt').value;
    for(const id of CCTools.ids){
      document.querySelector('.tool-tab[data-tool="'+id+'"]').click();
      assert(byId(id+'-workspace').classList.contains('active'),id);
      byId('show-guide').click();assert(document.querySelector('#guide-dialog .context-content.active'),'guide '+id);byId('close-guide').click();
    }
    byId('browse-project').click();await wait(()=>byId('evidence-list').textContent.includes('Evidence.md'));
    byId('browse-files').click();assert(tree.getClientRects().length,'file explorer hidden');
    byId('find-tool').click();byId('palette-input').value='nmap';byId('palette-input').dispatchEvent(new Event('input'));byId('palette-results').firstChild.click();
    assert(byId('nmap-workspace').classList.contains('active'),'palette navigation');
    byId('toggle-terminal').click();byId('toggle-ai').click();
    assert(byId('terminal-dock').contains(screen)&&byId('inspector').contains(byId('ai-prompt')),'dock placement');
    assert(draft===byId('ai-prompt').value,'AI draft lost');
    const oldWidth=Number(byId('resize-sidebar').getAttribute('aria-valuenow'));
    byId('resize-sidebar').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));
    assert(Number(byId('resize-sidebar').getAttribute('aria-valuenow'))===oldWidth+12,'sidebar resize '+innerWidth+' '+byId('resize-sidebar').outerHTML);
    byId('scan-target').value='127.0.0.1';byId('scan-target').dispatchEvent(new Event('input'));await updateCommandPreview();
    return true;
  })()`);
  if(!check)throw Error('Workbench failed');
  await fs.mkdir(path.join(__dirname,'../test-results'),{recursive:true});
  async function screenshot(name){
    await delay(300);
    const shot=await rpc(win,'Page.captureScreenshot',{format:'png'});
    await fs.writeFile(path.join(__dirname,'../test-results',name+'.png'),Buffer.from(shot.data,'base64'));
  }
  await screenshot('workbench');
  for(const [width,height] of [[850,550],[1024,768],[1280,820]]){
    await rpc(win,'Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await delay(180);
    const errors=await run(`['workbench','stage','navigation','terminal-dock','inspector','ai-send','scan-button'].filter(id=>{
      const el=byId(id),r=el.getBoundingClientRect();return !el.hidden&&(r.width<1||r.left<0||r.right>innerWidth+1||r.top>=innerHeight);
    })`);
    if(width===850){
      await screenshot('compact');
      const restored=await run(`(()=>{
        const collapsed=byId('navigation').hidden;
        byId('toggle-sidebar').click();
        const shown=!byId('navigation').hidden&&byId('inspector').hidden;
        byId('toggle-ai').click();
        return collapsed&&shown&&!byId('inspector').hidden;
      })()`);
      if(!restored)throw Error('Compact sidebar toggle failed');
    }
    if(errors.length)throw Error(width+' layout out of bounds: '+errors.join(','));
  }
  await run("byId('ai-close').click();byId('close-terminal').click();switchTool('terminal');true");
  await screenshot('terminal');
  await run("switchTool('notes');true");await screenshot('journal');
  await run("switchTool('wireshark');true");await screenshot('packets');
  await run("switchTool('projects');true");await screenshot('projects');
  console.log('Workbench: navigation, guides, file tree, evidence, palette, dock, draft, resizing and responsive bounds PASS');
};

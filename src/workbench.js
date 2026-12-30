(() => {
  const $ = byId, app = $('workbench'), stage = $('stage');
  const { tools, ids } = window.CCTools;
  const prefsKey = 'cyberchest:layout:v1';
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem(prefsKey)) || {}; } catch {}
  const save = () => { try { localStorage.setItem(prefsKey, JSON.stringify(prefs)); } catch {} };
  const node = (tag, cls, text) => {
    const n = document.createElement(tag); n.className = cls; n.textContent = text || ''; return n;
  };
  const button = (label, cls, run) => {
    const b = node('button', cls, label); b.type = 'button'; b.addEventListener('click', run); return b;
  };
  const paths = {
    sidebar:'M3 4h18v16H3zM9 4v16', search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
    help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.2c-1.5 1-2 1.3-2 3M12 17h.1',
    ...Object.fromEntries(tools.map(t=>[t.id,t.icon]))
  };
  function icon(name) {
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',paths[name]); svg.append(path); return svg;
  }
  document.querySelectorAll('[data-icon]').forEach(n=>n.replaceWith(icon(n.dataset.icon)));
  const definition = id => tools.find(t=>t.id===id);
  const panel = id => $(id+'-workspace');
  const project = () => projects.find(p=>p.id===activeProjectId);
  let current = 'terminal', tabs = ['terminal'], dock = false, inspect = false;
  const modules = new Map();
  window.CCModules=Object.create(null);
  for (const group of ['Tools','Workspace']) {
    $('tools-list').append(node('div','nav-label',group));
    for (const tool of tools.filter(t=>t.group===group)) {
      const b=button(tool.label,'tool-tab',()=>open(tool.id));
      b.dataset.tool=tool.id; b.title=tool.label; b.prepend(icon(tool.id)); $('tools-list').append(b);
      if (!tool.module) continue;
      const section=node('section','tool-workspace'); section.id=tool.id+'-workspace';
      section.append(node('h2','',tool.label)); stage.append(section);
      const guide=node('section','context-content',tool.capability); guide.id=tool.id+'-guide';
      document.querySelector('.context-panel').append(guide);
      const script=document.createElement('script'); script.src='tools/'+tool.id+'.js';
      script.onerror=()=>section.append(node('p','error','Could not load this tool.'));
      script.onload=()=>{
        const mount=window.CCModules[tool.id];
        if (typeof mount!=='function') return section.append(node('p','error','Tool has no mount function.'));
        try {
          const hooks=mount({root:section,guide,open,project:()=>project() && {...project()},reportError})||{};
          modules.set(tool.id,hooks);
          if (current===tool.id) hooks.activate?.();
        } catch(error) { section.append(node('p','error',error.message)); }
      };
      document.head.append(script);
    }
  }
  const chooseExplorer = projectView => {
    $('explorer').hidden=projectView; $('project-evidence').hidden=!projectView;
    $('browse-files').setAttribute('aria-pressed',String(!projectView));
    $('browse-project').setAttribute('aria-pressed',String(projectView));
    prefs.projectView=projectView; save();
    if(projectView) refreshEvidence();
  };
  $('explorer').append($('file-tree')); $('file-tree').classList.add('active');
  $('browse-files').onclick=()=>chooseExplorer(false);
  $('browse-project').onclick=()=>chooseExplorer(true);
  function evidence(details) {
    if (details.project.id!==activeProjectId) return;
    const list=$('evidence-list'); list.replaceChildren();
    for(const [title,entries] of [['Journal',details.notes],['Scans',details.scans]]) {
      const group=node('details','evidence-group'); group.open=true;
      group.append(node('summary','',title+' · '+entries.length));
      for (const name of entries) {
        const b=button(name,'evidence-item',async()=>{
          const id=activeProjectId;
          if (id!==details.project.id) return;
          if(title==='Journal') {
            open('notes'); if(name!==currentNote) await openNote(name);
          } else {
            const out=await api.readScan({projectId:id,name});
            if(id!==activeProjectId) return;
            if(!out.ok) return reportError(out.error);
            $('saved-title').textContent=name; $('saved-text').textContent=out.content; $('saved-dialog').showModal();
          }
        });
        b.title=name;group.append(b);
      }
      list.append(group);
    }
    list.append(button('Open project folder','secondary small',()=>$('open-project-folder').click()));
  }
  async function refreshEvidence() {
    const id=activeProjectId;
    if (!id) {
      $('evidence-list').replaceChildren(node('p','tree-help','Select a project to browse notes and saved scans.'),button('View projects','secondary small',()=>open('projects')));
      return;
    }
    const response=await api.projectDetails(id);
    if(id!==activeProjectId) return;
    if(response.ok)evidence(response);else $('evidence-list').textContent=response.error;
  }
  let projectKey;
  function projectChanged() {
    const select=$('workspace-project');
    select.replaceChildren(new Option('No project selected',''),...projects.map(p=>new Option(p.name,p.id)));
    select.value=activeProjectId; select.title=project()?.name||'Select a project';
    $('work-scope').textContent=project()?.target||'';
    $('work-scope').title=$('work-scope').textContent;
    const key=JSON.stringify(project()||null);
    if(key===projectKey)return;
    projectKey=key;
    $('evidence-list').replaceChildren();
    if(prefs.projectView)refreshEvidence();
    for(const hooks of modules.values()) hooks.projectChanged?.(project() && {...project()});
  }
  $('workspace-project').onchange=async event=>{
    const select=event.target,id=select.value;
    if (!id && projectDetailsDirty(activeProjectId) && !confirm('Discard unsaved project details?')) {select.value=activeProjectId;return;}
    if (id) await selectProject(id);
    else if(setActiveProject('')) {
      projectRequest++;activeDetails=null; $('project-form').hidden=true; $('project-id').value=''; $('project-empty').hidden=false;renderProjectList();
    }
    select.value=activeProjectId;
    if(current==='notes')loadNotesForProject();
  };
  const clamp=(value,min,max)=>Math.min(Math.max(min,max),Math.max(min,Number(value)||min));
  function layout() {
    const width=app.clientWidth;
    const sideVisible=!prefs.hideSidebar && !(inspect&&width<1060);
    const side=sideVisible?clamp(prefs.side||232,195,Math.min(390,width-(inspect?845:510))):0;
    const right=inspect?clamp(prefs.right||338,310,Math.min(540,width-side-486)):0;
    const bottom=dock?clamp(prefs.bottom||215,152,app.clientHeight-335):0;
    for(const [key,value] of Object.entries({side,right,bottom})) app.style.setProperty('--'+key,value+'px');
    for (const [key,value,min,max] of [['sidebar',side,195,390],['inspector',right,310,540],['dock',bottom,152,app.clientHeight-335]]) {
      const el=$('resize-'+key);
      el.hidden=!value;el.setAttribute('aria-valuenow',value);el.setAttribute('aria-valuemin',min);el.setAttribute('aria-valuemax',max);
    }
    $('navigation').hidden=!sideVisible;
    $('toggle-sidebar').setAttribute('aria-expanded',sideVisible);
    $('terminal-dock').hidden=!dock; $('inspector').hidden=!inspect;
    $('toggle-terminal').setAttribute('aria-pressed',dock);
    $('toggle-ai').setAttribute('aria-pressed',inspect);
    requestAnimationFrame(resizeTerminal);
  }
  function resize(id,key,direction,vertical=false) {
    const handle=$(id);
    const change=value=>{prefs[key]=value;layout();prefs[key]=Number(handle.getAttribute('aria-valuenow'));save();};
    handle.onpointerdown=e=>{
      e.preventDefault();handle.setPointerCapture(e.pointerId);
      const axis=vertical?'clientY':'clientX', start=e[axis],initial=Number(handle.getAttribute('aria-valuenow'));
      handle.onpointermove=ev=>change(initial+(ev[axis]-start)*direction);
      handle.onlostpointercapture=()=>{handle.onpointermove=null;};
    };
    handle.onkeydown=e=>{
      const delta=vertical?{ArrowUp:-1,ArrowDown:1}:{ArrowLeft:-1,ArrowRight:1};
      if(!delta[e.key])return;
      e.preventDefault();change(Number(handle.getAttribute('aria-valuenow'))+delta[e.key]*direction*12);
    };
    handle.ondblclick=()=>{delete prefs[key];save();layout();};
  }
  resize('resize-sidebar','side',1);resize('resize-inspector','right',-1);resize('resize-dock','bottom',-1,true);
  function drawTabs() {
    const list=$('open-tabs');list.replaceChildren();
    for(const id of tabs) {
      const t=definition(id),wrap=node('div','work-tab'+(id===current?' selected':''));
      const b=button(t.label,'tab-open',()=>open(id));b.prepend(icon(id));
      if(id===current)b.setAttribute('aria-current','page');
      wrap.append(b);
      if(tabs.length>1) {
        const close=button('×','tab-close',()=>{
          const index=tabs.indexOf(id);tabs.splice(index,1);
          if(current===id)open(tabs[Math.max(0,index-1)]);else drawTabs();
        });
        close.setAttribute('aria-label','Close '+t.label+' tab');close.title='Hide tab and keep its state';wrap.append(close);
      }
      list.append(wrap);
    }
    list.querySelector('.selected')?.scrollIntoView({inline:'nearest',block:'nearest'});
  }
  function render() {
    for(const [id,destination] of [['terminal',dock?$('terminal-dock'):stage],['ai',inspect?$('inspector'):stage]]) {
      if(panel(id).parentElement!==destination)destination.append(panel(id));
    }
    for(const tool of tools) {
      panel(tool.id).classList.toggle('active',tool.id===current||tool.id==='terminal'&&dock||tool.id==='ai'&&inspect);
    }
    document.querySelectorAll('.tool-tab').forEach(b=>{
      const selected=b.dataset.tool===current;
      b.classList.toggle('active',selected);
      if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
    });
    drawTabs();layout();
    if(inspect||current==='ai')window.ccAI?.activate();
  }
  function open(id) {
    if(!ids.includes(id))return;
    if(current!==id)modules.get(current)?.deactivate?.();
    if(id==='ai'&&current!=='ai')window.ccAI?.setSourceTab(current);
    if(id==='ai') inspect=false;
    if(id==='terminal') dock=false;
    current=id;
    if(inspect)window.ccAI?.setSourceTab(id);
    if(!tabs.includes(id))tabs.push(id);
    render();
    if(id==='terminal')requestAnimationFrame(()=>term?.focus());
    if(id==='notes')loadNotesForProject();
    modules.get(id)?.activate?.();
  }
  function toggleSidebar() {
    if(inspect&&app.clientWidth<1060){inspect=false;prefs.hideSidebar=false;}
    else prefs.hideSidebar=!prefs.hideSidebar;
    save();render();
  }
  function toggleDock() {
    if(current==='terminal') {
      const next=tabs.findLast(id=>id!=='terminal'&&(!inspect||id!=='ai'))||'projects';
      open(next);
    }
    dock=!dock;render();if(dock)requestAnimationFrame(()=>term?.focus());
  }
  function toggleAI() {
    if(current==='ai')open(tabs.findLast(id=>id!=='ai'&&(!dock||id!=='terminal'))||(dock?'projects':'terminal'));
    inspect=!inspect;
    if(inspect)window.ccAI?.setSourceTab(current);
    render();
  }
  function guide(id) {
    const t=definition(id);
    $('guide-title').textContent=t.label+(id==='ai'?' · Tools & setup':' guide');
    document.querySelectorAll('#guide-dialog .context-content').forEach(el=>el.classList.toggle('active',el.id===(t.guide||id+'-guide')));
    $('guide-dialog').showModal();
  }
  $('close-guide').onclick=()=>$('guide-dialog').close();
  $('show-guide').onclick=()=>guide(current);$('ai-setup').onclick=()=>guide('ai');
  $('toggle-sidebar').onclick=toggleSidebar;$('toggle-terminal').onclick=$('close-terminal').onclick=toggleDock;
  $('toggle-ai').onclick=$('ai-close').onclick=toggleAI;$('ai-expand').onclick=()=>open('ai');
  $('saved-close').onclick=()=>$('saved-dialog').close();
  const actions=tools.map(t=>[t.label,()=>open(t.id),t.id]).concat([
    ['Toggle sidebar',toggleSidebar],['Show file system',()=>{if($('navigation').hidden)toggleSidebar();chooseExplorer(false);}],
    ['Toggle terminal dock',toggleDock],['Toggle AI inspector',toggleAI],['New project',showProjectDialog],
    ['Tool guide',()=>guide(current)],['AI tools and setup',()=>{open('ai');guide('ai');}]
  ]);
  const palette=$('palette'),filter=$('palette-input'),results=$('palette-results');
  function search() {
    results.replaceChildren();
    for(const [label,act,id] of actions.filter(([label,,id])=>(label+' '+(id||'')).toLowerCase().includes(filter.value.toLowerCase().trim()))) {
      const b=button(label,'palette-item',()=>{palette.close();act();});if(id)b.prepend(icon(id));results.append(b);
    }
    if(!results.children.length)results.append(node('p','tree-help','No matching tools or actions.'));
  }
  function showPalette(){if(document.querySelector('dialog[open]'))return;filter.value='';search();palette.showModal();filter.focus();}
  filter.oninput=search;
  palette.onkeydown=e=>{
    const options=[...results.querySelectorAll('button')];
    if(e.key==='Enter'&&document.activeElement===filter){e.preventDefault();options[0]?.click();}
    if(['ArrowDown','ArrowUp'].includes(e.key)&&options.length) {
      e.preventDefault();const i=options.indexOf(document.activeElement);
      options[i<0?(e.key==='ArrowDown'?0:options.length-1):(i+(e.key==='ArrowDown'?1:-1)+options.length)%options.length].focus();
    }
  };
  $('find-tool').onclick=$('more-tools').onclick=showPalette;
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')||e.isComposing)return;
    let run;
    if((e.metaKey||e.ctrlKey&&!e.target.closest('#terminal-screen'))&&e.key.toLowerCase()==='k')run=showPalette;
    if((e.metaKey||e.ctrlKey&&!e.target.closest('#terminal-screen'))&&e.key.toLowerCase()==='b')run=toggleSidebar;
    if(e.ctrlKey&&e.code==='Backquote')run=toggleDock;
    if(run){e.preventDefault();e.stopPropagation();run();}
  },true);
  const status=()=>{$('work-process').textContent=[running?'Shell running':'Shell idle',scanRunning?'Scanning':'',$('ws-stop').disabled?'':'Capturing'].filter(Boolean).join('  ·  ');};
  const observer=new MutationObserver(status);
  for(const id of ['terminal-status','scan-status','ws-stop'])observer.observe($(id),{childList:true,attributes:true,subtree:true});
  window.addEventListener('resize',layout);
  window.workbench={open,projectChanged,evidence,refreshEvidence};
  chooseExplorer(!!prefs.projectView);render();status();
})();

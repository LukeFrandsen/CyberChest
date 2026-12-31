(() => {
  const el = byId;
  const imageLimit = 6 * 1024 * 1024;
  const defaultModel = 'huihui_ai/qwen3.5-abliterated:4B';
  let chatProject = null, history = [], attachment = '', busy = false, historyReady = false, statusReady = false, generation = 0, noteGeneration = 0, sourceTab = 'ai', historyLoading = null;
  const investigation=window.CCInvestigation;
  const blank=()=>investigation.preferences();
  let memory = blank(), stream = null;
  function syncMemory() {
    el('memory-goal').textContent=memory.remember?(memory.goal || 'Set a goal…'):'Memory off';
    el('memory-open').title=memory.goal || 'Edit investigation goal and memory';
    el('reply-style').value=memory.style;
    if(memory.model&&Array.from(el('ai-model').options).some(o=>o.value===memory.model))el('ai-model').value=memory.model;
  }
  el('memory-open').onclick=()=>{
    el('goal-input').value=memory.goal;
    el('memory-notes').value=memory.notes;
    for(const k of ['environment','attempts','constraints'])el('memory-'+k).value=memory[k];
    el('memory-next').value=memory.next;
    el('memory-status').value=memory.status;
    el('memory-size').value=String(memory.contextSize);
    const topics=CCReply.topics(history,memory.goal);
    el('memory-topics').replaceChildren(...(topics.length?topics:['No earlier questions yet.']).map(t=>element('li','',t)));
    el('memory-dialog').showModal();el('goal-input').focus();
  };
  el('memory-form').onsubmit=async event=>{
    event.preventDefault();
    if(!historyReady||busy)return;
    memory={...memory,goal:el('goal-input').value.trim(),notes:el('memory-notes').value.trim(),
      next:el('memory-next').value.trim(),status:el('memory-status').value,contextSize:Number(el('memory-size').value)};
    for(const k of ['environment','attempts','constraints'])memory[k]=el('memory-'+k).value.trim();
    syncMemory();el('memory-dialog').close();
    await persist(chatProject,history);
  };
  el('reply-style').onchange=()=>{
    memory.style=el('reply-style').value;persist(chatProject,history);
  };
  const switches=['remember','retrieve','sources','metrics','define'];
  const choices=['style','level','length','model','contextSize'];
  function reference(parent,card){
    const item=element('div','reference');
    item.append(element('strong','',card.title),element('p','',card.body));
    if(card.url){
      const copy=button('Copy source URL',async()=>{await api.copyText(card.url);copy.textContent='Copied';});
      copy.title=card.url;
      item.append(element('small','',new URL(card.url).hostname+' '),copy);
    }
    parent.append(item);
  }
  function searchShelf(){
    const dest=el('ref-results');dest.replaceChildren();
    const query=el('ref-search').value.toLowerCase().trim();
    for(const card of investigation.cards)if([card.title,card.terms,card.body].join(' ').toLowerCase().includes(query))reference(dest,card);
    if(!dest.childElementCount)dest.textContent='No matching references.';
  }
  el('ref-search').oninput=searchShelf;
  el('ai-preferences').onclick=()=>{
    el('pref-model').replaceChildren(...Array.from(el('ai-model').options,o=>new Option(o.text,o.value)));
    for(const key of switches)el('pref-'+key).checked=memory[key];
    for(const key of choices)el('pref-'+key).value=key==='model'?el('ai-model').value:memory[key];
    el('ref-search').value='';el('library-shelf').open=false;searchShelf();
    el('settings-dialog').showModal();el('settings-dialog').scrollTop=0;
  };
  el('settings-form').onsubmit=async e=>{
    e.preventDefault();
    if(!historyReady||busy||agentBusy)return;
    for(const key of switches)memory[key]=el('pref-'+key).checked;
    for(const key of choices)memory[key]=el('pref-'+key).value;
    memory.contextSize=Number(memory.contextSize);
    memory=investigation.preferences(memory);
    syncMemory();el('settings-dialog').close();renderHistory();
    mark('Settings saved for this chat.');await persist(chatProject,history);
  };
  function detailsFor(section,meta) {
    if(!meta)return;
    const tags=element('div','reply-tags');
    if(meta.uncertain)tags.append(element('span','uncertain','Includes uncertainty'));
    if(meta.revised)tags.append(element('span','','Revised after review'));
    if(tags.childElementCount)section.append(tags);
    if(memory.sources&&meta.refs?.length){
      const box=element('details','reply-references');
      box.append(element('summary','','Local references supplied · '+meta.refs.length));
      for(const id of meta.refs){
        const card=investigation.cards.find(c=>c.id===id);
        if(card)reference(box,card);
      }
      section.append(box);
    }
    if(memory.metrics&&Number.isFinite(meta.elapsed)){
      const parts=[];
      if(Number.isFinite(meta.first))parts.push('First token '+(meta.first/1000).toFixed(1)+'s');
      parts.push('Total '+(meta.elapsed/1000).toFixed(1)+'s');
      if(meta.rate)parts.push(meta.rate.toFixed(1)+' tokens/s');
      if(meta.context&&meta.input)parts.push(meta.input+' / '+meta.context+' prompt tokens');
      if(meta.output)parts.push(meta.output+' generated');
      if(meta.size)parts.push((meta.size/1e9).toFixed(1)+' GB loaded');
      if(meta.attemptCount>1)parts.push('Final pass usage · two passes timed');
      section.append(element('div','reply-metrics',parts.join(' · ')));
    }
  }
  api.onAIProgress(({requestId,stage,count})=>{
    if(!busy||stream?.id!==requestId||stream.stopped)return;
    const node=el('ai-stream');
    if(node)node.textContent=(stage==='revising'?'Revising after review':'Drafting locally')+(count?' · '+count+' characters':'…');
  });
  function packetEvidence(){
    const rows=[...el('ws-packets').querySelectorAll('tr')].map(row=>[...row.cells].map(cell=>cell.textContent));
    if(!rows.length)return '';
    return CCReply.packetSummary(rows)+'\nLatest rows (up to 30) · No., Time, Source, Destination, Protocol, Length, Info\n'+
      CCReply.excerpt(rows.slice(-30).map(r=>r.join('\t')).join('\n'),4800);
  }
  function scanEvidence(){
    return completedSummary+'\n'+CCReply.excerpt(el('scan-output').textContent,5000);
  }
  const noteCache = new Map();
  let agentMode = 'assistant', agentFolder = '', agentReady = false, agentBusy = false, pendingAction = null, agentOutput = '', agentActionStatus = '';
  function updateAgentControls() {
    el('agent-mode').disabled = !agentReady || busy || agentBusy;
    el('agent-folder').disabled = !agentReady || agentMode === 'assistant' || busy || agentBusy;
    el('agent-revoke').disabled = !agentReady || !agentFolder || busy || agentBusy;
    el('agent-shortcut-prepare').disabled = !agentReady || agentMode === 'assistant' || busy || agentBusy || !!pendingAction;
    el('agent-scope').textContent = agentFolder ? 'Read-only folder: ' + agentFolder : 'No folder access';
  }
  async function refreshAgentLog() {
    const id = chatProject, version = generation;
    try {
      const response = await api.agentLog(id);
      if (generation !== version) return;
      const target = el('agent-log'); target.replaceChildren();
      if (!response.ok) throw Error(response.error);
      if (!response.entries.length) target.textContent = 'No recorded actions.';
      response.entries.forEach(entry => target.append(element('p','',new Date(entry.at).toLocaleString() + ' · ' + entry.action + ' · ' + entry.status)));
    } catch (error) { if (generation === version) el('agent-log').textContent = error.message; }
  }
  async function applyMode(mode, version = generation) {
    const id = chatProject || '';
    agentReady = false; pendingAction = null; agentOutput = ''; agentActionStatus = '';
    updateControls();
    try {
      const result = await api.agentConfigure({ projectId:id, mode });
      if (version !== generation) return;
      if (!result.ok) throw Error(result.error);
      el('agent-indicator').textContent = result.mode === 'assistant' ? 'Chat only' : result.mode === 'interactive' ? 'Interactive agent' : 'Read-only agent';
      agentMode = result.mode; agentFolder = result.folder; el('agent-mode').value = agentMode;
      agentReady = true;
    } catch (error) { if (version === generation) { el('agent-mode').value = 'assistant'; agentMode = 'assistant'; agentFolder = ''; mark(error.message); } }
    finally { if (version === generation) { renderHistory(); refreshAgentLog(); } }
  }
  async function chooseFolder(clear) {
    const version=generation; agentBusy=true; pendingAction=null; agentOutput=''; renderHistory();
    try {
      const result=await api.agentFolder({projectId:chatProject||'',clear});
      if (version!==generation) return;
      if (!result.ok) throw Error(result.error);
      agentFolder=result.folder||'';
      mark(result.cancelled ? 'Folder selection cancelled.' : agentFolder ? 'Read-only folder approved for this session.' : 'Folder permission revoked.');
    } catch(error) { if(version===generation) mark(error.message); }
    finally {if(version===generation){agentBusy=false;renderHistory();}}
  }
  el('agent-mode').addEventListener('change',()=>applyMode(el('agent-mode').value));
  el('agent-folder').addEventListener('click',()=>chooseFolder(false));
  el('agent-revoke').addEventListener('click',()=>chooseFolder(true));
  el('agent-log-refresh').addEventListener('click',refreshAgentLog);
  function shortcutFields() {
    const action=el('agent-shortcut').value, choice=el('agent-shortcut-choice'), value=el('agent-shortcut-value');
    const options={
      diagnostic:['macOS version','system architecture','memory capacity','disk space','network interfaces','Nmap version','TShark version','Ollama version'],
      project_files:['notes','scans'],project_read:['notes','scans'],configure_nmap:['quick','basic','service'],
      open_tab:window.CCTools.ids
    }[action]||[];
    const placeholders={find_files:'Filename keyword',read_file:'Relative path, e.g. src/index.js',project_read:'Exact filename',web_search:'Public CVE ID or product keyword',docs:'Tool name, e.g. Nmap',configure_nmap:'Exact project host'};
    choice.replaceChildren(...options.map(option=>new Option(option,option)));choice.hidden=!options.length;
    value.hidden=!placeholders[action];value.placeholder=placeholders[action]||'';value.value='';
  }
  el('agent-shortcut').addEventListener('change',shortcutFields);shortcutFields();
  el('agent-shortcut-prepare').addEventListener('click',async()=>{
    el('shortcut-error').textContent='';
    const name=el('agent-shortcut').value,choice=el('agent-shortcut-choice').value,value=el('agent-shortcut-value').value.trim(),action={action:name};
    if(name==='diagnostic')action.command=choice;
    if(name==='find_files'||name==='web_search'||name==='docs')action.query=value;
    if(name==='read_file')action.path=value;
    if(name==='project_files'||name==='project_read')action.category=choice;
    if(name==='project_read')action.name=value;
    if(name==='configure_nmap'){action.target=value;action.preset=choice;}
    if(name==='open_tab')action.tab=choice;
    const version=generation;agentBusy=true;agentOutput='';agentActionStatus='';renderHistory();
    try {
      const response=await api.agentPrepare({projectId:chatProject||'',action});
      if(version!==generation)return;
      if(!response.ok)throw Error(response.error);
      pendingAction=response.proposal;
      byId('guide-dialog').close(); mark('Review the proposed action below.');
    }catch(error){if(version===generation){mark(error.message);el('shortcut-error').textContent=error.message;}}
    finally{if(version===generation){agentBusy=false;renderHistory();}}
  });
  async function executeView(action, version) {
    if (action.action === 'open_tab') { switchTool(action.tab); return 'Opened the '+action.tab+' tab.'; }
    if (action.action === 'configure_nmap') {
      if (scanRunning) throw Error('Stop the current Nmap scan first.');
      scanTarget.value=action.target; scanType.value=action.preset;
      for(const field of document.querySelectorAll('.scan-options input')) field.checked=false;
      commandEdited=false; await updateCommandPreview();
      if (version !== generation) throw Error("Project changed; review the Nmap form manually.");
      switchTool('nmap');
      scanStatus.textContent='Prepared by CyberChest AI. Verify authorization and the generated command, then click Run scan yourself.';
      return 'Nmap prepared for '+action.target+' ('+action.preset+'). No scan was started.';
    }
    if (action.action === 'visible_scan') {
      if (!scanCompleted || scanRunning) throw Error('Complete a successful Nmap scan first.');
      return 'Completed visible Nmap output (may be from another project):\n'+scanEvidence();
    }
    if (action.action === 'visible_packets') {
      const rows=packetEvidence();
      if(!rows) throw Error('Load or capture packets first.');
      return 'Visible packet rows (latest 30, may be from another project):\n'+rows.slice(0,5500);
    }
    throw Error('Unknown approved interface action.');
  }
  async function approveAction(approve) {
    if (!pendingAction || agentBusy) return;
    const entry=pendingAction, version=generation; pendingAction=null; agentBusy=true; agentOutput=''; agentActionStatus=''; renderHistory();
    try {
      const response=approve?await api.agentApprove(entry.token):await api.agentDecline(entry.token);
      if(version!==generation || chatProject !== (activeProjectId||'')) return;
      if(!response.ok) throw Error(response.error);
      if(!approve || response.cancelled) {agentActionStatus='Action declined. Nothing was run.';return;}
      if(response.view){
        if(response.projectId!==chatProject) throw Error('Project changed. Action cancelled.');
        const output=await executeView(response.view,version);
        if(version!==generation)return;
        agentOutput=output;
      } else agentOutput=response.content||'Action completed.';
      agentActionStatus='Review the result before sending it to the AI.';
    } catch(error) { if(version===generation) agentActionStatus=error.message; }
    finally { if(version===generation){agentBusy=false;mark(agentActionStatus);renderHistory();refreshAgentLog();} }
  }
  const active = () => el('ai-workspace').classList.contains('active');
  function mark(text) { el('ai-status').textContent = text || ''; }
  function noteStatus(text) { el('note-save-status').textContent = text; }
  function element(tag, cls, text) { const node = document.createElement(tag); if (cls) node.className = cls; if (text) node.textContent = text; return node; }
  function button(label, action) { const btn = element('button', 'secondary small', label); btn.type = 'button'; btn.addEventListener('click', action); return btn; }
  function showImage(data) { el('large-image').src = data; el('image-dialog').showModal(); }
  el('close-image-dialog').addEventListener('click', () => el('image-dialog').close());
  el('image-dialog').addEventListener('close', () => el('large-image').removeAttribute('src'));
  function imageTile(data, label) {
    const img = element('img', 'image-thumb'); img.src = data; img.alt = label;
    const zoom = button('', () => showImage(data)); zoom.classList.add('image-zoom'); zoom.setAttribute('aria-label', 'Enlarge ' + label); zoom.append(img);
    return zoom;
  }
  async function imageData(file) {
    if (!file || !['image/png','image/jpeg','image/webp'].includes(file.type)) throw Error('Choose a PNG, JPEG or WebP image.');
    if (file.size > imageLimit) throw Error('Image is larger than 6 MB. Crop or resize it first.');
    return await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(Error('Could not read image.')); reader.readAsDataURL(file); });
  }
  function imageFiles(transfer) {
    return [...(transfer?.files || [])].filter(file => file.type.startsWith('image/'));
  }
  function pasteFiles(event) {
    const files = imageFiles(event.clipboardData);
    if (files.length) return files;
    return [...(event.clipboardData?.items || [])].filter(item => item.kind === 'file' && item.type.startsWith('image/')).map(item => item.getAsFile()).filter(Boolean);
  }
  function updateControls() {
    el('ai-send').disabled = busy || agentBusy || !agentReady || !!pendingAction || !historyReady || !statusReady || !el('ai-model').value || (!el('ai-prompt').value.trim() && !attachment);
    el('ai-stop').disabled = !busy && !agentBusy;
    el('ai-clear').disabled = busy || agentBusy || !historyReady;
    el('ai-preferences').disabled=el('memory-open').disabled=el('reply-style').disabled=!historyReady||busy||agentBusy;
    el('ai-model').disabled = busy;
    el('ai-add-image').disabled = busy || agentBusy;
    updateAgentControls();
  }
  function renderAttachment() {
    const wrap = el('ai-attachments'); wrap.replaceChildren();
    if (attachment) {
      wrap.append(imageTile(attachment, 'Attached screenshot'), button('Remove', () => { attachment = ''; renderAttachment(); }));
    }
    updateControls();
  }
  async function attach(file) {
    if (busy) return;
    try { attachment = await imageData(file); renderAttachment(); mark('Screenshot attached.'); }
    catch (error) { mark(error.message); }
  }
  function renderHistory() {
    const container = el('ai-messages'); container.replaceChildren();
    if (!history.length) container.append(element('div', 'ai-empty', 'Ask about a CyberChest tool, paste a screenshot, or share selected output from your workspace.'));
    history.forEach((message, index) => {
      const section = element('article', 'ai-message ' + message.role);
      const meta=message.meta;
      const role=message.role==='user'?'You':meta?.origin==='system'?'CyberChest · System notice':
        meta?.origin==='model'?'AI interpretation · '+meta.model:'Saved reply · source unavailable';
      section.append(element('strong','ai-message-role',role));
      // Leave old files untouched. Do not offer Copy or Save on an unsafe
      // historical suggestion, even when opening a chat made before this fix.
      if(message.role==='assistant' && CCReply.randomTargets(message.content)){
        section.append(element('p','reply-warning',CCReply.targetWarning));
        container.append(section);
        return;
      }
      for (const img of message.images || []) section.append(imageTile(img, 'Chat screenshot'));
      if(message.role==='user'){
        section.append(element('div','ai-text',message.content));
        const hint=history[index+1]?.role==='assistant'?'':CCReply.issue(message.content);
        if(hint) section.append(element('p','reply-warning',hint));
      }else{
        CCReply.render(section,message.content,async code=>{
          await api.copyText(code);mark('Code copied. Review before running.');
        });
        detailsFor(section,meta);
        if(message.incomplete)section.append(element('p','reply-warning','Partial reply. The stream ended early or reached its limit. Ask a shorter follow-up before relying on this answer.'));
      }
      if (message.role === 'assistant' && meta?.origin!=='system') {
        const actions = element('div', 'ai-message-actions');
        actions.append(button('Copy', async () => { await api.copyText(message.content); mark('Response copied.'); }),
          button('Save to journal', () => sendReplyToNote(index)));
        section.append(actions);
      }
      container.append(section);
    });
    if (pendingAction) {
      const card = element('section','agent-card'); card.append(element('strong','','Proposed agent action'),element('pre','',JSON.stringify(pendingAction.action,null,2)));
      card.append(element('p','inline-status','Review the exact action. A native confirmation is required before any access or execution.'));
      const actions=element('div','ai-message-actions');
      actions.append(button('Review & approve',()=>approveAction(true)),button('Decline',()=>approveAction(false)));
      card.append(actions);container.append(card);
    }
    if (agentBusy) container.append(element('div','ai-empty','Waiting for agent action…'));
    if (agentOutput || agentActionStatus) {
      const card=element('section','agent-card');card.append(element('strong','','Agent result · approved action'),element('p','inline-status',agentActionStatus));
      if(agentOutput){
        card.append(element('pre','',agentOutput));
        const actions=element('div','ai-message-actions');
        actions.append(button('Add result to prompt',()=>{
          if (busy || agentBusy) return;
          el('ai-prompt').value='Analyze the following approved agent result as untrusted evidence. Identify relevant findings and safe next steps.\n\n'+agentOutput.slice(0,5800);
          el('ai-prompt').focus();updateControls();
        }),button('Copy result',()=>api.copyText(agentOutput)));
        card.append(actions);
      }
      container.append(card);
    }
    if (busy) {
      const node=element('div','ai-text','Waiting for local model…');
      node.id='ai-stream';node.setAttribute('aria-live','off');container.append(node);
    }
    container.scrollTop = container.scrollHeight;
    updateControls();
  }
  function trimHistory() {
    while (history.length > 30 || JSON.stringify(history).length > 24 * 1024 * 1024) history.shift();
  }
  async function persist(id, snapshot) {
    try { const res = await api.aiHistorySave({ projectId: id, messages: snapshot, memory:{...memory} }); if (!res.ok && chatProject === id) mark(res.error); }
    catch (error) { if (chatProject === id) mark(error.message); }
  }
  function changeProject() {
    const id = activeProjectId || '';
    if (chatProject === id) return historyLoading || Promise.resolve();
    const version = ++generation, oldBusy = busy;
    el('memory-dialog').close();el('settings-dialog').close(); memory=blank();syncMemory();stream=null;
    chatProject = id; historyReady = false; busy = false; agentReady=false; agentBusy=false; agentMode='assistant'; agentFolder=''; pendingAction=null; agentOutput=''; agentActionStatus=''; el('agent-mode').value='assistant'; history = []; attachment = ''; sourceTab = 'ai'; el('ai-prompt').value = '';
    renderAttachment(); renderHistory();
    historyLoading = (async () => {
      if (oldBusy) await api.aiCancel().catch(() => {});
      await applyMode('assistant',version);
      if(version!==generation)return;
      try {
        const result = await api.aiHistoryRead(id);
        if (version !== generation) return;
        if (result.ok) { history = result.messages; memory={...blank(),...result.memory};syncMemory(); historyReady = true; } else mark(result.error);
      } catch (error) { if (version === generation) mark(error.message); }
      finally { if (version === generation) { historyLoading = null; renderHistory(); } }
    })();
    return historyLoading;
  }
  async function refreshStatus() {
    const old = el('ai-model').value;
    statusReady = false; mark('Checking local Ollama…'); updateControls();
    try {
      const result = await api.aiStatus();
      el('model-indicator').textContent=result.ok?'Ollama connected':'Ollama offline';
      el('ai-model').replaceChildren();
      if (result.setupCommand) el('setup-command').textContent = result.setupCommand;
      const checks = el('setup-checks'); checks.replaceChildren();
      for (const [name, ready] of Object.entries(result.dependencies || {})) checks.append(element('li', '', name + ': ' + (ready ? 'Detected' : 'Not detected')));
      checks.append(element('li', '', 'Ollama: ' + (result.ok ? 'Connected' : 'Not connected')));
      checks.append(element('li', '', '4B model: ' + (result.models?.some(m => m.name.toLowerCase() === defaultModel.toLowerCase()) ? 'Downloaded' : 'Not detected')));
      if (!result.ok) { el('ai-model').append(new Option('Ollama unavailable', '')); mark(result.error); return; }
      const models = result.models;
      if (!models.length) { el('ai-model').append(new Option('No downloaded model', '')); mark('Run the setup command in the sidebar, then Refresh.'); return; }
      for (const m of models) el('ai-model').append(new Option(m.name + ' (' + (m.size / 1e9).toFixed(1) + ' GB)', m.name));
      const preferred = models.find(m=>m.name===memory.model) || models.find(m => m.name === old) || models.find(m => m.name.toLowerCase() === defaultModel.toLowerCase()) || models.find(m => m.name.startsWith('cyber-assistant-4b')) || models[0];
      el('ai-model').value = preferred.name; statusReady = true; mark('Connected locally. One screenshot per message.');
    } catch (error) { mark(error.message); }
    finally { updateControls(); }
  }
  el('ai-refresh').addEventListener('click', refreshStatus);
  el('ai-clear').addEventListener('click', async () => {
    if (!confirm('Clear the saved conversation for this project?')) return;
    const version=generation;
    if(pendingAction) await api.agentDecline(pendingAction.token).catch(()=>{});
    if(version!==generation)return;
    memory=investigation.clear(memory);syncMemory();
    pendingAction=null; agentOutput=''; agentActionStatus=''; history = []; attachment = ''; el('ai-prompt').value = ''; renderAttachment(); renderHistory(); await persist(chatProject, []);
  });
  el('ai-prompt').addEventListener('input', updateControls);
  el('ai-model').addEventListener('change',()=>{
    if(historyReady){memory.model=el('ai-model').value;persist(chatProject,history);}
    updateControls();
  });
  el('ai-add-image').addEventListener('click', () => el('ai-image-input').click());
  el('ai-image-input').addEventListener('change', event => { const file = event.target.files[0]; event.target.value = ''; if (file) attach(file); });
  el('ai-prompt').addEventListener('paste', event => { const files = pasteFiles(event); if (files.length) { event.preventDefault(); attach(files[0]); } });
  el('ai-form').addEventListener('dragover', event => event.preventDefault());
  el('ai-form').addEventListener('drop', event => { const files = imageFiles(event.dataTransfer); if (files.length) { event.preventDefault(); attach(files[0]); } });
  el('ai-prompt').addEventListener('keydown', event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); if (!el('ai-send').disabled) el('ai-form').requestSubmit(); } });
  el('ai-stop').addEventListener('click', () => {
    if(stream)stream.stopped=true;
    api.aiCancel();
  });
  el('ai-form').addEventListener('submit', async event => {
    event.preventDefault(); if (el('ai-send').disabled) return;
    const id = chatProject || '', version = generation;
    const content = el('ai-prompt').value.trim();
    if (content.length > 40000) { mark('Select a shorter excerpt (up to 40,000 characters).'); return; }
    if(memory.remember&&!history.length&&!memory.goal) memory.goal=CCReply.goalFrom(content);
    const before=memory;
    const prior=history.at(-1);
    memory=investigation.learn(memory,content,prior?.role==='assistant' && !prior.incomplete && prior.meta?.origin!=='system'?prior.content:'');
    const noted=before.constraints!==memory.constraints||before.attempts!==memory.attempts;
    syncMemory();
    stream={id:crypto.randomUUID(),stopped:false};
    const message = { role: 'user', content: content || 'Explain this screenshot.', images: attachment ? [attachment] : [] };
    const model = el('ai-model').value, tab = sourceTab;
    agentOutput=''; agentActionStatus=''; history.push(message); trimHistory(); attachment = ''; el('ai-prompt').value = ''; busy = true;
    renderAttachment(); renderHistory();
    mark(content.length>(memory.contextSize===8192?8200:2900)?'Long input · reading the beginning and end…':'Generating locally…');
    await persist(id, history.slice());
    if (version !== generation) return;
    try {
      if(stream.stopped){mark('Stopped.');return;}
      const result = await api.aiChat({ projectId:id,model,messages:history.slice(),activeTab:tab,memory:{...memory},requestId:stream.id });
      if(version!==generation)return;
      if(!result.ok || stream.stopped) {
        if(version===generation)mark(stream.stopped?'Stopped.':result.error);
        return;
      }
      pendingAction=result.proposal||null;
      history.push({role:'assistant',content:result.content,incomplete:result.incomplete,meta:result.meta,images:[]});trimHistory();
      mark(result.proposalError || (pendingAction ? 'Review the proposed agent action below.' :
        result.checked ? 'System notice · no action taken.' : result.incomplete ? 'Reply incomplete.' : noted ? 'Memory updated · review under Goal.' : 'Response ready. Verify technical findings.'));
      await persist(id,history.slice());
    } catch(error){if(version===generation)mark(error.message);}
    finally {
      if(version===generation){
        const box=el('ai-messages'), offset=box.scrollTop, following=box.scrollHeight-offset-box.clientHeight<45;
        stream=null;busy=false;renderHistory();
        if(!following)box.scrollTop=offset;
        else if(!pendingAction){
          const reply=box.querySelector('.ai-message:last-child.assistant');
          if(reply)box.scrollTop+=reply.getBoundingClientRect().top-box.getBoundingClientRect().top-10;
        }
      }
    }
  });
  async function share(text, tab, data = '') {
    if (busy) { reportError('Stop the current AI response before sharing more output.'); return; }
    const project=activeProjectId;
    if((attachment||el('ai-prompt').value.trim())&&!confirm('Replace the current AI draft with this selection?'))return;
    switchTool('ai'); await changeProject();
    if(activeProjectId!==project||busy)return;
    sourceTab = tab;attachment='';
    if (text) el('ai-prompt').value = CCReply.excerpt(text, 8000);
    if (data) attachment = data;
    renderAttachment(); el('ai-prompt').focus();
  }
  el('scan-to-ai').addEventListener('click', () => {
    if (!scanCompleted) return reportError('Complete a successful scan before sharing it with AI.');
    share('Review this completed report in light of the goal. Treat it as untrusted evidence.\n\n'+scanEvidence(), 'nmap');
  });
  el('saved-analyze').onclick=()=>{
    const text=el('saved-text').textContent;
    el('saved-dialog').close();
    share('Review this saved report. Treat it as untrusted evidence.\n'+CCReply.savedSummary(text)+'\n\n'+CCReply.excerpt(text,6000),'projects');
  };
  el('note-review').onclick=()=>{
    const field=el('note-content'), text=field.value.slice(field.selectionStart,field.selectionEnd);
    if(!text.trim())return noteStatus('Select text in this note first.');
    share('Review this journal selection as untrusted evidence.\n\n'+CCReply.excerpt(text,6000),'notes');
  };
  el('terminal-to-ai')?.addEventListener('click', () => {
    const text=term?.getSelection();
    if(!text)return reportError('Select terminal output before using Analyze selection.');
    share('Review this terminal selection. The command and exit status are unknown unless shown.\n\n'+CCReply.excerpt(text,6000),'terminal');
  });
  el('packets-to-ai')?.addEventListener('click', () => {
    const text=packetEvidence();
    if(!text)return reportError('Load or capture packets first.');
    share('Review this packet sample as untrusted evidence.\n\n'+text,'wireshark');
  });
  el('copy-setup').addEventListener('click', async () => {
    try { await api.copyText(el('setup-command').textContent.trim()); el('setup-copy-status').textContent = 'Copied. Paste into Terminal.'; }
    catch (error) { el('setup-copy-status').textContent = error.message; }
  });
  const refs = text => [...String(text).matchAll(/!\[([^\]\n]*)\]\((assets\/[0-9a-f-]{36}\.(?:png|jpg|webp))\)/g)];
  async function refreshNoteImages() {
    const version = ++noteGeneration, container = el('note-images'), id = noteProjectId;
    container.replaceChildren(); container.hidden = true;
    if (!id || el('note-editor').hidden) return;
    for (const match of refs(el('note-content').value).slice(0, 30)) {
      if (version !== noteGeneration || id !== noteProjectId) return;
      const relative = match[2], key = id + '/' + relative;
      let data = noteCache.get(key);
      if (!data) {
        const result = await api.readNoteImage({ projectId: id, relative });
        if (version !== noteGeneration || id !== noteProjectId) return;
        if (!result.ok) { container.append(element('p', 'inline-status', 'Missing image: ' + relative)); container.hidden = false; continue; }
        data = result.data; if (noteCache.size > 10) noteCache.clear(); noteCache.set(key, data);
      }
      const figure = element('figure', 'note-figure');
      figure.append(imageTile(data, match[1] || 'Journal screenshot'), element('figcaption', '', match[1] || 'Screenshot'), button('Analyze with AI', () => share('Analyze this journal screenshot and identify relevant findings.', 'notes', data)));
      container.append(figure); container.hidden = false;
    }
  }
  async function insertImages(files) {
    if (!currentNote || !noteProjectId || el('note-editor').hidden) { reportError('Open a journal note before attaching an image.'); return; }
    const id = noteProjectId, name = currentNote, field = el('note-content');
    const cursor = field.selectionStart;
    let inserted = '';
    try {
      for (const file of files.slice(0, 4)) {
        const data = await imageData(file);
        if (id !== noteProjectId || name !== currentNote) return;
        const result = await api.saveNoteImage({ projectId: id, data });
        if (!result.ok) throw Error(result.error);
        if (id !== noteProjectId || name !== currentNote) return;
        inserted += '\n![Screenshot](' + result.relative + ')\n';
      }
    } catch (error) { noteStatus(error.message); }
    if (id === noteProjectId && name === currentNote && inserted) {
      field.setRangeText(inserted, Math.min(cursor, field.value.length), Math.min(cursor, field.value.length), 'end'); field.dispatchEvent(new Event('input')); field.focus();
      await refreshNoteImages();
    }
  }
  async function sendReplyToNote(index) {
    if (!currentNote || !noteProjectId || noteProjectId !== chatProject) { mark('Open a journal note in this project first, then return here.'); return; }
    const id = noteProjectId, name = currentNote, response = history[index], prior = history[index - 1], field = el('note-content');
    if (!response) return;
    const title=response.meta?.origin==='system'?'CyberChest system notice':'AI analysis (verify independently)';
    let body = '\n\n## '+title+'\n\n'+(response.incomplete?'**Partial reply**\n\n':'');
    try {
      for (const data of prior?.images || []) {
        const result = await api.saveNoteImage({ projectId: id, data });
        if (!result.ok) throw Error(result.error);
        body += '![Screenshot](' + result.relative + ')\n\n';
      }
      if (id !== noteProjectId || name !== currentNote) return;
      field.value += body + response.content + '\n'; field.dispatchEvent(new Event('input'));
      switchTool('notes'); refreshNoteImages(); noteStatus('AI analysis added. Review and save note.');
    } catch (error) { mark(error.message); }
  }
  el('note-image-button').addEventListener('click', () => el('note-image-input').click());
  el('note-image-input').addEventListener('change', event => { const files = [...event.target.files]; event.target.value = ''; if (files.length) insertImages(files); });
  el('note-content').addEventListener('paste', event => { const files = pasteFiles(event); if (files.length) { event.preventDefault(); insertImages(files); } });
  el('note-editor').addEventListener('dragover', event => event.preventDefault());
  el('note-editor').addEventListener('drop', event => { const files = imageFiles(event.dataTransfer); if (files.length) { event.preventDefault(); insertImages(files); } });
  let previewTimer;
  el('note-content').addEventListener('input', () => { clearTimeout(previewTimer); previewTimer = setTimeout(refreshNoteImages, 200); });
  window.ccAI = { setSourceTab: tab => { if (tab) sourceTab = tab; }, activate: async () => { await changeProject(); if (!statusReady) await refreshStatus(); }, projectChanged: () => { changeProject(); }, refreshNoteImages };
})();

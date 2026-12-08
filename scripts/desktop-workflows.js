(async()=>{
 const evidence=[]; const check=(v,label)=>{if(!v)throw new Error(label);evidence.push(label)};
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 check(document.title==='CyberChest','M01 desktop window loaded');
 for(const t of ['terminal','nmap','wireshark','projects','notes']){document.querySelector(`[data-tool="${t}"]`).click();check(byId(t+'-workspace').classList.contains('active'),'M02 navigation '+t);}
 switchTool('terminal'); await startTerminal(); check(running,'terminal PTY started');
 api.writeShell('pwd\recho CYBERCHEST_TEST\r');await wait(500);
 const terminalText=()=>Array.from({length:term.buffer.active.length},(_,i)=>term.buffer.active.getLine(i)?.translateToString()).join('\n');
 check(terminalText().includes('CYBERCHEST_TEST'),'M03 terminal returned test output');
 const old=terminalText();await startTerminal(true);api.writeShell('echo RESTART_OK\r');await wait(400);check(terminalText().includes('RESTART_OK'),'restart shell executes commands');check(!terminalText().includes('CYBERCHEST_TEST'),'restart clears visible terminal and scrollback');
 const cwdNode=nodes.get(directory);check(cwdNode,'active cwd exists in tree');cwdNode.button.click();await wait(2200);check(cwdNode.children.hidden,'active cwd stays collapsed across directory polls');
 api.writeShell('echo /bin/ech');await wait(200);const input=byId('terminal-screen').querySelector('textarea');input.focus();input.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',code:'Tab',keyCode:9,bubbles:true,cancelable:true}));api.writeShell('\r');await wait(400);check(terminalText().includes('/bin/echo'),'Tab completes a real shell path through terminal input');
 const root=nodes.get('/');await expand(root);const users=nodes.get('/Users');await expand(users);check(users.loaded,'M04 two directory levels expanded'); users.button.click();check(users.children.hidden,'M04 collapse folder');check(byId('selected-path').textContent==='/Users','M05 selected absolute path');
 byId('new-project').click();byId('new-project-name').value='Acceptance Alpha';byId('confirm-create-project').click();
 for(let i=0;i<100&&!activeProjectId;i++)await wait(50);
 const a={ok:!!activeProjectId,project:{id:activeProjectId}},b=await api.createProject({name:'Acceptance Beta'});check(a.ok&&b.ok,'create project form and button');
 await loadProjects();await selectProject(a.project.id);switchTool('notes');
 await loadNotesForProject();byId('new-note').click();byId('new-note-name').value='Test Entry';byId('confirm-create-note').click();
 for(let i=0;i<100&&currentNote!=='Test Entry.md';i++)await wait(50);
 const created={ok:currentNote==='Test Entry.md',name:currentNote};check(created.ok,'M07 create journal form and button');
 byId('note-content').value='# Test Entry\nCyberChest note saved 123';byId('note-content').dispatchEvent(new Event('input'));byId('save-note').click();await wait(200);await openNote(created.name);
 byId('note-content').value='# Test Entry\nCyberChest note revised 456';byId('note-content').dispatchEvent(new Event('input'));await saveCurrentNote();await openNote(created.name);check(byId('note-content').value.includes('revised 456'),'M09 edit and reopen');
 const duplicate=await api.saveNote({projectId:a.project.id,name:'Test Entry',content:'lost'});check(!duplicate.ok,'duplicate note rejected');
 byId('note-content').value+=' dirty';byId('note-content').dispatchEvent(new Event('input'));const nativeConfirm=window.confirm;window.confirm=()=>false;check(setActiveProject(b.project.id)===false&&activeProjectId===a.project.id,'dirty project switch cancelled');window.confirm=()=>true;check(setActiveProject(b.project.id)&&byId('note-editor').hidden&&!currentNote,'cross-project editor cleared');window.confirm=nativeConfirm;
 const persisted=await api.readNote({projectId:a.project.id,name:created.name});check(persisted.content.includes('revised 456')&&!persisted.content.includes('dirty'),'discarded draft did not overwrite saved note');
 await selectProject(a.project.id);await openNote(created.name);
 await api.saveNote({projectId:a.project.id,name:'Beta lab',content:'unrelated'});byId('note-search').value='revised';await loadNotesForProject();check(byId('note-list').children.length===1,'S02 search saved note content');await openNote(created.name);check(byId('note-search-matches').querySelector('mark')?.textContent==='revised','search highlights matching note text');byId('note-search').value='';highlightNoteSearch();check(byId('note-search-matches').hidden,'clearing search hides highlights');
 switchTool('nmap');scanCommand.value='nmap -sT -Pn -p 22,80 127.0.0.1';scanCommand.dispatchEvent(new Event('input'));scanButton.click();for(let i=0;i<100&&(scanRunning||!scanCompleted);i++)await wait(100);check(scanCompleted&&scanOutput.textContent.includes('127.0.0.1'),'M06 live loopback scan');check(byId('scan-results').children.length>0,'structured host and port results');
 byId('save-command').click();byId('save-scan').click();await wait(300);await selectProject(a.project.id);check(byId('project-history').children.length>=2,'saved scan and command history');
 byId('scan-to-note').click();await wait(300);const journal=await api.readNote({projectId:a.project.id,name:created.name});check(journal.content.includes('Nmap scan')&&journal.content.includes('127.0.0.1'),'S04 scan saved into journal');
 const invalid=await api.previewNmap({target:'not a valid target!',preset:'basic'});check(!invalid.ok,'M10 invalid target readable error');
 const managed=await api.startNmap({command:'nmap -oX /tmp/disallowed.xml 127.0.0.1'});check(!managed.ok,'managed scan output cannot be redirected');
 const dep=await api.detectNmap();check(dep.ok,'Nmap dependency detection');
 byId('new-project').click();document.querySelector('#project-dialog button[value="cancel"]').click();check(!projectDialog.open,'empty project dialog cancel bypasses validation');
 switchTool('nmap');return {evidence,projectId:a.project.id,note:created.name,terminalStatus:terminalStatus.textContent,scanStatus:scanStatus.textContent,captureStatus:byId('ws-status').textContent};
})()

const api = window.cyberChest;
const byId = (id) => document.getElementById(id);
// Cancel and close never submit a form or trigger required-field validation.
document.addEventListener("click", event => {
  const button = event.target.closest("button[data-dismiss]");
  if (button && !button.disabled) button.closest("dialog").close("cancel");
});
let projects = [];
let activeProjectId = "";
let activeDetails = null;
let currentNote = "";
let noteProjectId = "", savedNoteContent = "", projectRequest = 0, noteRequest = 0;
function reportError(message) { byId("global-status").textContent = message || ""; }
function mayDiscard() { return !noteDirty || confirm("Discard unsaved note changes?"); }
let noteDirty = false;

function switchTool(tool) { return window.workbench.open(tool); }

function setActiveProject(id) {
  if ((id || '') !== activeProjectId) {
    if (!mayDiscard()) { byId('notes-project').value = activeProjectId; byId('nmap-project').value = activeProjectId; return false; }
    noteRequest++; currentNote = ''; noteProjectId = ''; noteDirty = false;
    byId('note-content').value = ''; byId('note-name').value = ''; byId('note-editor').hidden = true;
    byId('note-list').replaceChildren();
  }
  activeProjectId = id || "";
  window.ccAI?.projectChanged();
  window.workbench?.projectChanged();
  const project = projects.find((item) => item.id === activeProjectId);
  byId("active-project-label").textContent = project ? project.name : "No project selected";
  document.querySelectorAll(".current-project-chip").forEach((chip) => chip.textContent = project ? project.name : "No project");
  byId("nmap-project").value = activeProjectId;
  byId("notes-project").value = activeProjectId;
  if (byId("save-command")) byId("save-command").disabled = !activeProjectId || !byId("scan-command").value.trim();
  if (byId("save-scan")) byId("save-scan").disabled = !activeProjectId || !scanCompleted;
  return true;
}

async function loadProjects(preferredId) {
  const response = await api.listProjects();
  if (!response.ok) { reportError(response.error); return; }
  reportError((response.warnings || []).join("; "));
  projects = response.projects;
  byId("projects-root").textContent = response.root;
  byId("project-count").textContent = projects.length;
  renderProjectOptions();
  window.workbench?.projectChanged();
  renderProjectList();
  const next = preferredId || activeProjectId;
  if (next && projects.some((project) => project.id === next)) setActiveProject(next);
}

function renderProjectOptions() {
  const configs = [[byId("nmap-project"), "Don't save to a project"], [byId("notes-project"), "Select a project"]];
  configs.forEach(([select, placeholder]) => {
    const value = select.value;
    select.replaceChildren(new Option(placeholder, ""), ...projects.map((project) => new Option(project.name, project.id)));
    select.value = projects.some((project) => project.id === value) ? value : "";
  });
}

function renderProjectList() {
  const list = byId("project-list");
  list.replaceChildren();
  projects.forEach((project) => {
    const button = document.createElement("button");
    button.className = "project-item" + (project.id === activeProjectId ? " active" : "");
    const strong = document.createElement("strong");
    strong.textContent = project.name;
    const meta = document.createElement("span");
    meta.textContent = [project.status, project.target].filter(Boolean).join(" • ") || "No target set";
    button.append(strong, meta);
    button.addEventListener("click", () => selectProject(project.id));
    list.append(button);
  });
}

async function selectProject(id) {
  if (projectDetailsDirty(activeProjectId) && !confirm("Discard unsaved project details?")) return;
  const version = ++projectRequest;
  const response = await api.projectDetails(id);
  if (version !== projectRequest) return;
  if (!response.ok) { reportError(response.error); return; }
  if (!setActiveProject(id)) return;
  activeDetails = response;
  window.workbench?.evidence(response);
  renderProjectList();
  byId("project-empty").hidden = true;
  byId("project-form").hidden = false;
  byId("project-id").value = id;
  byId("project-name").value = response.project.name;
  byId("project-target").value = response.project.target || "";
  byId("project-status").value = response.project.status || "Active";
  byId("project-description").value = response.project.description || "";
  byId("project-form-title").textContent = response.project.name;
  renderHistory(response);
  byId("project-stats").innerHTML = `<div class="stat"><strong>${response.notes.length}</strong>Notes</div><div class="stat"><strong>${response.scans.length}</strong>Scans</div><div class="stat"><strong>${response.commands.length}</strong>Commands</div>`;
}

const projectDialog = byId("project-dialog");
function showProjectDialog() { byId("create-project-error").textContent = ""; byId("create-project-form").reset(); projectDialog.showModal(); requestAnimationFrame(() => byId("new-project-name").focus()); }
byId("new-project").addEventListener("click", showProjectDialog);
document.querySelector(".create-project-trigger").addEventListener("click", showProjectDialog);
byId("create-project-form").addEventListener("submit", async (event) => {
  if (event.submitter?.value === "cancel") return;
  event.preventDefault();
  const response = await api.createProject({ name: byId("new-project-name").value, target: byId("new-project-target").value, description: byId("new-project-description").value, status: "Active" });
  if (!response.ok) { byId("create-project-error").textContent = response.error; return; }
  projectDialog.close();
  await loadProjects();
  await selectProject(response.project.id);
  if (byId("notes-workspace").classList.contains("active")) await loadNotesForProject();
});

byId("project-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const response = await api.updateProject({ id: byId("project-id").value, name: byId("project-name").value, target: byId("project-target").value, status: byId("project-status").value, description: byId("project-description").value });
  byId("project-form-status").textContent = response.ok ? "Saved" : response.error;
  if (response.ok) { await loadProjects(response.project.id); await selectProject(response.project.id); }
});
byId("open-project-folder").addEventListener("click", async () => { if (activeProjectId) { const result = await api.openProjectFolder(activeProjectId); if (!result.ok) reportError(result.error); } });

const deleteProjectDialog = byId("delete-project-dialog");
let deletingProject = null, projectActionBusy = false;

function projectDetailsDirty(id) {
  const project = projects.find(item => item.id === id);
  return project && byId("project-id").value === id &&
    (byId("project-name").value !== project.name || byId("project-target").value !== (project.target || "") ||
     byId("project-status").value !== (project.status || "Active") || byId("project-description").value !== (project.description || ""));
}
function reportDraftError(id) {
  if (noteDirty && noteProjectId === id) return "Save your open note before exporting so your latest edits are included.";
  if (projectDetailsDirty(id)) return "Save your project details before exporting so your latest edits are included.";
  return "";
}

byId("export-project").addEventListener("click", async () => {
  const id = byId("project-id").value;
  if (!id || projectActionBusy) return;
  const draftError = reportDraftError(id);
  if (draftError) { reportError(draftError); return; }
  projectActionBusy = true; byId("export-project").disabled = true; byId("delete-project").disabled = true;
  try {
    const result = await api.exportProject(id);
    reportError(result.ok ? (result.cancelled ? "Report export cancelled. Your project is unchanged." : "Project report exported.") : result.error);
  } catch (error) { reportError(error.message); }
  finally { projectActionBusy = false; byId("export-project").disabled = false; byId("delete-project").disabled = false; }
});

function updateDeleteControls() {
  const confirmed = deletingProject && byId("delete-project-confirmation").value === deletingProject.name;
  byId("confirm-delete-project").disabled = projectActionBusy || !confirmed;
  byId("export-delete-project").disabled = projectActionBusy || !confirmed;
  deleteProjectDialog.querySelectorAll('button[value="cancel"]').forEach(button => button.disabled = projectActionBusy);
}
byId("delete-project-confirmation").addEventListener("input", updateDeleteControls);
byId("delete-project").addEventListener("click", async () => {
  if (projectActionBusy) return;
  const id = byId("project-id").value;
  if (!id) return;
  const details = await api.projectDetails(id);
  if (!details.ok) { reportError(details.error); return; }
  if (byId("project-id").value !== id) return;
  deletingProject = { id, name: details.project.name };
  byId("delete-project-name").textContent = details.project.name;
  byId("delete-project-path").textContent = details.folder;
  byId("delete-project-confirmation").value = "";
  byId("delete-project-error").textContent = "";
  byId("delete-project-unsaved").hidden = !((noteDirty && noteProjectId === id) || projectDetailsDirty(id));
  updateDeleteControls(); deleteProjectDialog.showModal(); byId("delete-project-confirmation").focus();
});
deleteProjectDialog.addEventListener("cancel", event => { if (projectActionBusy) event.preventDefault(); });
byId("delete-project-form").addEventListener("submit", async event => {
  if (event.submitter?.value === "cancel") return;
  event.preventDefault();
  if (!deletingProject || projectActionBusy || byId("delete-project-confirmation").value !== deletingProject.name) return;
  const project = deletingProject, exportFirst = event.submitter?.value === "export";
  const draftError = exportFirst ? reportDraftError(project.id) : "";
  if (draftError) { byId("delete-project-error").textContent = draftError + " Cancel deletion to return to editing."; return; }
  projectActionBusy = true; updateDeleteControls();
  byId("delete-project-error").textContent = exportFirst ? "Exporting report before deletion…" : "Moving project to Trash…";
  try {
    const result = await api.deleteProject({ id: project.id, confirmationName: byId("delete-project-confirmation").value, exportFirst });
    if (!result.ok) { byId("delete-project-error").textContent = result.error; return; }
    if (result.cancelled) { byId("delete-project-error").textContent = "Export cancelled. Your project has not been deleted."; return; }
    projectRequest++;
    if (noteProjectId === project.id) {
      noteRequest++; noteDirty = false; currentNote = ""; noteProjectId = ""; savedNoteContent = "";
      byId("note-content").value = ""; byId("note-name").value = "";
      byId("note-editor").hidden = true; byId("note-search-matches").hidden = true;
    }
    if (activeProjectId === project.id) {
      noteDirty = false; setActiveProject(""); activeDetails = null;
    }
    if (byId("project-id").value === project.id) {
      byId("project-form").reset(); byId("project-form").hidden = true; byId("project-id").value = "";
      byId("project-empty").hidden = false; byId("project-form-status").textContent = "";
      byId("project-history").replaceChildren(); byId("history-output").textContent = ""; byId("project-stats").replaceChildren();
    }
    byId("new-note").disabled = !activeProjectId;
    deletingProject = null; deleteProjectDialog.close();
    await loadProjects();
    reportError(result.exported ? "Report exported. Project moved to Trash." : "Project moved to Trash.");
  } catch (error) { byId("delete-project-error").textContent = error.message; }
  finally { projectActionBusy = false; updateDeleteControls(); }
});

byId("nmap-project").addEventListener("change", (event) => setActiveProject(event.target.value));
byId("notes-project").addEventListener("change", async (event) => { if (setActiveProject(event.target.value)) await loadNotesForProject(); });

async function loadNotesForProject(openName) {
  const list = byId("note-list");
  list.replaceChildren();
  byId("new-note").disabled = !activeProjectId;
  if (!activeProjectId) { byId("notes-empty").querySelector("h3").textContent="Select a project"; byId("notes-empty").querySelector("p").textContent="Choose a project to view its journal or create a new note."; byId("notes-empty").hidden = false; byId("note-editor").hidden = true; return; }
  const projectId = activeProjectId;
  const response = await api.projectDetails(projectId);
  if (projectId !== activeProjectId) return;
  if (!response.ok) { reportError(response.error); return; }
  activeDetails = response;
  window.workbench?.evidence(response);
  const search = byId("note-search").value.toLowerCase();
  const entries = await Promise.all(response.notes.map(async name => ({ name, content: search ? (await api.readNote({ projectId, name })).content || "" : "" })));
  if (projectId !== activeProjectId) return;
  entries.filter(entry => !search || (entry.name + "\n" + entry.content).toLowerCase().includes(search)).forEach(({name}) => {
    const button = document.createElement("button");
    button.className = "note-item" + (name === currentNote ? " active" : "");
    button.textContent = name;
    button.addEventListener("click", () => openNote(name));
    list.append(button);
  });
  byId("notes-empty").hidden = response.notes.length > 0;
  if (!response.notes.length) {
    byId("notes-empty").querySelector("h3").textContent="No journal entries yet";
    byId("notes-empty").querySelector("p").textContent="Create a new note for this project.";
  }
  if (response.notes.length && !currentNote && !openName) {
    byId("notes-empty").hidden=false;
    byId("notes-empty").querySelector("h3").textContent="Open a journal entry";
    byId("notes-empty").querySelector("p").textContent="Choose a note from the list or create a new one.";
  }
  if (openName) await openNote(openName);
}

async function openNote(name) {
  if (!mayDiscard()) return;
  const version = ++noteRequest, projectId = activeProjectId;
  const response = await api.readNote({ projectId, name });
  if (version !== noteRequest || projectId !== activeProjectId) return;
  if (!response.ok) { reportError(response.error); return; }
  currentNote = response.name; noteProjectId = projectId; savedNoteContent = response.content;
  byId("note-name").value = response.name;
  byId("note-content").value = response.content;
  byId("note-editor").hidden = false;
  byId("notes-empty").hidden = true;
  noteDirty = false;
  byId("note-save-status").textContent = "Saved";
  await loadNotesForProject();
  highlightNoteSearch();
  window.ccAI?.refreshNoteImages();
}

const noteDialog = byId("note-dialog");
byId("new-note").addEventListener("click", () => { if (!mayDiscard()) return; byId("create-note-form").reset(); byId("create-note-error").textContent = ""; noteDialog.showModal(); requestAnimationFrame(() => byId("new-note-name").focus()); });
byId("create-note-form").addEventListener("submit", async (event) => {
  if (event.submitter?.value === "cancel") return;
  event.preventDefault();
  const name = byId("new-note-name").value;
  const response = await api.saveNote({ projectId: activeProjectId, name, content: `# ${name.replace(/\.md$/i, "")}\n\n` });
  if (!response.ok) { byId("create-note-error").textContent = response.error; return; }
  noteDialog.close();
  currentNote = response.name;
  noteDirty = false;
  await loadProjects(activeProjectId);
  await loadNotesForProject(response.name);
});

async function saveCurrentNote() {
  if (!noteProjectId || noteProjectId !== activeProjectId) return;
  const projectId = noteProjectId, originalName = currentNote, content = byId('note-content').value, name = byId('note-name').value;
  const response = await api.saveNote({ projectId, originalName, expectedContent: savedNoteContent, name, content });
  if (projectId !== noteProjectId || originalName !== currentNote) return;
  byId("note-save-status").textContent = response.ok ? "Saved" : response.error;
  if (response.ok) { currentNote = response.name; savedNoteContent = content; noteDirty = byId("note-content").value !== content || byId("note-name").value !== name; await loadNotesForProject(); }
}
byId("save-note").addEventListener("click", saveCurrentNote);
[byId("note-name"), byId("note-content")].forEach((field) => field.addEventListener("input", () => { noteDirty = true; byId("note-save-status").textContent = "Unsaved changes"; }));
window.addEventListener("keydown", (event) => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s" && byId("notes-workspace").classList.contains("active") && !byId("note-editor").hidden) { event.preventDefault(); saveCurrentNote(); } });

const terminalStatus = byId("terminal-status"), fileStatus = byId("file-status"), tree = byId("computer-tree"), showHidden = byId("show-hidden");
const nodes = new Map(); let directory = "/", generation = 0, revealRequest = 0, term, fit, running = false, starting = false;
function resizeTerminal(){const workspace=byId("terminal-workspace");if(!term||!workspace.getClientRects().length)return;fit.fit();if(running)api.resizeShell({cols:term.cols,rows:term.rows});}
function markDirectory(){byId("current-folder").textContent="Shell folder: "+directory;for(const [fullPath,node] of nodes){node.button.classList.toggle("current",fullPath===directory);}}
function createFolder(name,fullPath,parent){const li=document.createElement("li"),button=document.createElement("button"),children=document.createElement("ul");button.className="folder-button";button.textContent="▸ "+name;button.title=fullPath;children.hidden=true;li.append(button,children);parent.append(li);const node={button,children,name,fullPath,loaded:false,loading:null,generation};nodes.set(fullPath,node);button.addEventListener("click",async()=>{byId("selected-path").textContent=fullPath;if(!children.hidden){children.hidden=true;button.textContent="▸ "+name;}else await expand(node);});return node;}
async function expand(node){node.children.hidden=false;node.button.textContent="▾ "+node.name;if(node.loaded)return;if(node.loading)return node.loading;node.loading=(async()=>{node.children.textContent="Loading…";let response;try{response=await api.listDirectory(node.fullPath);}catch(error){response={ok:false,error:error.message};}if(node.generation!==generation)return;node.children.replaceChildren();if(!response.ok){const item=document.createElement("li");item.textContent=response.error;node.children.append(item);return;}for(const entry of response.entries){if(!showHidden.checked&&entry.name.startsWith("."))continue;if(entry.isDirectory)createFolder(entry.name+(entry.isLink?" ↗":""),entry.path,node.children);else{const li=document.createElement("li"),label=document.createElement("span");label.className="file-label";label.tabIndex=0;label.addEventListener("click",()=>byId("selected-path").textContent=entry.path);label.textContent=entry.name+(entry.isLink?" ↗":"");label.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();label.click();}});label.title=entry.path;li.append(label);node.children.append(li);}}if(!node.children.childElementCount){const empty=document.createElement("li");empty.textContent="(No visible files)";node.children.append(empty);}node.loaded=true;markDirectory();})();try{await node.loading;}finally{node.loading=null;}}
async function revealDirectory(scroll=false){const request=++revealRequest,target=directory,version=generation;let fullPath="/",node=nodes.get("/");if(!node)return;await expand(node);for(const part of target.split("/").filter(Boolean)){if(version!==generation||request!==revealRequest)return;fullPath=fullPath==="/"?"/"+part:fullPath+"/"+part;node=nodes.get(fullPath);if(!node){fileStatus.textContent="Some of this path is hidden or inaccessible.";return;}await expand(node);}markDirectory();if(scroll)node.button.scrollIntoView({block:"nearest"});}
async function resetTree(){generation++;nodes.clear();tree.replaceChildren();createFolder("Computer /","/",tree);await revealDirectory();}
byId("reveal-folder").addEventListener("click",()=>revealDirectory(true));byId("refresh-tree").addEventListener("click",resetTree);showHidden.addEventListener("change",resetTree);
async function startTerminal(restart=false){if(!api||!term||(!restart&&running)||starting)return;starting=true;terminalStatus.textContent="Starting shell…";try{if(restart){running=false;term.reset();}const response=await api.startShell(restart);if(!response.ok)throw new Error(response.error);running=true;directory=response.directory;terminalStatus.textContent="Shell running";resizeTerminal();await resetTree();term.focus();}catch(error){terminalStatus.textContent="Shell could not start";term.writeln("\r\n"+error.message.replace(/\n/g,"\r\n"));}finally{starting=false;}}
byId("restart-terminal").addEventListener("click",()=>{if(!starting&&(!running||confirm("Restart the shell and stop its current command?")))startTerminal(true);});
if(!api||!window.Terminal||!window.FitAddon){terminalStatus.textContent="Open with npm start after running npm install.";}else{term=new Terminal({cursorBlink:true,fontSize:14,fontFamily:"Menlo, Monaco, Consolas, monospace",scrollback:5000,theme:{background:"#10151d",foreground:"#d6e0ec",cursor:"#e6af62",selectionBackground:"#53698980"}});fit=new FitAddon.FitAddon();term.loadAddon(fit);term.open(byId("terminal-screen"));term.attachCustomKeyEventHandler(event=>{if(event.key==="Tab"&&!event.ctrlKey&&!event.altKey&&!event.metaKey){if(event.type==="keydown"){event.preventDefault();if(running)api.writeShell(event.shiftKey?"\x1b[Z":"\t");}return false;}return true;});const unsub=[api.onData((data)=>term.write(data)),api.onExit((code)=>{running=false;terminalStatus.textContent="Shell exited ("+code+")";}),api.onDirectory(({directory:next})=>{const changed=directory!==next;directory=next;markDirectory();if(changed)revealDirectory();}),api.onDirectoryError((message)=>fileStatus.textContent=message)];term.onData((data)=>{if(running)for(let i=0;i<data.length;i+=16384)api.writeShell(data.slice(i,i+16384));});const observer=new ResizeObserver(resizeTerminal);observer.observe(byId("terminal-screen"));startTerminal();}

// xterm draws its own selection on a canvas. Let it focus the helper
// textarea first, then offer the normal edit actions on that selection.
api?.onTerminalSelectAll(()=>term?.selectAll());
byId("terminal-screen").addEventListener("contextmenu", event => {
  if (!term) return;
  event.preventDefault();
  term.focus();
  api.terminalMenu(term.hasSelection());
});
let completedSummary = '';
const scanTarget=byId("scan-target"),scanType=byId("scan-type"),scanButton=byId("scan-button"),cancelScan=byId("cancel-scan"),scanCommand=byId("scan-command"),scanStatus=byId("scan-status"),scanOutput=byId("scan-output");let scanRunning=false,previewVersion=0,scanCompleted=false,commandEdited=false,lastScanCommand="",lastScanTarget="";
const explanations={basic:"A balanced first look using Nmap's default selection of common ports.",quick:"A faster scan of fewer common ports using -T4 and -F.",service:"Adds -sV to identify services and version information on open ports.",ports:"Adds -p- to test every TCP port; this can take considerably longer.","operating-system":"Adds -O to estimate the operating system; elevated privileges may be required."};
function scanRequest(){return{target:scanTarget.value,preset:scanType.value,options:{skipDiscovery:byId("skip-discovery").checked,traceroute:byId("traceroute").checked,verbose:byId("verbose-scan").checked}};}
async function updateCommandPreview(){byId("scan-explanation").textContent=explanations[scanType.value];if(commandEdited)return;const version=++previewVersion;if(!scanTarget.value.trim()){scanCommand.value="";byId("save-command").disabled=true;return;}const response=await api.previewNmap(scanRequest());if(version!==previewVersion||commandEdited)return;scanCommand.value=response.ok?response.command:"";if(!response.ok)scanStatus.textContent=response.error;byId("save-command").disabled=!response.ok||!activeProjectId;}
function setScanRunning(value){scanRunning=value;scanCommand.disabled=value;byId("reset-command").disabled=value;scanButton.disabled=value;cancelScan.disabled=!value;scanTarget.disabled=value;scanType.disabled=value;document.querySelectorAll(".scan-options input").forEach((input)=>input.disabled=value);}
[scanTarget,scanType,...document.querySelectorAll(".scan-options input")].forEach((field)=>field.addEventListener(field===scanTarget?"input":"change",()=>{
  // Changing builder settings intentionally replaces any manual command edits.
  commandEdited=false;
  updateCommandPreview();
}));
scanButton.addEventListener("click",async()=>{if(scanRunning)return;setScanRunning(true);scanCompleted=false;byId("save-scan").disabled=true;scanStatus.textContent="Starting scan…";byId("scan-results").replaceChildren();scanOutput.textContent="$ "+scanCommand.value+"\n\n";lastScanCommand=scanCommand.value;lastScanTarget=scanTarget.value;let response;try{response=await api.startNmap({command:lastScanCommand});}catch(error){response={ok:false,error:error.message};}if(!response.ok){setScanRunning(false);scanStatus.textContent=[response.error,CCReply.issue(response.error)].filter(Boolean).join(" ");scanOutput.textContent=response.error;return;}if(response.terminal){setScanRunning(false);if(!running)await startTerminal();if(!running){scanStatus.textContent="Start the terminal shell and try again.";return;}switchTool("terminal");api.writeShell(response.command);scanStatus.textContent="Command placed in Terminal. Press Enter at the shell prompt to run; output and password entry stay in Terminal.";scanOutput.textContent=scanStatus.textContent;return;}scanStatus.textContent=scanRunning?"Scan running…":scanStatus.textContent;});
scanCommand.addEventListener("input",()=>{commandEdited=true;++previewVersion;byId("save-command").disabled=!activeProjectId||!scanCommand.value.trim();});
byId("reset-command").addEventListener("click",()=>{commandEdited=false;updateCommandPreview();});
cancelScan.addEventListener("click",async()=>{cancelScan.disabled=true;scanStatus.textContent="Stopping scan…";const result=await api.cancelNmap();if(!result.ok){scanStatus.textContent=result.error;cancelScan.disabled=!scanRunning;}});
byId("save-command").addEventListener("click",async()=>{if(!activeProjectId)return;const response=await api.saveCommand({projectId:activeProjectId,command:scanCommand.value,description:explanations[scanType.value]});scanStatus.textContent=response.ok?"Command saved to project.":response.error;});
byId("save-scan").addEventListener("click",async()=>{if(!activeProjectId||!scanCompleted)return;const response=await api.saveScan({projectId:activeProjectId,target:lastScanTarget,command:lastScanCommand,output:scanOutput.textContent});scanStatus.textContent=response.ok?"Scan saved as "+response.name:response.error;if(response.ok){await loadProjects(activeProjectId); window.workbench?.refreshEvidence();}});
const nmapUnsub=[api.onNmapOutput(({stream,text})=>{scanOutput.textContent+=(stream==="stderr"?"[error] ":"")+text;scanOutput.scrollTop=scanOutput.scrollHeight;}),api.onNmapComplete((result)=>{setScanRunning(false);scanCompleted=result.ok && !result.cancelled; completedSummary=scanCompleted ? CCReply.scanSummary(result.hosts,result.parseError) : ""; renderScanResults(result.hosts || [], result.parseError);if(result.cancelled){scanStatus.textContent="Scan cancelled.";scanOutput.textContent+="\n[Scan cancelled]\n";}else if(result.ok)scanStatus.textContent="Scan completed successfully.";else scanStatus.textContent=result.error||"Scan exited with code "+result.code+".";if(!scanCompleted&&!result.cancelled){const help=CCReply.issue(scanOutput.textContent+" "+scanStatus.textContent);if(help)scanStatus.textContent+=" "+help;}byId("save-scan").disabled=!scanCompleted||!activeProjectId;})];

window.addEventListener("DOMContentLoaded",()=>loadProjects().then(updateCommandPreview),{once:true});

function renderScanResults(hosts, error) {
  const table = byId('scan-results'); table.replaceChildren();
  for (const host of hosts) {
    const rows = host.ports.length ? host.ports : [{ port: '—', protocol: '', state: host.state, service: 'No individual ports reported', version: '' }];
    for (const port of rows) {
      const tr = document.createElement('tr');
      for (const value of [host.addresses.join(', '), host.names.join(', '), port.port + (port.protocol ? '/' + port.protocol : ''), port.state, port.service, port.version]) {
        const td = document.createElement('td'); td.textContent = value; tr.append(td);
      }
      table.append(tr);
    }
  }
  byId('results-status').textContent = error ? 'Structured results unavailable: ' + error + '. Raw output is preserved below.' : hosts.length + ' host(s) reported.';
}
function renderHistory(details) {
  const list = byId('project-history'); list.replaceChildren();
  for (const item of details.commands) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Reuse: ' + item.command;
    button.addEventListener('click', () => { if (scanRunning) { reportError('Wait for the current scan to finish.'); return; } scanCommand.value = item.command; commandEdited = true; switchTool('nmap'); }); list.append(button);
  }
  for (const name of details.scans) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = 'View: ' + name;
    button.addEventListener('click', async () => { const result = await api.readScan({ projectId: details.project.id, name }); if (!result.ok) return reportError(result.error); byId('history-output').textContent = result.content; }); list.append(button);
  }
}
byId('refresh-history').addEventListener('click', () => { if (activeProjectId) selectProject(activeProjectId); });
byId('note-search').addEventListener('input', () => { loadNotesForProject(); highlightNoteSearch(); });
byId('export-note').addEventListener('click', async () => { const result = await api.exportNote({ projectId: noteProjectId, name: byId('note-name').value, content: byId('note-content').value }); if (!result.ok) reportError(result.error); });
byId('scan-to-note').addEventListener('click', async () => {
  if (!scanCompleted) return reportError('Complete a successful scan first.');
  if (!currentNote || noteProjectId !== activeProjectId) return reportError('Open a journal entry in the selected project first.');
  byId('note-content').value += '\n\n## Nmap scan\n\n```text\n' + scanOutput.textContent + '\n```\n';
  noteDirty = true; await saveCurrentNote(); switchTool('notes');
});
window.addEventListener('beforeunload', event => { if (noteDirty) { event.preventDefault(); event.returnValue = ''; } });
api.detectNmap().then(result => { byId('dependency-status').textContent = result.ok ? result.version : result.error; }).catch(error => reportError(error.message));

function highlightNoteSearch() {
  const preview = byId('note-search-matches'), query = byId('note-search').value;
  preview.replaceChildren(); preview.hidden = !query || !currentNote;
  if (preview.hidden) return;
  const content = byId('note-content').value, lower = content.toLowerCase(), needle = query.toLowerCase();
  let cursor = 0, index, count = 0;
  while ((index = lower.indexOf(needle, cursor)) !== -1) {
    preview.append(document.createTextNode(content.slice(cursor, index)));
    const mark = document.createElement('mark'); mark.textContent = content.slice(index, index + query.length);
    preview.append(mark); cursor = index + query.length; count++;
  }
  preview.append(document.createTextNode(content.slice(cursor)));
  preview.setAttribute('aria-label', count + ' search matches in note');
  if (!count) preview.prepend(document.createTextNode('No matches in note body (the filename may match).\n\n'));
  requestAnimationFrame(() => { const first = preview.querySelector('mark'); if(first) preview.scrollTop = first.offsetTop - preview.offsetTop; });
}
byId('note-content').addEventListener('input', highlightNoteSearch);

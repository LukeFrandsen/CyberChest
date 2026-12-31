const { contextBridge, ipcRenderer } = require("electron");

function subscribe(channel, callback) {
  const listener = (_event, value) => callback(value);

  ipcRenderer.on(channel, listener);

  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

contextBridge.exposeInMainWorld("cyberChest", {
  onTerminalSelectAll: callback => subscribe("terminal:select-all",callback),
  terminalMenu: selected => ipcRenderer.invoke("terminal:menu", selected),
  copyText: text => ipcRenderer.invoke("clipboard:copy-text", text),
  agentConfigure: input => ipcRenderer.invoke("ai:agent-configure", input),
  agentFolder: input => ipcRenderer.invoke("ai:agent-folder", input),
  agentPrepare: input => ipcRenderer.invoke("ai:agent-prepare", input),
  agentApprove: token => ipcRenderer.invoke("ai:agent-approve", token),
  agentDecline: token => ipcRenderer.invoke("ai:agent-decline", token),
  agentLog: projectId => ipcRenderer.invoke("ai:agent-log", projectId),
  aiStatus: () => ipcRenderer.invoke("ai:status"),
  onAIProgress: callback => subscribe("ai:progress", callback),
  aiChat: input => ipcRenderer.invoke("ai:chat", input),
  aiCancel: () => ipcRenderer.invoke("ai:cancel"),
  aiHistoryRead: id => ipcRenderer.invoke("ai:history-read", id),
  aiHistorySave: input => ipcRenderer.invoke("ai:history-save", input),
  saveNoteImage: input => ipcRenderer.invoke("notes:image-save", input),
  readNoteImage: input => ipcRenderer.invoke("notes:image-read", input),
  detectTshark: () => ipcRenderer.invoke('wireshark:detect'),
  startCapture: (request) => ipcRenderer.invoke('wireshark:start', request),
  stopCapture: () => ipcRenderer.invoke('wireshark:stop'),
  loadCapture: () => ipcRenderer.invoke('wireshark:load'),
  saveCapture: () => ipcRenderer.invoke('wireshark:save'),
  onPackets: (callback) => subscribe('wireshark:packets', callback),
  onCaptureComplete: (callback) => subscribe('wireshark:complete', callback),
  startShell: (restart = false) => {
    return ipcRenderer.invoke("shell:start", restart);
  },

  writeShell: (data) => {
    ipcRenderer.send("shell:input", data);
  },

  resizeShell: (size) => {
    ipcRenderer.send("shell:resize", size);
  },

  onData: (callback) => {
    return subscribe("shell:data", callback);
  },

  onExit: (callback) => {
    return subscribe("shell:exit", callback);
  },

  onDirectory: (callback) => {
    return subscribe("shell:cwd", callback);
  },

  onDirectoryError: (callback) => {
    return subscribe("shell:cwd-error", callback);
  },

  listDirectory: (directory) => {
    return ipcRenderer.invoke("files:list", directory);
  },

  previewNmap: (request) => {
    return ipcRenderer.invoke("nmap:preview", request);
  },

  startNmap: (request) => {
    return ipcRenderer.invoke("nmap:start", request);
  },

  cancelNmap: () => {
    return ipcRenderer.invoke("nmap:cancel");
  },

  onNmapOutput: (callback) => {
    return subscribe("nmap:output", callback);
  },

  onNmapComplete: (callback) => {
    return subscribe("nmap:complete", callback);
  },

  detectNmap: () => ipcRenderer.invoke("dependencies:detect"),
  readScan: (input) => ipcRenderer.invoke("projects:read-scan", input),
  exportNote: (input) => ipcRenderer.invoke("notes:export", input),
  listProjects: () => ipcRenderer.invoke("projects:list"),
  createProject: (input) => ipcRenderer.invoke("projects:create", input),
  exportProject: (projectId) => ipcRenderer.invoke("projects:export", projectId),
  deleteProject: (input) => ipcRenderer.invoke("projects:delete", input),
  updateProject: (input) => ipcRenderer.invoke("projects:update", input),
  projectDetails: (projectId) => ipcRenderer.invoke("projects:details", projectId),
  openProjectFolder: (projectId) => ipcRenderer.invoke("projects:open-folder", projectId),
  readNote: (input) => ipcRenderer.invoke("notes:read", input),
  saveNote: (input) => ipcRenderer.invoke("notes:save", input),
  saveCommand: (input) => ipcRenderer.invoke("projects:save-command", input),
  saveScan: (input) => ipcRenderer.invoke("projects:save-scan", input)
});

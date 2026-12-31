// Shared at build/runtime by the isolated renderer and the Electron main process.
// New tools are bundled modules. No runtime loading of external plugins.
(function () {
  const definitions = [
    {"id": "terminal", "label": "Terminal", "group": "Tools", "guide": "terminal-guide", "icon": "M4 5l7 7-7 7M12 19h8", "capability": "Terminal tab: persistent shell; user types and executes commands; read-only file tree follows shell folder."},
    {"id": "nmap", "label": "Nmap", "group": "Tools", "guide": "network-tree", "icon": "M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 12l5-5", "capability": "Nmap tab: editable single Nmap command/presets, target, run/cancel, scan table and raw output; save results and commands; sudo commands require explicit Terminal execution."},
    {"id": "wireshark", "label": "Wireshark", "group": "Tools", "guide": "wireshark-context", "icon": "M2 12h4l3-8 5 16 3-8h5", "capability": "Wireshark tab: TShark interface selection, capture filter, start/stop, load/save PCAPNG, packet table and search. Live capture limits: one hour or 100 MB. No full Wireshark GUI or HTTP proxy."},
    {"id": "projects", "label": "Projects", "group": "Workspace", "guide": "project-context", "icon": "M3 6h7l2 2h9v12H3zM3 6V4h7l2 2h7v2", "capability": "Projects tab: scope, target, notes, scans and saved commands; report export and Trash-based deletion."},
    {"id": "notes", "label": "Journal", "group": "Workspace", "guide": "notes-context", "icon": "M6 3h14v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M8 3v18m3-13h6m-6 4h4", "capability": "Journal tab: select a note or New note, edit Markdown directly, click Save note. Search, Review selection to draft an AI question, screenshot paste/drop/upload and attachment previews; export notes with their referenced images; reports do not bundle images."},
    {"id": "ai", "label": "AI Assistant", "group": "Workspace", "guide": "ai-context", "icon": "M10 3c0 6-3 9-8 9 5 0 8 3 8 9 0-6 3-9 8-9-5 0-8-3-8-9M19 2v6m-3-3h6", "capability": "AI Assistant: local text/image chat, explicit selected terminal/scan/packet sharing, reply-to-journal, project-scoped saved chat. Cannot execute commands in Assistant mode or access arbitrary files or see your screen automatically. Optional approved agent tools can run fixed diagnostics, read a chosen folder/project notes/scans, research CVEs, prepare Nmap and navigate tabs."},
    // generated tools
  ];
  function catalog(entries) {
    const seen = new Set();
    const tools = entries.map(entry => {
      if (!entry || !/^[a-z][a-z0-9-]{0,39}$/.test(entry.id) || seen.has(entry.id) ||
          !['Tools','Workspace'].includes(entry.group) ||
          !['label','icon','capability'].every(key => typeof entry[key] === 'string' && entry[key].trim()) ||
          (entry.module !== undefined && entry.module !== true) ||
          (!entry.module && !entry.guide)) throw Error('Invalid or duplicate tool definition: '+entry?.id);
      seen.add(entry.id);
      return Object.freeze({...entry});
    });
    return Object.freeze({ tools:Object.freeze(tools), ids:Object.freeze(tools.map(t=>t.id)),
      capabilities:Object.freeze(Object.fromEntries(tools.map(t=>[t.id,t.capability]))), catalog });
  }
  const registry=catalog(definitions);
  if (typeof module !== 'undefined' && module.exports) module.exports=registry;
  else window.CCTools=registry;
})();

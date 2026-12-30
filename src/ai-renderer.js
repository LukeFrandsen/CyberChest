(() => {
  const el = byId;
  const imageLimit = 6 * 1024 * 1024;
  const defaultModel = 'huihui_ai/qwen3.5-abliterated:4B';
  let chatProject = null, history = [], attachment = '', busy = false, historyReady = false, statusReady = false, generation = 0, noteGeneration = 0, sourceTab = 'ai', historyLoading = null;
  const noteCache = new Map();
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
    el('ai-send').disabled = busy || !historyReady || !statusReady || !el('ai-model').value || (!el('ai-prompt').value.trim() && !attachment);
    el('ai-stop').disabled = !busy;
    el('ai-clear').disabled = busy || !historyReady;
    el('ai-model').disabled = busy;
    el('ai-add-image').disabled = busy;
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
  function renderText(target, text) {
    // Render only plain text and fenced code; never interpret model-provided HTML.
    const chunks = text.split(/(```[^\n]*\n[\s\S]*?```)/g);
    for (const chunk of chunks) {
      if (!chunk) continue;
      if (chunk.startsWith('```') && chunk.endsWith('```')) {
        const code = chunk.replace(/^```[^\n]*\n/, '').replace(/```$/, '');
        const block = element('pre','ai-code',code);
        target.append(block, button('Copy code', async () => { await api.copyText(code); mark('Code copied. Review before running.'); }));
      } else target.append(element('div', 'ai-text', chunk));
    }
  }
  function renderHistory() {
    const container = el('ai-messages'); container.replaceChildren();
    if (!history.length) container.append(element('div', 'ai-empty', 'Ask about a CyberChest tool, paste a screenshot, or share selected output from your workspace.'));
    history.forEach((message, index) => {
      const section = element('article', 'ai-message ' + message.role);
      section.append(element('strong', 'ai-message-role', message.role === 'user' ? 'You' : 'CyberChest AI'));
      for (const img of message.images || []) section.append(imageTile(img, 'Chat screenshot'));
      renderText(section, message.content);
      if (message.role === 'assistant') {
        const actions = element('div', 'ai-message-actions');
        actions.append(button('Copy', async () => { await api.copyText(message.content); mark('Response copied.'); }),
          button('Save to journal', () => sendReplyToNote(index)));
        section.append(actions);
      }
      container.append(section);
    });
    if (busy) container.append(element('div', 'ai-empty', 'Ollama is generating a response…'));
    container.scrollTop = container.scrollHeight;
    updateControls();
  }
  function trimHistory() {
    while (history.length > 30 || JSON.stringify(history).length > 24 * 1024 * 1024) history.shift();
  }
  async function persist(id, snapshot) {
    try { const res = await api.aiHistorySave({ projectId: id, messages: snapshot }); if (!res.ok && chatProject === id) mark(res.error); }
    catch (error) { if (chatProject === id) mark(error.message); }
  }
  function changeProject() {
    const id = activeProjectId || '';
    if (chatProject === id) return historyLoading || Promise.resolve();
    const version = ++generation, oldBusy = busy;
    chatProject = id; historyReady = false; busy = false; history = []; attachment = ''; sourceTab = 'ai'; el('ai-prompt').value = '';
    renderAttachment(); renderHistory();
    historyLoading = (async () => {
      if (oldBusy) await api.aiCancel().catch(() => {});
      try {
        const result = await api.aiHistoryRead(id);
        if (version !== generation) return;
        if (result.ok) { history = result.messages; historyReady = true; } else mark(result.error);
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
      const preferred = models.find(m => m.name === old) || models.find(m => m.name.toLowerCase() === defaultModel.toLowerCase()) || models.find(m => m.name.startsWith('cyber-assistant-4b')) || models[0];
      el('ai-model').value = preferred.name; statusReady = true; mark('Connected locally. One screenshot per message.');
    } catch (error) { mark(error.message); }
    finally { updateControls(); }
  }
  el('ai-refresh').addEventListener('click', refreshStatus);
  el('ai-clear').addEventListener('click', async () => {
    if (!confirm('Clear the saved conversation for this project?')) return;
    history = []; attachment = ''; el('ai-prompt').value = ''; renderAttachment(); renderHistory(); await persist(chatProject, []);
  });
  el('ai-prompt').addEventListener('input', updateControls);
  el('ai-model').addEventListener('change', updateControls);
  el('ai-add-image').addEventListener('click', () => el('ai-image-input').click());
  el('ai-image-input').addEventListener('change', event => { const file = event.target.files[0]; event.target.value = ''; if (file) attach(file); });
  el('ai-prompt').addEventListener('paste', event => { const files = pasteFiles(event); if (files.length) { event.preventDefault(); attach(files[0]); } });
  el('ai-form').addEventListener('dragover', event => event.preventDefault());
  el('ai-form').addEventListener('drop', event => { const files = imageFiles(event.dataTransfer); if (files.length) { event.preventDefault(); attach(files[0]); } });
  el('ai-prompt').addEventListener('keydown', event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); if (!el('ai-send').disabled) el('ai-form').requestSubmit(); } });
  el('ai-stop').addEventListener('click', () => api.aiCancel());
  el('ai-form').addEventListener('submit', async event => {
    event.preventDefault(); if (el('ai-send').disabled) return;
    const id = chatProject || '', version = generation;
    const content = el('ai-prompt').value.trim();
    if (content.length > 6500) { mark('Please select a shorter excerpt (up to 6,500 characters).'); return; }
    const message = { role: 'user', content: content || 'Explain this screenshot.', images: attachment ? [attachment] : [] };
    const model = el('ai-model').value, tab = sourceTab;
    history.push(message); trimHistory(); attachment = ''; el('ai-prompt').value = ''; busy = true;
    renderAttachment(); renderHistory(); mark('Generating locally…');
    await persist(id, history.slice());
    if (version !== generation) return;
    try {
      const result = await api.aiChat({ projectId: id, model, messages: history.slice(), activeTab: tab });
      if (version !== generation) return;
      if (!result.ok) { mark(result.error); return; }
      history.push({ role: 'assistant', content: result.content, images: [] }); trimHistory(); await persist(id, history.slice()); mark('Response ready. Verify technical findings.');
    } catch (error) { if (version === generation) mark(error.message); }
    finally { if (version === generation) { busy = false; renderHistory(); } }
  });
  async function share(text, tab, data = '') {
    if (busy) { reportError('Stop the current AI response before sharing more output.'); return; }
    switchTool('ai'); await changeProject(); sourceTab = tab;
    if (text) el('ai-prompt').value = text.slice(0, 6500);
    if (data) attachment = data;
    renderAttachment(); el('ai-prompt').focus();
  }
  el('scan-to-ai').addEventListener('click', () => {
    const result = el('scan-output').textContent;
    if (!scanCompleted) return reportError('Complete a successful scan before sharing it with AI.');
    share('Explain the following selected Nmap output and recommend safe next steps.\n\n' + result.slice(0, 6000), 'nmap');
  });
  el('terminal-to-ai')?.addEventListener('click', () => {
    const text = term?.getSelection();
    if (!text) return reportError('Select terminal output before using Analyze selection.');
    share('Explain this selected terminal output.\n\n' + text.slice(0, 6000), 'terminal');
  });
  el('packets-to-ai')?.addEventListener('click', () => {
    const rows = [...el('ws-packets').querySelectorAll('tr')].slice(-30).map(row => [...row.cells].map(cell => cell.textContent).join('\t')).join('\n');
    if (!rows) return reportError('Load or capture packets first.');
    share('Explain these visible packet rows (No., Time, Source, Destination, Protocol, Length, Info).\n\n' + rows.slice(0, 6000), 'wireshark');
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
    let body = '\n\n## AI analysis (verify independently)\n\n';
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
  window.ccAI = { setSourceTab: tab => { if (tab) sourceTab = tab; }, activate: async () => { await changeProject(); if (!statusReady) await refreshStatus(); }, projectChanged: () => { if (active()) changeProject(); }, refreshNoteImages };
})();

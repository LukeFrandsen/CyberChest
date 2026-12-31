// Pure helpers shared by the isolated renderer and the local chat service.
// The reference shelf is bundled, versioned and never fetches a page at runtime.
(function(root){
  const cards = [
    ['wireless','Wireless client evidence','wifi wireless channels channel connected devices clients router reachability nmap scan',
     'Radio channels describe frequencies. Nmap does not take a radio channel as a target. Reachability, hardware ports and DHCP leases cannot establish Wi-Fi membership. Only a current association record from an authorized administrator can substantiate that claim. If unavailable, report the limitation.',
     'https://nmap.org/book/man-target-specification.html'],
    ['mac','Apple · Wi-Fi settings','mac macos wifi adapter interface hardware port ifconfig networksetup en0',
     'System Settings → Wi-Fi shows this Mac’s connection. A saved network may be offline. The Device line in a Wi-Fi hardware port block names an adapter. CHANNEL_IO is an interface flag, not a frequency or channel number.',
     'https://support.apple.com/guide/mac-help/mh11935/mac'],
    ['leases','RFC 2131 · DHCP','dhcp leases lease address renewal expiration',
     'A lease gives an address for a limited duration. A lease may remain valid after a device disconnects.',
     'https://www.rfc-editor.org/rfc/rfc2131'],
    ['tcp','RFC 9293 · TCP','tcp retransmission retransmissions timeout acknowledgment transport',
     'TCP provides a reliable ordered byte stream. A retransmission alone cannot identify the cause of a delay or prove a compromise.',
     'https://www.rfc-editor.org/rfc/rfc9293'],
    ['capture','Wireshark · Display filters','wireshark packet packets capture filter filtered display pcap',
     'A display filter changes what is shown but leaves the capture intact. Counts from visible rows describe that selection only. Use only data you are authorized to review.',
     'https://www.wireshark.org/docs/wsug_html_chunked/ChWorkDisplayFilterSection.html'],
    ['privacy','OWASP · Logging','secret tokens redact redaction password logs incident logging privacy sensitive credentials',
     'Keep secrets, session tokens, passwords and unnecessary personal identifiers out of logs. Record a timestamp, source, outcome and relevant context. Redact a working copy before sharing.',
     'https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html'],
    ['shell','CyberChest · Local tool checks','command missing found denied permission permissions path installed administrator error',
     'Command not found indicates a lookup failure. Check spelling and tool detection in AI Assistant → Refresh → Tools & setup. A permissions error needs the affected resource and exact error. Do not infer a need for elevation.'],
    ['journal','CyberChest · Journal','journal screenshot screenshots notes note markdown attachments save export',
     'Select a note in Journal, edit directly and click Save note. Review selection prepares a draft. Export Markdown includes referenced images. Project reports do not bundle screenshots.'],
    ['project','CyberChest · Project memory','project projects memory goal attempts history findings limitations',
     'Goal opens the investigation editor. Settings controls use of project memory. New chat clears the conversation and investigation. The Files sidebar does not give the model file access.'],
    ['runtime','Ollama · Local model metrics','ollama inference speed context memory tokens latency model performance',
     'Prompt tokens measure input usage. Generation speed uses generated tokens divided by evaluation time. Model memory is the loaded size reported by Ollama, separate from the app footprint.',
     'https://docs.ollama.com/api/chat'],
    ['evidence','CyberChest · Evidence review','evidence uncertainty facts verify observation proof finding findings',
     'Separate direct observations from inferences. Identify missing evidence. Keep reported actions distinct from successful outcomes. A screenshot or pasted command cannot establish an exit status unless it shows one.']
  ].map(([id,title,terms,body,url])=>({id,title,terms,body,url}));
  const words=s=>new Set((s||'').toLowerCase().replace(/wi[\s\u2010-\u2015-]?fi/g,'wifi').match(/[a-z0-9]{3,}/g)||[]);
  function retrieve(question, prior='', goal='') {
    const q=words(question), last=words(prior), pinned=words(goal);
    const score=card=>card.terms.split(' ').reduce((n,k)=>n+(q.has(k)?5:last.has(k)?2:pinned.has(k)?1:0),0);
    const ranked=cards.map(card=>({card,n:score(card)})).sort((a,b)=>b.n-a.n);
    const cutoff=ranked[0].n>=5?5:2;
    return ranked.filter(x=>x.n>=cutoff).slice(0,3).map(x=>x.card);
  }
  function preferences(v={}) {
    const text=(key,max)=>typeof v?.[key]==='string'?v[key].trim().slice(0,max):'';
    const choice=(key,...opts)=>opts.includes(v?.[key])?v[key]:opts[0];
    return {
      goal:text('goal',260),environment:text('environment',300),notes:text('notes',600),
      constraints:text('constraints',420),attempts:text('attempts',520),next:text('next',250),
      status:choice('status','In progress','Waiting for evidence','Resolved'),
      style:choice('style','guided','quick','technical'),contextSize:v?.contextSize===4096?4096:8192,
      level:choice('level','intermediate','beginner','advanced'),length:choice('length','balanced','short','detailed'),
      define:v?.define!==false,remember:v?.remember!==false,retrieve:v?.retrieve!==false,
      sources:v?.sources!==false,metrics:v?.metrics===true,model:text('model',150)
    };
  }
  function clear(v) {
    return preferences({...v,goal:'',environment:'',notes:'',constraints:'',attempts:'',next:'',status:''});
  }
  // Only remember direct first-person feedback, never pasted tool output or model guesses.
  function learn(v,text,previous=''){
    const m=preferences(v);
    if(!m.remember || text.length>450 || /[\n`]|password|secret|token|key\s*[:=]|https?:|@/i.test(text))return m;
    for(const sentence of text.split(/[.!?]+/).map(x=>x.trim()).filter(Boolean)){
      if(!/^(?:i\b|i['’]ve\b|we\b|that\b|it\b|actually\b)/i.test(sentence))continue;
      const constraint=/\b(can['’]?t|cannot|don['’]?t have|do not have|no access|unable|not allowed|without access|not available|unavailable|lack)\b/i.test(sentence);
      const attempt=/\b(tried|already|failed|didn['’]?t work|did not work|still fails|worked|resolved|fixed|instead|correction|actually)\b/i.test(sentence);
      if(!constraint&&!attempt)continue;
      const key=constraint?'constraints':'attempts';
      const ambiguous=/\b(?:do that|access it|that option|try that|tried that|already did that)\b/i.test(sentence);
      const unavailable=ambiguous&&/\b(?:open|use|check|access|go to|visit|log in)\b.{0,70}\b(?:router|mesh app|client list|dashboard)\b/i.test(previous);
      const entry=(unavailable?'Router step — ':'')+sentence.slice(0,180);
      const rows=m[key].split('\n').filter(Boolean);
      if(!rows.some(row=>row.toLowerCase()===entry.toLowerCase())){
        const updated=[...rows,entry].join('\n');
        if(updated.length<=(constraint?420:520))m[key]=updated;
      }
    }
    return m;
  }
  function observations(text) {
    const facts=[];
    const hardware=text.match(/^\s*Hardware Port:\s*(?:Wi[-‑ ]?Fi|AirPort)[ \t]*\r?\n[ \t]*Device:[ \t]*([a-z]+\d+)[ \t]*\r?$/im);
    if(hardware)facts.push('Wi-Fi hardware entry names '+hardware[1]+'. This alone does not establish a connection.');
    else if(/^\s*Hardware Port:/mi.test(text))facts.push('No complete Wi-Fi hardware entry in the excerpt.');
    if(/\bCHANNEL_IO\b/.test(text))facts.push('CHANNEL_IO is a flag. It gives no radio channel.');
    if(/\bcommand not found\b/i.test(text))facts.push('Command lookup failure. Administrator access is not established as a requirement.');
    if(/\bpermission denied\b/i.test(text))facts.push('Access error. The cause is unconfirmed.');
    if(/\b(?:hosts? up|reachable hosts?|marked up|reported up)\b/i.test(text))facts.push('Reported reachability cannot establish wireless membership.');
    return facts;
  }
  function metadata(raw){
    if(!raw || !['model','system'].includes(raw.origin))return undefined;
    const result={origin:raw.origin,model:typeof raw.model==='string'?raw.model.slice(0,150):'',
      refs:cards.filter(c=>Array.isArray(raw.refs)&&raw.refs.includes(c.id)).map(c=>c.id),
      revised:raw.revised===true,uncertain:raw.uncertain===true};
    for(const k of ['first','elapsed','input','output','rate','size','context','attemptCount']){
      if(Number.isFinite(raw[k])&&raw[k]>=0&&raw[k]<1e13)result[k]=raw[k];
    }
    return result;
  }
  const api={cards,retrieve,preferences,clear,learn,observations,metadata};
  if(typeof module!=='undefined')module.exports=api;
  else root.CCInvestigation=api;
})(globalThis);

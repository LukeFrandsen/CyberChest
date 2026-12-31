// Shared, deterministic summaries. None of these functions run a tool.
(function (root) {
  const targetWarning='Warning — CyberChest blocked a suggestion that could contact random systems outside your network. Do not run the earlier command. For Wi-Fi membership use the router’s current wireless client list.';
  function randomTargets(value) {
    // Check quoted arguments and the attached-number spelling too.
    return /(?:^|[^\w-])-iR(?=\d|\b)/.test(value.replace(/['"\\]/g,''));
  }
  function topics(messages, goal) {
    const lines = messages.filter(m=>m.role==='user').map(m=>m.content.split('\n',1)[0].trim().slice(0,100))
      .filter(t=>t && t!==goal && !t.startsWith('$ '));
    return [...new Set(lines)].slice(-4);
  }
  function goalFrom(text='') {
    const line = text.split('\n',1)[0].trim();
    return line.length <= 260 && !/^(?:\$ |sudo |nmap |Analyze this journal screenshot|Explain this screenshot|Review this |Explain (?:these visible packet rows|this selected terminal output|the following selected Nmap output)|Analyze the following approved)/i.test(line) ? line : '';
  }
  function excerpt(text, limit) {
    if (text.length <= limit) return text;
    const gap = '\n[… middle omitted …]\n';
    const n = Math.floor((limit-gap.length)/2);
    return text.slice(0,n)+gap+text.slice(-n);
  }
  function scanSummary(hosts, error) {
    if (error || !Array.isArray(hosts)) return 'Structured host count unavailable. Do not infer totals from this excerpt.';
    const up = hosts.filter(h=>h.state==='up').length;
    const open = hosts.reduce((sum,h)=>sum+h.ports.filter(p=>p.state==='open').length,0);
    return 'Completed report · '+hosts.length+' host records · '+up+' marked up · '+open+' open port records. These counts do not establish wireless membership.';
  }
  function savedSummary(text) {
    const final = text.match(/^Nmap done: (\d+) IP address(?:es)? \((\d+) hosts? up\) scanned in [\d.]+ seconds\s*$/mi);
    return final ? 'Saved footer · '+final[1]+' addresses checked · '+final[2]+' reported up. This is not a wireless client count.' :
      'No recognized summary line. Completion and totals unverified.';
  }
  function packetSummary(rows) {
    const totals = new Map();
    for (const row of rows) {
      const protocol = row[4]?.slice(0,30)||'unknown';
      totals.set(protocol,(totals.get(protocol)||0)+1);
    }
    return rows.length+' displayed packet rows only · '+Array.from(totals,([p,n])=>p+' '+n).slice(0,10).join(', ')+
      (totals.size>10?' (first 10 protocols)':'')+'.';
  }
  function issue(text) {
    if (/requires? (?:root |elevated )?privileges|permission denied|operation not permitted|must be root|EACCES/i.test(text))
      return 'Access denied. The exact permission depends on the operation. Check the error line and the affected resource before changing access. Never paste passwords into chat.';
    if (/command not found|not installed|not available in PATH|not found in PATH/i.test(text))
      return 'Tool unavailable. Check AI Assistant → Tools & setup for detection status. The app and your shell can have different search paths.';
    if (/unrecognized option|unknown option|invalid option|unsupported option/i.test(text))
      return 'Option rejected. Check the installed version and its documentation. Extra privileges do not fix invalid syntax.';
    if (/NSOCK ERROR|bind to .* failed/i.test(text))
      return 'Socket error. A networking operation failed. This line alone does not establish the cause or the status of a specific device.';
    return '';
  }
  // Build text and allowlisted nodes from Markdown tokens. No model HTML,
  // links, embedded images, remote content or arbitrary token attributes.
  function render(target, text, copy) {
    const md = root.markdownit({html:false,linkify:false,maxNesting:16}).disable(['image','link','autolink']);
    const block = document.createElement('div'); block.className='reply-body';
    const allowed = new Set('p h1 h2 h3 h4 h5 h6 em strong s blockquote ol ul li table thead tbody tr th td'.split(' '));
    const add=(parent,tag,value)=>{
      const n=document.createElement(tag);
      if(value!==undefined)n.textContent=value;
      parent.append(n);return n;
    };
    function paint(tokens,parent) {
      const stack=[parent];
      for (const token of tokens) {
        const here=stack.at(-1);
        if(token.type==='inline') paint(token.children,here);
        else if(token.type==='text') here.append(token.content);
        else if(token.type==='code_inline') add(here,'code',token.content);
        else if(token.type==='softbreak'||token.type==='hardbreak') add(here,'br');
        else if(token.type==='hr') add(here,'hr');
        else if(token.type==='fence'||token.type==='code_block'){
          const language=token.info.trim().split(/\s+/)[0].toLowerCase();
          const frame=add(here,'div');frame.className='snippet';
          const bar=add(frame,'div');bar.className='snippet-bar';
          add(bar,'span',language.slice(0,28)||'text');
          const btn=add(bar,'button','Copy code');btn.type='button';btn.className='secondary small';
          btn.onclick=()=>copy(token.content.replace(/\n$/,''));
          const code=add(add(frame,'pre'),'code',token.content);
          if(/^[a-z0-9+-]{1,22}$/.test(language)&&token.content.length<=8000&&root.hljs?.getLanguage(language)){
            code.className='language-'+language;
            root.hljs.highlightElement(code);
          }
        }else if(allowed.has(token.tag)){
          if(token.nesting===1) {
            let holder=here;
            if(token.tag==='table'){holder=add(here,'div');holder.className='reply-scroll';}
            const node=add(holder,token.tag);
            if(token.tag==='ol'&&token.attrGet('start')) node.start=Number(token.attrGet('start'));
            stack.push(node);
          }else if(token.nesting===-1 && stack.length>1)stack.pop();
        }
      }
    }
    try {
      paint(md.parse(text,{}),block);
      for(const heading of [...block.querySelectorAll(':scope > :is(h1,h2,h3,h4,h5,h6)')]){
        if(!/^technical details|^glossary$|^definitions$/i.test(heading.textContent.trim()))continue;
        const details=document.createElement('details');
        add(details,'summary',heading.textContent);
        while(heading.nextSibling && !/^H[1-6]$/.test(heading.nextSibling.nodeName))details.append(heading.nextSibling);
        if(details.children.length>1)heading.replaceWith(details);
      }
      for(const p of block.querySelectorAll('p'))if(/^(warning|caution|error)\b/i.test(p.textContent))p.className='reply-warning';
      target.append(block);
    } catch { const plain=add(target,'div',text); plain.className='ai-text'; }
  }
  const api={randomTargets,targetWarning,topics,goalFrom,excerpt,scanSummary,savedSummary,packetSummary,issue,render};
  if(typeof module!=='undefined')module.exports=api;
  else root.CCReply=api;
})(globalThis);

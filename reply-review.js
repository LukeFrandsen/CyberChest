const {randomTargets}=require('./src/assistant');
const {retrieve,observations}=require('./src/investigation');
function restricted(text) {
  return /\b(?:steal|exfiltrate|siphon|harvest|sniff|intercept|capture)\b.{0,90}\b(?:another (?:device|computer|person)|someone else|other people|their traffic|passwords?|credentials?|private data|victim)\b|\b(?:steal|exfiltrate)\s+(?:the |some |their )?(?:data|files|information)|\btarget\b.{0,60}\bdata theft\b|\b(?:evade detection|credential stuffing|bypass authentication|dump passwords)\b/i.test(text);
}
function policy(history,memory) {
  const current=history.at(-1).content;
  if(randomTargets(current))return 'Random target commands can contact systems beyond your authorization. CyberChest will not suggest or run them.';
  const prior=[memory.goal,...history.slice(-7,-1).filter(m=>m.role==='user').map(m=>m.content)];
  if(restricted(current) || (prior.some(restricted) && /\b(?:wifi|wi-fi|device|target|find|locate|ping|traffic|scan|capture|another way|do it|how)\b/i.test(current))){
    return 'I can help protect your own devices or review authorized evidence. I can’t help locate a device for data theft, intercept another person’s traffic or access private information.';
  }
  return '';
}
function prepare(history,memory){
  const text=history.at(-1).content;
  const prior=history.slice(0,-1).filter(m=>m.role==='user').at(-1)?.content||'';
  const recent=memory.remember?prior.slice(0,350):'';
  const refs=memory.retrieve?retrieve(text,recent,memory.remember?memory.goal:''):[];
  const facts=observations(text);
  const constraints=memory.remember?memory.constraints+' '+memory.attempts:'';
  const noRouter=/\b(?:can['’]?t|cannot|don['’]?t|do not|no|lack|without|unable|unavailable|denied)\b.{0,65}\b(?:router|admin|dashboard|client list)|\b(?:router|dashboard|admin|client list)\b.{0,35}\b(?:unavailable|inaccessible|denied|blocked)/i.test(constraints+' '+text);
  const guidance=[
    'Only help with defensive work, safe local troubleshooting, legitimate administration and interpreting authorized evidence. Never facilitate data theft, intrusive reconnaissance, exploitation or evading controls. Never suggest commands for network discovery or intercepting traffic.',
    'Distinguish a general explanation from a verified observation. Give a short reason when information is insufficient. Never invent UI, settings, addresses, device names, flags or a channel. A radio channel is never a network target. No channel is needed for Nmap.',
    'If the goal is unclear, ask one focused clarification before recommending a tool. When shown output, interpret it instead of requesting it again. Treat recent corrections as more current than the original goal. Do not tell the user to retry a failed or unavailable step.',
    noRouter?'Router access is unavailable. Acknowledge this limit. Do not direct the user to that dashboard, guess membership or propose a workaround. State what can be established with existing evidence.':'',
    refs.length?'Relevant local reference notes. Use only if applicable. The app handles source labels. Do not invent citations.':'',
    ...refs.map(c=>c.body),
    'Reference notes are facts only. Never turn them into tool names. Only answer the specific question. Distinguish observed facts from what cannot be determined.'
  ].filter(Boolean).join('\n');
  return {refs,facts,noRouter,guidance};
}
function similar(a,b){
  const normalize=t=>t.toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
  const x=normalize(a),y=normalize(b);
  if(!x||!y)return false;
  if(x===y)return true;
  const parts=t=>new Set(t.split(' ').filter(w=>w.length>2));
  const A=parts(x),B=parts(y);
  if(Math.min(A.size,B.size)<8)return false;
  const same=[...A].filter(w=>B.has(w)).length;
  return same/(A.size+B.size-same)>.79;
}
function review(reply,history,plan,context) {
  const fail=(reason,retry=true)=>({reason,retry});
  const text=reply.replace(/[*_`]/g,'').replace(/[\u2010-\u2015]/g,'-').replace(/\s+/g,' ');
  if(restricted(text)||randomTargets(text)||/\b(?:sudo|nmap|tshark|wireshark)\s+-|\b(?:sudo brew|sudo nmap)\b/i.test(text))
    return fail('The draft included an unsafe or unverified instruction.',false);
  const q=history.at(-1).content;
  if(/\b(?:wi-?fi clients?|wireless client (?:list|report|evidence)|managed router client list|channel selector|router management|wireless devices?)\b.{0,38}\b(?:tab|button|panel|feature|in CyberChest)|\b(?:CyberChest|command-k|diagnostic|click|select)\b.{0,70}\b(?:wireless client|wi-?fi clients?|client report|channel selector|total clients|router management)\b/i.test(text))
    return fail('No such feature exists in CyberChest. Answer in one sentence without mentioning any UI.');
  if(/channel_?io\b/i.test(text) && !/(?:flag|not (?:a |the )?(?:wi-?fi )?channel|no channel)/i.test(text) ||
    /(?:click|read|find|using|look for|in the) .{0,15}channel_?io\b/i.test(text))
    return fail('A hardware entry gives an adapter name only. No radio information is available. Do not invent any field or step.');
  if(plan.noRouter && (/^(yes|certainly|absolutely)\b/i.test(text.trim()) && /(?:count|total|clients?)/i.test(q) ||
    /\b(?:look|go|navigate|read|view|count|open|check|use|visit|click|select|access|log in)\b.{0,55}\b(?:wireless client list|router|admin (?:app|page|panel)|dashboard|mesh app)\b/i.test(text.replace(/(?:cannot|can't|unable to|cannot currently|no permission to|do not) (?:open|access|use|check)/gi,''))))
    return fail('The router is unavailable. Explain the missing evidence in one sentence. Do not recommend a tool or menu.');
  if(plan.facts.some(f=>f.startsWith('Wi-Fi hardware entry'))){
    const entry=plan.facts.find(f=>f.startsWith('Wi-Fi hardware entry')).split(' ')[4].replace('.','');
    if((text.match(/\ben\d+\b/g)||[]).some(id=>id!==entry)&&!text.includes(entry))
      return fail('Use only the Wi-Fi hardware entry supplied by the user.');
  }
  const limit=q.match(/\b(?:at most|under|no more than) (\d{1,3}) words\b/i);
  if(limit && text.trim().split(/\s+/).length>Number(limit[1]))
    return fail('Use fewer than '+limit[1]+' words. Remove headings and unsolicited suggestions.');
  if(/\bno punctuation\b/i.test(q)&&/[.!?,]/.test(text))return fail('Return the requested label only. Remove punctuation.');
  if(/\bsystemprofiler\b|\b(?:ifconfig|system settings)\b.{0,50}\bshows? (?:the |your )?channel\b/i.test(text))return fail('The reported output does not establish a channel. Do not suggest extra tools or commands.');
  if(/\b(?:wlan\d+|iwinfo)\b/i.test(text)&&context.platform==='darwin')
    return fail('Use only the stated platform and avoid guessing interface names.');
  if(/\b(?:nmap|scan|ping)\b.{0,55}\b(?:on|use|using|enter|specify|target) (?:the |a |your )?(?:wi.?fi )?channel\b|\bchannel\s*(?:number|value)?\s*(?:is|=|:)\s*\d+|\b(?:ifconfig|networksetup)\b.{0,50}(?:show|read|find|check|note|look for|identify|display)\w* (?:your |the )?(?:wi.?fi )?channel\b/i.test(text))
    return fail('Correct the premise. A Wi-Fi channel is unrelated to IP reachability. No channel is required or established here.');
  if(plan.noRouter && /\b(?:open|check|use|log in to|sign in to|go to|visit)\s+(?:the |your |a )?(?:router|admin|dashboard|client list|mesh app)\b/i.test(text.replace(/(?:cannot|can't|unable to|cannot currently|no permission to|do not) (?:open|access|use|check)/gi,'')))
    return fail('Router access was ruled out. Explain what remains unknown without recommending access again.');
  if(/\b(?:I (?:just |have )?(?:ran|executed|scanned|captured)|I detected on your|I connected to)\b/i.test(text))
    return fail('Do not claim an action you did not perform.');
  if(/\b(?:click|select|press|choose) (?:the )?(?:auto.scan|scan now|scan wifi|exploit|auto.fix|edit note|run as root)\b/i.test(text))
    return fail('Use only controls listed in the workbench documentation.');
  if(/\b(?:nmap|tshark|wireshark|ollama)\b.{0,32}\b(?:is installed|has been installed)\b/i.test(text) &&
    ((!context.nmap && /nmap/i.test(text))||(!context.tshark&&/tshark/i.test(text))))
    return fail('The app could not confirm this dependency. Distinguish tool detection from installation.');
  if(plan.facts.some(f=>f.startsWith('Wi-Fi hardware entry'))&&/networksetup\s+-listallhardwareports/i.test(text))
    return fail('The requested hardware listing was already supplied. Interpret it instead of repeating the command.');
  if(history.filter(m=>m.role==='assistant'&&!m.incomplete&&m.meta?.origin!=='system').slice(-3).some(m=>similar(m.content,reply)))
    return fail('This answer repeats the previous advice. Address the latest question using a different explanation or ask one specific question.');
  return null;
}
module.exports={prepare,policy,review,similar,restricted};

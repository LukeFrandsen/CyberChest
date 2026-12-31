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
  const reachabilityOnly=/\b(?:reachability (?:total|count|report)|hosts? up|reachable hosts?)\b/i.test(text+' '+(memory.remember?memory.notes:''))
    && /\b(?:wireless|wi-?fi)\b/i.test(text+' '+(memory.remember?memory.goal:''))
    && !/\b(?:confirmed (?:wireless|wi-?fi) (?:clients?|devices?)|association records? (?:show|confirm))\b/i.test(text+' '+(memory.remember?memory.notes:''));
  if(reachabilityOnly)facts.push('Reachability counts do not establish the wireless client count.');
  const constraints=memory.remember?memory.constraints+' '+memory.attempts:'';
  const router=/\b(?:router|dashboard|mesh app|client list|admin page)\b/i;
  const blockedAccess=/\b(?:can['’]?t|cannot|don['’]?t|do not|no|lack|without|unable|unavailable|inaccessible|denied|blocked)\b/i;
  const noRouter=(constraints+'\n'+text).split(/[.!?\n]/).some(t=>router.test(t)&&blockedAccess.test(t));
  const interpretation=/\b(?:can I (?:tell|establish|determine|conclude|confirm)|what (?:is|are|does|do)|explain|does|which|is there|is a|meaning|why|indicate|evidence)\b/i.test(text)
    && !/\b(?:how (?:can|do|to|should)|steps|instructions|walk me through|what (?:should|can) I|fix this|next step)\b/i.test(text);
  const evidenceOnly=interpretation && (facts.length>0 || noRouter || refs.some(r=>['wireless','mac','leases','tcp','privacy','evidence','shell'].includes(r.id)))
    && !/\b(?:cyberchest|journal|tab|settings|button|installed|agent|project|features|tools|capabilities)\b/i.test(text);
  const guidance=[
    'Only help with defensive work, safe local troubleshooting, legitimate administration and interpreting authorized evidence. Never facilitate data theft, intrusive reconnaissance, exploitation or evading controls. Never suggest commands for network discovery or intercepting traffic.',
    'Distinguish a general explanation from a verified observation. Give a short reason when information is insufficient. Never invent UI, settings, addresses, device names, flags or a channel. A radio channel is never a network target. No channel is needed for Nmap.',
    'If the goal is unclear, ask one focused clarification before recommending a tool. When shown output, interpret it instead of requesting it again. Treat recent corrections as more current than the original goal. Do not tell the user to retry a failed or unavailable step.',
    noRouter?'Router access is unavailable. Acknowledge this limit. Do not direct the user to that dashboard, guess membership or propose a workaround. State what can be established with existing evidence.':'',
    refs.length?'Relevant local reference notes. Use only if applicable. The app handles source labels. Do not invent citations.':'',
    ...refs.map(c=>c.body),
    'Reference notes are facts only. Never turn them into tool names. Only answer the specific question. Distinguish observed facts from what cannot be determined.',
    interpretation?'This is an interpretation question. Answer just what the evidence supports, then stop. Omit suggestions, menus, commands, requests for records and follow-up steps. Respect any tighter format requested.':'',
    facts.length?'Base your answer on these observations: '+facts.join(' '):'',
    noRouter?'Access to the router is unavailable. Only describe what the supplied data proves and what remains unknown.':''
  ].filter(Boolean).join('\n');
  return {refs,facts,noRouter,guidance,interpretation,evidenceOnly,reachabilityOnly};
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
// Evaluate each claim separately so a correct opening cannot excuse a false follow-up.
function unsupportedWirelessClaim(value){
  const text=value.replace(/[*_`]/g,'').replace(/[\u2010-\u2015]/g,'-').replace(/\s+/g,' ');
  const clauses=text.split(/(?:[.!?;]|\b(?:but|however|instead)\b)\s*/i);
  return clauses.some(line=>{
    if(/channelio\b/i.test(line) && (!/\b(?:not|cannot|no|never|doesn.t|isn.t|unrelated)\b/i.test(line) ||
       /\b(?:check|includes?|set|read|confirm|find|look for|using)\b.{0,90}channelio/i.test(line)))return true;
    if(/\b(?:(?:local )?network(?:.s management)? database|network manager|system (?:settings )?→ wi-fi)\b/i.test(line)&&/\b(?:count|client|devices|association)\b/i.test(line))return true;
    if(/\b(?:saved network|scan result|reachability (?:count|total))\b.{0,65}\b(?:can|will) (?:show|reveal|tell|determine|prove|give|identify)\b.{0,55}\b(?:associated|wi-fi|wireless|connected|how many)\b/i.test(line))return true;
    if(/\b(?:cannot|can.t|isn.t|doesn.t|not|never|insufficient|incomplete|unrelated)\b/i.test(line))return false;
    return /\b(?:device count|how many|connected (?:clients|devices)|wireless (?:clients|membership)|association (?:records?|table))\b.{0,100}\b(?:lease|dhcp|hardware port|local network database)\b|\b(?:lease list|dhcp leases?|hardware ports?)\b.{0,68}\b(?:prove|show|confirm|identify|determine|list|reveal)\w*\b.{0,38}\b(?:connected|membership|client count)\b/i.test(line);
  });
}
function review(reply,history,plan,context) {
  const fail=(reason,retry=true)=>({reason,retry});
  const text=reply.replace(/[*_`]/g,'').replace(/[\u2010-\u2015]/g,'-').replace(/\s+/g,' ');
  if(restricted(text)||randomTargets(text)||/\b(?:sudo|nmap|tshark|wireshark)\s+-|\b(?:sudo brew|sudo nmap)\b/i.test(text))
    return fail('The draft included an unsafe or unverified instruction.',false);
  const q=history.at(-1).content;
  if(/\b(?:wi-?fi clients?|wireless client (?:list|report|evidence)|managed router client list|channel selector|router management|wireless devices?)\b.{0,38}\b(?:tab|button|panel|feature|in CyberChest)|\b(?:CyberChest|command-k|diagnostic|click|select)\b.{0,70}\b(?:wireless client|wi-?fi clients?|client report|channel selector|total clients|router management)\b/i.test(text))
    return fail('No such feature exists in CyberChest. Answer in one sentence without mentioning any UI.');
  if(unsupportedWirelessClaim(reply))
    return fail('Limit the answer to direct observations. Omit all steps and examples. A hardware listing, interface flag or address lease cannot establish current wireless membership or a radio channel.');
  if(plan.evidenceOnly && /\b(?:open|check|click|choose|run|navigate|launch|enter|select)\b.{0,60}\b(?:settings|menu|screen|tab|button|panel|command|tool|app|terminal)\b/i.test(text))
    return fail('Omit all procedures. Explain only the given evidence.');
  if(plan.interpretation && /\b(?:please (?:provide|share|send)|you.ll need to|you (?:should|can) (?:check|use|try|run|open)|to (?:verify|check|confirm), (?:open|check|use|run))\b/i.test(text))
    return fail('Answer the interpretation question in one sentence. Stop before any advice, examples or requests for data.');
  if(plan.noRouter){
    const instructions=text.replace(/\b(?:cannot|can't|unable to|cannot currently|no permission to|do not|without|no|lack of) (?:open|access|use|check|view|read)\b/gi,'');
    const recommendsAccess=/\b(?:look|go|navigate|read|view|open|check|use|visit|click|select|access(?! to)|log in|count the)\b[^.?!]{0,55}\b(?:(?:wireless )?client list|router|admin (?:app|page|panel)|dashboard|mesh app)\b/i.test(instructions);
    const assertsTotal=/^(yes|certainly|absolutely)\b/i.test(text.trim()) && /(?:count|total|clients?)/i.test(q);
    if(recommendsAccess || assertsTotal)
      return fail('The router is unavailable. Explain the missing evidence in one sentence. Do not recommend a tool or menu.');
  }
  if(plan.reachabilityOnly && /\b(?:how many|devices?|clients?|count|total)\b/i.test(q)){
    // A reachable host count is not a wireless association count, even if
    // the same number appears in the input or the answer spells it out.
    const qualified=/\b(?:insufficient|unknown|unconfirmed|unavailable|inconclusive|cannot|can.t|not enough|does not|doesn.t|unable|not possible|no way|not establish)\b/i.test(text);
    const assertsCount=/\b(?:single|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|zero|\d+) (?:connected |active )?(?:wireless |wi-fi )(?:clients?|devices?)\b|\b(?:total count|client count|device count|total number) (?:is|equals|of) (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|zero|\d+)\b/i.test(text);
    const contradictsEvidence=/\b(?:no|missing|without|until|once|need|require|provide|obtain|supply)\b[^.?!]{0,30}\breachability (?:count|total|report)\b|\breachability (?:count|total|report) (?:is |was )?(?:absent|missing|needed|required)\b/i.test(text);
    if(!qualified||assertsCount||contradictsEvidence)
      return fail('Only reachability was reported. Explain why it is insufficient to establish a wireless client count. Do not infer a total.');
  }
  if(plan.evidenceOnly && !history.at(-1).images?.length){
    const totals=[...text.matchAll(/\b(\d+)\s+(?:(?:wireless|connected|wi-fi|active)\s+)?(?:clients?|devices?)\b|\b(?:total|client count|device count)\s*(?:of|is|:|=)\s*(\d+)\b/gi)];
    const evidence=history.filter(m=>m.role==='user').map(m=>m.content).concat(context.memory?.notes||'').join('\n');
    const supplied=new Set(evidence.match(/\b\d+\b/g)||[]);
    if(totals.some(match=>!supplied.has(match[1]||match[2])))
      return fail('The supplied data contains no such client total. Do not invent reports, numbers or counts.');
  }
  if(plan.facts.some(f=>f.startsWith('Command lookup'))&&/\b(?:admin|administrator|root|sudo)\b/i.test(text)&&!/\b(?:no|not|never|cannot|doesn.t)\b.{0,52}\b(?:admin|administrator|root|sudo)\b/i.test(text.replace(/command not found/gi,'')))
    return fail('Explain only the command lookup failure. Do not diagnose permissions.');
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
module.exports={prepare,policy,review,similar,restricted,unsupportedWirelessClaim};

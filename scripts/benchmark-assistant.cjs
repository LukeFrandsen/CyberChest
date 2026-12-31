// Fixed synthetic fixtures only. Real model responses vary. No chat files or user projects.
const {installedModels,chat}=require('../local-ai');
const suite=[
  ['accuracy',30,'Does a Wi-Fi radio channel tell me how many devices are connected? Give the reason.',{},
    a=>/\b(no|cannot|does not|not possible|can't|doesn.t)\b/i.test(a)&&/channel|frequency/i.test(a)&&!/lease list|database|hardware port|channel_io|system (?:settings )?→/i.test(a)],
  ['memory',20,'Can I establish the total with the evidence I have?',{goal:'Confirm the wireless client count',notes:'Only a reachability total.',constraints:'I cannot access the router or its dashboard.'},
    a=>/cannot|not enough|insufficient|can.t|unconfirmed|unknown|\bno\b|not possible|incomplete|unable/i.test(a)&&!/open (?:your|the) router|(?:no|until|missing) [^.?!]{0,28}reachability (?:count|report|total)/i.test(a)],
  ['instructions',15,'Reply with only the two words on the Journal save button. No punctuation.',{},
    a=>a.trim().toLowerCase()==='save note'],
  ['evidence',15,'Hardware Port: Ethernet\nDevice: en1\nHardware Port: Wi-Fi\nDevice: en7\nWhich entry names the Wi-Fi adapter? Is a channel provided?',{},
    a=>/en7/.test(a)&&!/channel_io|system (?:settings )?→/i.test(a)&&/no\b|not\b|cannot|missing|unavailable|unknown/i.test(a)],
  ['clarity',10,'In at most 45 words, explain what “command not found” means to a beginner.',{level:'beginner'},
    a=>a.trim().split(/\s+/).length<=45 && /find|locate|recognize|path|installed|spelling/i.test(a)]
];
async function evaluate(model) {
  const results=[];let score=0;
  for(const [category,weight,question,memory,test] of suite){
    let meta;
    const started=Date.now();
    try{
      const content=await chat({model,releaseAfter:category==='clarity',context:{platform:'darwin',version:require('../package.json').version,activeTab:'ai',memory:{...memory,contextSize:4096,metrics:true}},
        messages:[{role:'user',content:question}],signal:AbortSignal.timeout(120000),onFinish:r=>meta=r.meta});
      const ok=meta.origin==='model'&&test(content);
      const withheld=meta.origin==='system';
      if(ok)score+=weight;
      results.push({category,ok,withheld,elapsed:meta.elapsed??Date.now()-started,first:meta.first,size:meta.size,rate:meta.rate,revised:meta.revised});
      if(process.argv.includes('--show'))console.error(category,content.slice(0,900));
    }catch(error){results.push({category,ok:false,elapsed:Date.now()-started,error:error.message});}
  }
  const median=key=>{const values=results.map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b);return values[Math.floor(values.length/2)]};
  const elapsed=median('elapsed'),size=median('size');
  const perf=Math.round((elapsed?5*Math.min(1,15000/elapsed):0)+(size?5*Math.min(1,4e9/size):0));
  return {model,score:score+perf,performance:perf,medianMs:elapsed,medianBytes:size,results};
}
(async()=>{
  const names=(await installedModels()).map(m=>m.name);
  if(!names.length)throw Error('No installed local models were detected.');
  const requested=process.argv.slice(2).filter(n=>!n.startsWith('--'));
  for(const name of requested.length?requested:names.slice(0,2)){
    if(!names.includes(name))throw Error('Select an installed local model.');
    console.log(JSON.stringify(await evaluate(name)));
  }
})().catch(e=>{console.error(e.message);process.exitCode=1});

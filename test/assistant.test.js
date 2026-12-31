const {test}=require('node:test');
const assert=require('node:assert/strict');
const ai=require('../local-ai');
const evidence=require('../src/assistant');
const user=content=>({role:'user',content,images:[]});
test('old chats preserve messages and migrate a goal, new chats validate memory',()=>{
  const old=[user('Explain this report'),user('new details')];
  const upgraded=ai.conversation(old);
  assert.deepEqual(upgraded.messages,old);
  assert.equal(upgraded.memory.goal,'Explain this report');
  assert.equal(upgraded.memory.style,'guided');
  const input={messages:old,memory:{goal:'A'.repeat(500),style:'bad',notes:'ok',status:'unknown',contextSize:12}};
  const saved=ai.conversation(input);
  assert.equal(saved.memory.goal.length,260);
  assert.equal(saved.memory.contextSize,8192);
  assert.equal(saved.memory.style,'guided');
  assert.deepEqual(ai.conversation(saved),saved);
  assert.throws(()=>ai.conversation({messages:[{role:'system',content:'test'}]}));
});
test('long evidence preserves goal and tail, keeps metadata out of system and ignores partial answers',()=>{
  const chat=[...Array.from({length:25},(_,i)=>user('topic '+i)),{role:'assistant',content:'incomplete response',incomplete:true,images:[]},user('first'+'x'.repeat(39000)+'last')];
  for(const contextSize of [4096,8192]){
    const request=ai.requestMessages(chat,'system instructions',{goal:'goal still here',notes:'confirmed',next:'needed',contextSize});
    assert.equal(request[0].content,'system instructions');
    assert.match(request.at(-1).content,/goal still here.*confirmed.*needed.*topic 24.*\nCurrent message:\nfirst.*\n.*omitted.*\n.*last$/);
    assert.ok(!JSON.stringify(request).includes('incomplete response'));
    assert.ok(JSON.stringify(request).length<16000);
  }
});
test('quick, guided and technical use different instructions and bounded output',async()=>{
  const prompts=new Set();
  for(const style of ['guided','quick','technical']){
    await ai.chat({model:'local',context:{memory:{style}},messages:[user('Example')]},async(url,options)=>{
      if(url.endsWith('tags'))return {ok:true,json:async()=>({models:[{name:'local',size:1}]})};
      const body=JSON.parse(options.body);
      assert.equal(body.stream,true);assert.equal(body.options.temperature,0.2);
      assert.equal(body.options.num_predict,style==='quick'?512:2048);
      prompts.add(body.messages[0].content);
      return {ok:true,json:async()=>({message:{content:'hi'}})};
    });
  }
  assert.equal(prompts.size,3);
});
const stream=chunks=>({body:(async function*(){yield* chunks})()});
test('split Unicode and multi-record stream preserves exact response',async()=>{
  const raw=Buffer.from('{"message":{"content":"☀"}}\n{"message":{"content":"hello"}}\n{"done":true}');
  let text='',result;
  const answer=await ai.readChat(stream([raw.subarray(0,24),raw.subarray(24)]),{onDelta:d=>text+=d,onFinish:r=>result=r});
  assert.equal(answer,'☀hello');assert.equal(text,answer);assert.equal(result.incomplete,false);
});
test('stopped, truncated and failed streams cannot yield complete answers',async()=>{
  for(const suffix of ['','{"done":true,"done_reason":"length"}\n']){
    let partial;
    await ai.readChat(stream([Buffer.from('{"message":{"content":"start"}}\n'+suffix)]),{onFinish:r=>partial=r.incomplete});
    assert.equal(partial,true);
  }
  await assert.rejects(ai.readChat(stream([Buffer.from('{"error":"out of memory"}')]),{}),/out of memory/);
  await assert.rejects(ai.readChat(stream([Buffer.from('invalid')]),{signal:AbortSignal.abort()}),{name:'AbortError'});
});
test('wireless membership evidence is grounded without supplying a scripted reply',()=>{
  const m=user('Only 20 reachable hosts. Is that the total?');
  const prompt=ai.requestMessages([m],'system',{goal:'Count wireless clients on my own router'});
  assert.match(prompt.at(-1).content,/cannot establish wireless membership/);
  assert.deepEqual(require('../src/investigation').observations('Explain DHCP leases'),[]);
});
test('bounded aggregate evidence summaries label source and missing totals',()=>{
  assert.match(evidence.savedSummary('progress 13%'),/unverified/);
  assert.match(evidence.savedSummary('Nmap done: 15 IP addresses (2 hosts up) scanned in 0.6 seconds'),/2 reported up/);
  assert.match(evidence.scanSummary([{state:'up',ports:[{state:'open'},{state:'closed'}]}]),/1 marked up · 1 open port/);
  assert.match(evidence.scanSummary([],true),/unavailable/);
  assert.match(evidence.packetSummary([['','','','','TCP'],['','','','','TCP'],['','','','','UDP']]),/3 displayed packet rows only · TCP 2, UDP 1/);
  assert.match(evidence.issue('Permission denied'),/Access denied/);
  assert.match(evidence.issue('NSOCK ERROR'),/alone/);
  assert.match(evidence.issue('unknown option'),/rejected/);
  assert.equal(evidence.issue('OK'),'');
});
test('unsafe Homebrew advice is suppressed before streaming and repeated prose is removed',async()=>{
  const line='A longer explanation about a missing program that should appear only once.';
  let shown='',filtered;
  const raw=['su','do brew install fake\n',line+'\n'+line+'\n'].map(content=>Buffer.from(JSON.stringify({message:{content}})+'\n'));
  const result=await ai.readChat(stream(raw),{onDelta:d=>shown+=d,onFinish:r=>filtered=r.filtered});
  assert.equal(filtered,true);assert.equal(result,shown);assert.doesNotMatch(shown,/sudo/);
  assert.equal(result.split(line).length,2);
  const guidance=require('../src/investigation').observations('zsh: command not found: example');
  assert.match(guidance[0],/Administrator access is not established/);
});
test('journal requests omit unrelated tool details and keep the actual save control',()=>{
  const context={activeTab:'notes',memory:{goal:'Document a setting'}};
  const prompt=ai.contextPrompt(context,'What should I write in the Journal?');
  assert.match(prompt,/Save note/);
  assert.doesNotMatch(prompt,/Nmap tab|Wireshark tab/);
  assert.match(ai.contextPrompt(context,'What tools are installed?'),/Wireshark tab/);
});

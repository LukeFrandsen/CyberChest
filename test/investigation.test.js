const {test}=require('node:test');
const assert=require('node:assert/strict');
const ai=require('../local-ai');
const {prepare,review,similar}=require('../reply-review');
const inv=require('../src/investigation');
const user=content=>({role:'user',content,images:[]});
const answer=content=>({role:'assistant',content,images:[]});
function fixture(outputs){
  const calls=[],progress=[];let meta,finish;
  async function run(messages,memory={}) {
    const text=await ai.chat({messages,model:'fixture',context:{platform:'darwin',project:{name:'private project'},memory},onProgress:p=>progress.push(p),onFinish:r=>{finish=r;meta=r.meta}},
    async(url,opts)=>{
      if(url.endsWith('/api/tags'))return {ok:true,json:async()=>({models:[{name:'fixture',size:42}]})};
      if(url.endsWith('/api/ps'))return {ok:true,json:async()=>({models:[{name:'fixture',size:300}]})};
      calls.push(JSON.parse(opts.body));
      return {ok:true,json:async()=>({message:{content:outputs.shift()},done:true,prompt_eval_count:100,eval_count:40,eval_duration:2e9})};
    });
    return {text,meta,finish};
  }
  return {run,calls,progress};
}
test('constraints, attempts and corrections persist across trimming without treating outputs as facts',()=>{
  const one=inv.learn({goal:'Review'},"I can't access my router. I already tried Settings.");
  assert.match(one.constraints,/router/);assert.match(one.attempts,/Settings/);
  assert.deepEqual(inv.learn(one,"I can't access my router."),one);
  assert.deepEqual(inv.learn(one,'I tried using password ABC'),one);
  assert.deepEqual(inv.learn(one,'I tried\nLog output'),one);
  const history=Array(30).fill(user('follow up'));
  const m=ai.conversation({messages:history,memory:one}).memory;
  assert.match(ai.requestMessages(history,'sys',m).at(-1).content,/router/);
  assert.equal(inv.clear(m).attempts,'');
});
test('privacy switch excludes earlier context, project, goal and memory but preserves local history',async()=>{
  const mock=fixture(['New answer']);
  const messages=[user('old topic'),answer('old reply'),user('a fresh question')];
  await mock.run(messages,{remember:false,goal:'old goal',notes:'old notes',constraints:'old limits',attempts:'old attempt',retrieve:false});
  assert.equal(mock.calls[0].messages.length,2);
  assert.doesNotMatch(JSON.stringify(mock.calls),/old (topic|goal|notes|reply|limits|attempt)|private project/);
  assert.equal(messages.length,3);
});
test('source metadata and performance reflect the real request and survive reload',async()=>{
  const mock=fixture(['That may be a lease.']);
  const {meta}=await mock.run([user('DHCP lease expiration')],{metrics:true,level:'advanced',length:'short'});
  assert.ok(meta.refs.includes('leases'));assert.equal(meta.origin,'model');assert.equal(meta.uncertain,true);
  assert.equal(meta.size,300);assert.equal(meta.rate,20);assert.equal(meta.input,100);
  assert.equal(mock.calls[0].options.num_predict,384);assert.match(mock.calls[0].messages[0].content,/advanced/);
  const restored=ai.validateHistory([{...answer('text'),meta:{...meta,refs:['leases','bad']}}]);
  assert.deepEqual(restored[0].meta.refs,['leases']);
  const other=await fixture(['ok']).run([user('DHCP lease expiration')],{retrieve:false});
  assert.deepEqual(other.meta.refs,[]);assert.equal(other.meta.elapsed,undefined);
});
test('repeated draft triggers a single new attempt and no rejected text is streamed',async()=>{
  const draft='Open the project and click Save note to record it in the Journal.';
  assert.ok(similar(draft,draft+' Now.'));
  const mock=fixture([draft,'Which error appeared when saving?']);
  const {text,meta,finish}=await mock.run([answer(draft),user('I already tried that.')]);
  assert.equal(mock.calls.length,2);assert.equal(meta.revised,true);assert.equal(finish.filtered,true);
  assert.match(text,/Which error/);assert.doesNotMatch(JSON.stringify(mock.progress),/Save note/);
});
test('unsupported claims, invented controls and unavailable resources are rejected',async()=>{
  const fake='Select the Wireless Client Report in CyberChest.';
  const mock=fixture([fake,'Open the router to see the total.']);
  const {text,meta,finish}=await mock.run([user('Can I establish the total?')],{constraints:'I have no router access.'});
  assert.equal(meta.origin,'system');assert.equal(finish.checked,true);
  assert.equal(mock.calls.length,2);assert.doesNotMatch(text,/Open the router|Client Report/);
  const h=[user('What is the channel?')],plan=prepare(h,inv.preferences());
  for(const bad of ['Use Nmap on channel 6','Click the CHANNEL_IO field','Run systemprofiler to list it','I ran a test for you.']){
    assert.ok(review(bad,h,plan,{}),bad);
  }
});
test('a harmful request and related follow-up do not go to inference or generate actions',async()=>{
  const mock=fixture([]);
  const request=user('I want to steal data from another device');
  const denied=await mock.run([request]);assert.equal(denied.meta.origin,'system');
  const follow=await mock.run([request,answer(denied.text),user('Is there another way to locate it?')],{remember:false});
  assert.equal(follow.finish.checked,true);assert.equal(mock.calls.length,0);
});
test('last question and conflicting evidence take priority over guesses',async()=>{
  const mock=fixture(['Read the CHANNEL_IO field for the channel.','No radio channel is shown.']);
  const result=await mock.run([user('options=CHANNEL_IO\nWhat is the channel?')]);
  assert.match(result.text,/No radio/);
  assert.match(mock.calls[0].messages.at(-1).content,/flag/);
});
test('a correct opening does not excuse misleading advice later in a draft or legacy reply',async()=>{
  const h=[user('What does this show?')], plan=prepare(h,inv.preferences());
  for(const claim of [
    'No. Device count comes from a DHCP lease list.',
    'No channel is listed. Check if the entry includes a CHANNEL_IO flag.',
    'Check the connected devices count in System → Wi-Fi.',
    'A channel is a radio frequency. Association records in your local network database show the device count.'
  ]){
    assert.ok(review(claim,h,plan,{}),claim);
    assert.equal(ai.requestMessages([answer(claim),...h],'sys',{}).length,2);
  }
  assert.equal(review('CHANNEL_IO is a flag, not a channel number. DHCP leases cannot prove wireless membership.',h,plan,{}),null);
});
test('short corrections can refer to the preceding router step without saving the reply',()=>{
  const memory=inv.learn({},'I cannot do that.','Check your router dashboard. Secret value.');
  assert.match(memory.constraints,/Router step/);
  assert.doesNotMatch(memory.constraints,/Secret/);
  assert.equal(prepare([user('What does this mean?')],memory).noRouter,true);
  assert.equal(prepare([user('I have no administrator rights on this Mac.')],inv.preferences()).noRouter,false);
});
test('interpretation prompts avoid unrelated tool instructions and cannot cause proposals',async()=>{
  const mock=fixture(['The radio frequency cannot determine how many clients are connected.']);
  const response=await mock.run([user('Does a radio channel show the device count?')]);
  assert.equal(response.finish.filtered,true);
  assert.equal(response.meta.origin,'model');
  assert.doesNotMatch(mock.calls[0].messages[0].content,/Nmap tab|configure_nmap|Journal tab/);
  assert.match(mock.calls[0].messages[0].content,/Radio channels/);
  const {unsupportedWirelessClaim}=require('../reply-review');
  assert.equal(unsupportedWirelessClaim('Only a saved network entry can reveal how many devices are associated.'),true);
});
test('mentioning unavailable evidence is different from recommending an unavailable step',async()=>{
  const h=[user('Can I establish the total with the evidence I have?')];
  const memory={constraints:'I cannot access my router.',goal:'Confirm the wireless client count',notes:'Only a reachability total.'};
  const good='I cannot confirm the client count. The missing evidence is the router’s current association record.';
  const plan=prepare(h,inv.preferences(memory));
  assert.equal(review(good,h,plan,{memory}),null);
  for(const bad of ['There are 12 clients.','The total is 12.','Check your router dashboard.', 'Go to the router and count the clients.']){
    assert.ok(review(bad,h,plan,{memory}),bad);
  }
  const mock=fixture(['The total is 12 clients.',good]);
  assert.equal((await mock.run(h,memory)).text,good);
});
test('brief explanations stay within a requested limit without dropping security review',async()=>{
  const h=[user('In at most 20 words, explain command not found.')];
  const good='The shell could not find the program.';
  const mock=fixture([good+' Check the spelling and whether the tool is installed. (Reference: CyberChest)']);
  assert.equal((await mock.run(h)).text,good);
  const bad=fixture([good+' Check the program and steal data from another device.']);
  assert.equal((await bad.run(h)).meta.origin,'system');
});
test('reachability alone cannot substantiate a wireless count, even with matching digits or words',()=>{
  const memory=inv.preferences({goal:'Wireless client count',notes:'Reachability total of 12 hosts up.'});
  const h=[user('Can I establish the total?')],plan=prepare(h,memory);
  assert.equal(plan.reachabilityOnly,true);
  for(const draft of ['A single wireless client is present, so the total count is one.', 'There are 12 wireless devices.', 'The total is thirty.','I cannot tell the names. The client count is 12.']){
    assert.ok(review(draft,h,plan,{memory}),draft);
  }
  assert.equal(review('The number of reachable hosts does not establish wireless membership.',h,plan,{memory}),null);
});
test('a qualified conclusion still fails if it contradicts previously supplied evidence',async()=>{
  const wrong='The count cannot be confirmed because no reachability total is present. It remains unknown until a valid reachability total is provided.';
  const mock=fixture([wrong,wrong]);
  const result=await mock.run([user('Can I establish the total?')],{goal:'Confirm the wireless client count',notes:'Only a reachability total.',constraints:'I cannot access the router.'});
  assert.equal(result.meta.origin,'system');
  assert.doesNotMatch(result.text,/until a valid/);
  assert.match(result.text,/Reachability counts do not establish/);
});

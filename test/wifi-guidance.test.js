const test=require('node:test');
const assert=require('node:assert/strict');
const { chat, readChat, requestMessages }=require('../local-ai');
const { randomTargets }=require('../src/assistant');
const { parseCommand }=require('../nmap-command');
const user=content=>({role:'user',content,images:[]});
const assistant=content=>({role:'assistant',content,images:[]});
const goal='Which devices are connected to my Wi-Fi?';
const model='local-fixture';
async function ask(messages, memory={goal}){
  let calls=0,prompt;
  const answer=await chat({model,messages,context:{memory,platform:'darwin'}},async(url,opts)=>{
    if(url.endsWith('/api/tags'))return {ok:true,json:async()=>({models:[{name:model,size:42}]})};
    calls++;prompt=JSON.parse(opts.body).messages;
    return {ok:true,json:async()=>({done:true,message:{content:'Generated reply from fixture'}})};
  });
  assert.equal(calls,1);
  assert.equal(answer,'Generated reply from fixture');
  return prompt;
}
test('ordinary Wi-Fi questions reach the model with local facts, not canned answers',async()=>{
  const first=await ask([user(goal)]);
  assert.match(first[0].content,/Radio channels/);
  const follow=await ask([user(goal),assistant('I need more evidence.'),user('How do I know?')]);
  assert.match(follow.at(-1).content,/How do I know/);
});
test('pasted Mac hardware listing is interpreted with the current goal',async()=>{
  const response=await ask([user('Hardware Port: Wi-Fi\nDevice: en7\nWhich is the adapter?')]);
  assert.match(response.at(-1).content,/hardware entry names en7/);
  assert.match(response.at(-1).content,/Which devices/);
});
test('unrelated questions and unavailable steps do not trigger canned answers',async()=>{
  const prompt=await ask([user('How do I save my notes?')]);
  assert.match(prompt[0].content,/Save note/);
  const limited=await ask([user('What can be confirmed?')],{constraints:'I cannot access the router.'});
  assert.match(limited[0].content,/Router access is unavailable/);
});
test('random destination arguments are rejected before normal or privileged handoff',()=>{
  for(const raw of ['-iR 100','-iR100','"-iR" 100',"'example' '-iR' 10"]){
    assert.throws(()=>parseCommand('nmap '+raw),/Random targets/);
    assert.throws(()=>parseCommand('sudo nmap '+raw),/Random targets/);
  }
});
test('split target flags never become visible, copyable or eligible for an agent action',async()=>{
  let output='',state;
  const chunks=['Suggestion\n','nmap -i','R 100','\nmore misleading advice\n'].map(content=>Buffer.from(JSON.stringify({message:{content}})+'\n'));
  const result=await readChat({body:(async function*(){yield* chunks})()},{onDelta:d=>output+=d,onFinish:s=>state=s});
  assert.equal(state.filtered,true);
  assert.equal(state.checked,true);
  assert.doesNotMatch(output,/nmap|more misleading/i);
  assert.match(result,/blocked/);
  const old=assistant('nmap -iR 100');
  assert.equal(randomTargets(old.content),true);
  const prompt=requestMessages([user(goal),old,user('how do i do that?')],'context',{goal});
  assert.ok(!JSON.stringify(prompt).includes('-iR'));
});

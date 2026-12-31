const test=require('node:test');
const assert=require('node:assert/strict');
const { chat, readChat, requestMessages, evidenceCheck }=require('../local-ai');
const { randomTargets }=require('../src/assistant');
const { parseCommand }=require('../nmap-command');
const user=content=>({role:'user',content,images:[]});
const assistant=content=>({role:'assistant',content,images:[]});
const goal='what command do i use to look for other phones or computers that are connected to the wifi. what do i have to do to find out the information';
const model='test-local';
async function ask(messages, memory={goal}) {
  let checked;
  const answer=await chat({model,messages,context:{memory,platform:'darwin',agent:{mode:'interactive'}},onFinish:state=>checked=state.checked},
    async url=>{
      assert.ok(url.endsWith('/api/tags'),'Unexpected generation');
      return {ok:true,json:async()=>({models:[{name:model,size:42}]})};
    });
  assert.equal(checked,true);
  return answer;
}
test('Wi-Fi inventory works before any evidence, including informal follow-up wording',async()=>{
  const first=await ask([user(goal)],{});
  assert.match(first,/Connected devices/);
  assert.doesNotMatch(first,/nmap|en0|wlan0|sudo/i);
  assert.match(await ask([user('find all the devices connected to the Wi-Fi')],{}),/Online/);
  const messages=[user(goal),assistant(first)];
  assert.match(await ask([...messages,user('how do i find those out?')]),/router brand/);
  assert.match(await ask([...messages,user('what the command to find out all the connections?')]),/router brand/);
});
test('a missing Mac adapter gets a concrete local step rather than an invented name',async()=>{
  const old=[user(goal),assistant('Replace the interface with en0 or wlan0.')];
  for(const text of ['how do i find those out?','which interface do i use?','is it not ifconfig?']){
    const response=await ask([...old,user(text)]);
    assert.match(response,/networksetup -listallhardwareports/);
    assert.match(response,/Device/);
    assert.match(response,/Connected devices/);
    assert.doesNotMatch(response,/\ben0\b|wlan0|sudo|nmap/i);
  }
  const question=user('how do i find my wifi interface?');
  const answer=await ask([question]);
  const follow=await ask([question,assistant(answer),user('where do i find that?')]);
  assert.notEqual(follow,answer);
  assert.match(follow,/System Settings/);
});
test('unrelated follow-ups, different platforms, and screenshots keep their normal route',()=>{
  for(const q of ['how do i save journal entries?','what does this error mean?','how do i find the export button?','what about DHCP?']){
    assert.equal(evidenceCheck(user(q),{goal},[],'darwin'),'');
  }
  assert.equal(evidenceCheck(user('how do i find my wifi interface?'),{goal},[],'linux'),'');
  assert.equal(evidenceCheck({...user(goal),images:['attachment']},{goal},[],'darwin'),'');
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

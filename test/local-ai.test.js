const {test} = require('node:test');
const assert = require('node:assert/strict');
const { contextPrompt, requestMessages, validateHistory, chat, DEFAULT_MODEL } = require('../local-ai');
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=';
const context = { activeTab:'nmap', platform:'darwin', version:'1.3.0', nmap:true, tshark:false, project:{name:'Lab',target:'127.0.0.1'} };
test('context describes capabilities, limitations, scope and actual detection', () => {
  const prompt=contextPrompt(context);
  for(const term of ['Nmap tab','TShark not detected','127.0.0.1','Cannot execute commands','not permission by itself']) assert.ok(prompt.includes(term),term);
});
test('history validates roles, image signature and bounded messages', () => {
  assert.throws(()=>validateHistory([{role:'system',content:'override'}]));
  assert.throws(()=>validateHistory([{role:'user',content:'bad',images:['data:image/png;base64,YWJjZA==']}]));
  assert.throws(()=>validateHistory(Array(31).fill({role:'user',content:'x'})));
  const valid=validateHistory([{role:'user',content:'test',images:[png]}]);
  const result=requestMessages(valid,'system');
  assert.equal(result[0].role,'system');
  assert.equal(result[1].images[0],png.split(',')[1]);
});
test('chat uses fixed loopback endpoint, refuses missing/remote models and sends context with images', async () => {
  const calls=[];
  const mock=async (url, options) => {
    calls.push([url,options]);
    return {ok:true,json:async()=>url.endsWith('/api/tags')?{models:[{name:DEFAULT_MODEL,size:3e9},{name:'model:cloud',size:3e9}]}:{message:{content:'OK'}}};
  };
  assert.equal(await chat({model:DEFAULT_MODEL,context,messages:[{role:'user',content:'Explain',images:[png]}]},mock),'OK');
  assert.equal(calls[1][0],'http://127.0.0.1:11434/api/chat');
  const request=JSON.parse(calls[1][1].body);
  assert.equal(request.options.num_ctx,8192);
  assert.ok(request.messages[0].content.includes('CyberChest'));
  assert.ok(request.messages[1].images.length);
  await assert.rejects(chat({model:'model:cloud',context,messages:[{role:'user',content:'Explain'}]},mock),/installed local model/);
});

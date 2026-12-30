const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {AgentSession, validateAction, parseProposal, agentPrompt, approvedRoot, readScoped, findFiles, webSearch, docsSearch, diagnostic} = require('../agent-tools');
const proposal = value => 'I can help.\n```cyberchest-action\n'+JSON.stringify(value)+'\n```';
const state = {mode:'interactive', folder:'/approved/lab', projectId:'lab'};
test('agent modes, exact schemas, fixed command list and project scope are enforced', () => {
  assert.throws(()=>validateAction({action:'diagnostic',command:'macOS version'},{...state,mode:'assistant'}),/Enable/);
  assert.throws(()=>validateAction({action:'diagnostic',command:'macOS version'},{...state,mode:'read-only'}),/Interactive/);
  assert.throws(()=>validateAction({action:'diagnostic',command:'rm -rf /'},state),/listed/);
  assert.throws(()=>validateAction({action:'diagnostic',command:'macOS version',args:[';']},state),/Unexpected/);
  assert.throws(()=>validateAction({action:'constructor'},state),/Unsupported/);
  assert.throws(()=>validateAction({action:'read_file',path:'a'},{...state,folder:''}),/folder/);
  assert.throws(()=>validateAction({action:'project_read',category:'notes',name:'../outside'},state),/filename/);
  assert.throws(()=>validateAction({action:'web_search',query:'https://localhost/secret'},state),/public/);
  assert.throws(()=>validateAction({action:'web_search',query:'192.168.0.2'},state),/public/);
  assert.throws(()=>validateAction({action:'configure_nmap',target:'192.168.0.1',preset:'service'},state,'192.168.0.2'),/exact/);
  assert.throws(()=>validateAction({action:'configure_nmap',target:'192.168.0.0/24',preset:'basic'},state,'192.168.0.0/24'),/single host/);
  assert.throws(()=>validateAction({action:'configure_nmap',target:'localhost',preset:'ports'},state,'localhost'),/preset/);
  assert.deepEqual(validateAction({action:'configure_nmap',target:'127.0.0.1',preset:'quick'},state,'127.0.0.1'),{action:'configure_nmap',target:'127.0.0.1',preset:'quick'});
});
test('model output needs exactly one marked JSON block; tokens are single-use, mode and project-bound', () => {
  assert.equal(parseProposal('Run `pwd`'),null);
  assert.deepEqual(parseProposal('```json\n{"action":"docs","query":"nmap"}\n```'),{action:'docs',query:'nmap'});
  assert.equal(parseProposal('```json\n{"action":"unrelated"}\n```'),null);
  assert.throws(()=>parseProposal(proposal({action:'docs',query:'nmap'})+'\n'+proposal({action:'docs',query:'tshark'})),/one/);
  assert.throws(()=>parseProposal('```cyberchest-action\nnot json\n```'),/Invalid/);
  const session=new AgentSession();
  session.configure('lab','read-only');
  const revision=session.revision;
  const p=session.propose(proposal({action:'docs',query:'nmap'}),'',revision);
  assert.equal(session.take(p.token).action.action,'docs');
  assert.throws(()=>session.take(p.token),/expired/);
  const next=session.propose(proposal({action:'docs',query:'nmap'}),'',revision);
  session.configure('other','interactive');
  assert.throws(()=>session.take(next.token),/expired/);
  assert.equal(session.propose(proposal({action:'docs',query:'nmap'}),'',revision),null);
  assert.match(agentPrompt(session.snapshot()),/fixed read-only commands/i);
  assert.match(agentPrompt({mode:'assistant'}),/advice only/);
});
test('folder reads and searches limit scope, sensitive names, symbolic/hard links, binary and nonregular files', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(),'cc-agent-'));
  try {
    const folder=path.join(tmp,'lab'); await fs.mkdir(folder); await fs.mkdir(path.join(folder,'src'));
    await fs.writeFile(path.join(folder,'src','config.js'),'const setting = true;');
    await fs.writeFile(path.join(folder,'.env'),'secret');
    await fs.writeFile(path.join(folder,'credentials.txt'),'secret');
    await fs.writeFile(path.join(folder,'binary.bin'),Buffer.from([0,1,2]));
    await fs.writeFile(path.join(tmp,'outside.txt'),'private');
    await fs.symlink(path.join(tmp,'outside.txt'),path.join(folder,'link.txt'));
    await fs.symlink(tmp,path.join(folder,'outside'));
    await fs.link(path.join(tmp,'outside.txt'),path.join(folder,'hard.txt'));
    const root=await approvedRoot(folder);
    assert.match(await readScoped(root,'src/config.js'),/setting = true/);
    assert.match(await findFiles(root,'config'),/src\/config.js/);
    const list=await findFiles(root,'');
    assert.doesNotMatch(list,/\.env|credentials|link\.txt|outside\//);
    for(const name of ['../outside.txt','/etc/passwd','.env','credentials.txt','link.txt','outside/outside.txt','hard.txt','binary.bin','src']) await assert.rejects(readScoped(root,name),name);
    await assert.rejects(approvedRoot(os.homedir()),/specific/);
    await assert.rejects(approvedRoot('/'),/specific/);
  } finally {await fs.rm(tmp,{recursive:true,force:true});}
});
test('live research request uses only fixed NVD URL, public query and bounded responses; docs return official links', async()=>{
  const payload={totalResults:1,vulnerabilities:[{cve:{id:'CVE-2024-3094',vulnStatus:'Analyzed',descriptions:[{lang:'en',value:'Test advisory'}]}}]};
  const output=await webSearch('CVE-2024-3094',async(url,opts)=>{
    const u=new URL(url);assert.equal(u.origin,'https://services.nvd.nist.gov');
    assert.equal(u.searchParams.get('cveId'),'CVE-2024-3094');
    assert.equal(opts.redirect,'error');assert.ok(opts.signal);
    return new Response(JSON.stringify(payload));
  });
  assert.match(output,/https:\/\/nvd.nist.gov\/vuln\/detail\/CVE-2024-3094/);
  assert.match(output,/Test advisory/);
  await assert.rejects(webSearch('nmap',async()=>new Response('',{status:429})),/429/);
  await assert.rejects(webSearch('nmap',async()=>new Response('x'.repeat(2*1024*1024+1))),/size limit/);
  assert.match(docsSearch('Wireshark'),/www\.wireshark\.org/);
});
test('fixed diagnostic executes without a shell', {skip:process.platform!=='darwin'}, async()=>{
  const output=await diagnostic('macOS version');
  assert.match(output,/sw_vers/);
  assert.match(output,/ProductVersion/);
});

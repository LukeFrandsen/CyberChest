const fs=require('node:fs');
const path=require('node:path');
function scaffold(root,id,label) {
  if(!/^[a-z][a-z0-9-]{0,39}$/.test(id||'') || !label?.trim() || label.length>50 || /[\x00-\x1f]/.test(label))
    throw Error('Usage: npm run add-tool -- example-tool "Example tool"');
  const registry=path.join(root,'src/tools.js');
  const source=fs.readFileSync(registry,'utf8'), marker='    // generated tools';
  if(!source.includes(marker))throw Error('Tool registry marker missing.');
  const entry={id,label:label.trim(),group:'Tools',module:true,icon:'M4 4h16v16H4zM8 12h8m-4-4v8',capability:label.trim()+' tab: placeholder only. No external actions.'};
  const current=require(registry);
  current.catalog([...current.tools,entry]);
  const folder=path.join(root,'src/tools'),file=path.join(folder,id+'.js');
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(file,`// A bundled tool is mounted once. Keep state here across tab switches.
window.CCModules[${JSON.stringify(id)}] = ({root, guide, project}) => {
  const status=document.createElement('p');
  root.append(status);
  guide.textContent='Add setup instructions and limits for this tool here.';
  function update() {
    status.textContent='Selected project: '+(project()?.name || 'None');
  }
  update();
  return {activate:update, projectChanged:update};
};
`,{flag:'wx'});
  try {fs.writeFileSync(registry,source.replace(marker,()=> '    '+JSON.stringify(entry)+',\n'+marker));}
  catch(error){fs.unlinkSync(file);throw error;}
  return file;
}
if(require.main===module){
  try {console.log('Created',scaffold(path.resolve(__dirname,'..'),...process.argv.slice(2)));}
  catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={scaffold};

(async()=>{
 const evidence=[];const check=(v,label)=>{if(!v)throw Error(label);evidence.push(label)};const wait=ms=>new Promise(r=>setTimeout(r,ms));
 switchTool('nmap');scanCommand.value='nmap --cyberchest-invalid-option';scanButton.click();for(let i=0;i<100&&scanRunning;i++)await wait(50);check(!scanCompleted&&byId('save-scan').disabled,'failed scan cannot be saved');
 scanCommand.value='nmap -sT -Pn -p- --scan-delay 100ms 127.0.0.1';scanButton.click();await wait(200);cancelScan.click();for(let i=0;i<100&&scanRunning;i++)await wait(50);check(!scanRunning&&!scanCompleted&&byId('save-scan').disabled,'cancelled loopback scan terminates without save');
 switchTool('wireshark');const detected=await api.detectTshark();check(detected.ok,'TShark detects interfaces');
 const loop=detected.interfaces.find(i=>i.id==='lo0');check(loop,'loopback capture interface available');byId('ws-interface').value=loop.id;byId('ws-capture-filter').value='invalid bpf ((((';byId('ws-start').click();await wait(700);check(byId('ws-stop').disabled&&byId('ws-save').disabled,'failed capture clears stop/save state');
 byId('ws-capture-filter').value='tcp port 22 or tcp port 80';byId('ws-start').click();for(let i=0;i<120&&byId('ws-stop').disabled&&byId('ws-status').textContent==='Starting capture…';i++)await wait(100);
 const started=!byId('ws-stop').disabled;
 if(started){await api.startNmap({command:'nmap -sT -Pn -p 22,80 127.0.0.1'});await wait(1500);check(byId('ws-packets').children.length>0,'live packets appear before stopping');byId('ws-stop').click();await wait(700);check(!byId('ws-save').disabled,'live loopback capture stops and becomes saveable');check(byId('ws-packets').children.length>0,'live capture displays local packets');}
 else throw Error('Live capture failed: '+byId('ws-status').textContent);
 switchTool('projects');await selectProject(activeProjectId);const history=byId('project-history');const scanButtonHistory=[...history.children].find(el=>el.textContent.startsWith('View:'));scanButtonHistory.click();await wait(100);check(byId('history-output').textContent.includes('CyberChest Nmap Scan'),'saved scan view button');
 const reuse=[...history.children].find(el=>el.textContent.startsWith('Reuse:'));reuse.click();check(scanCommand.value.startsWith('nmap'),'saved command reuse button');
 return {evidence,captureStatus:byId('ws-status').textContent};
})()

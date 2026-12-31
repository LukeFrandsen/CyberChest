// Local guidance for two different questions: who is associated with a router,
// and which adapter belongs to this Mac. This code performs no network I/O.
const { issue, randomTargets, targetWarning } = require('./src/assistant');

const wireless = /\b(?:wi[\s\u2010-\u2015-]?fi|wireless|wlan)\b/i;
const members = /\b(?:devices?|phones?|computers?|clients?|connections?|connected devices?|who(?:'s| is)|what(?:'s| is) connected)\b/i;
const inventory = /\b(?:all|list|count|find|see|show|which|connected|connecting|connections|other|how many|total|who|identify|look for|online|joined|check)\b/i;
const adapter = /\b(?:interfaces?|adapters?|ifconfig|networksetup|en\d+|wlan\d*|hardware ports?)\b/i;
const report = /reachable hosts?|hosts? up|marked up|Nmap scan report|Nmap done:|SYN Stealth Scan|IP addresses checked|reported up/i;
// Permit short references to the previous answer without hijacking a new topic.
function isFollowUp(text) {
  if(text.length>105) return false;
  const q=text.toLowerCase().replace(/[?!.,]+$/,'').replace(/\s+/g,' ').replace(/^(?:well|ok(?:ay)?|so|then|and|but) /,'');
  if (/^(?:how|where|what now|what next|what command|what do i (?:type|run)|which one|then what|i (?:don't|dont|do not) know (?:how|where))$/.test(q)) return true;
  return /^(?:how|where) (?:do|can|would|should) i (?:find|see|check|do|get|tell|figure out|look up|locate|access|open|use|view|identify|know)(?: (?:that|those|it|this|them|these|one|the|my|which|out|information|info|details|list|again|exactly|is|are|they|connected|name|all|connections|devices|menu|client|clients|page|app|router|settings))*$/.test(q);
}
function isInventory(text) {
  return wireless.test(text) && members.test(text) && inventory.test(text);
}
function macAdapter(style, hasGoal, alreadyExplained) {
  const reason = hasGoal ? ' Your router’s **Connected devices** page is still the place to check other devices.' : '';
  if (alreadyExplained) return [
    'The **Device** label in the hardware port list identifies the adapter. In contrast, `ifconfig` lists interfaces and their settings. Look for **Hardware Port: Wi-Fi** in the output. Read **Device** immediately below that heading.',
    'If you do not see that heading, open **System Settings → Wi-Fi** to check whether this Mac is connected. Tell me which heading or error you see. Leave out network names, addresses and passwords.'+reason
  ].join('\n\n');
  return [
    '**To identify this Mac’s Wi-Fi adapter**, open **Terminal** in CyberChest and run this read-only command. It needs no administrator password.',
    '```sh\n/usr/sbin/networksetup -listallhardwareports\n```',
    'Find **Hardware Port: Wi-Fi** and read the **Device** line directly below it. That is the interface name. Do not guess it.',
    '`ifconfig` shows local interface details. It cannot list other Wi-Fi clients.'+reason,
    style==='technical' ? '## Technical details\nA hardware port identifies an adapter. Being listed does not prove the adapter is connected or that it carries the default route. Check Wi-Fi status separately in System Settings.' : ''
  ].filter(Boolean).join('\n\n');
}
function wifiGuidance(message, memory, history=[], platform) {
  const text=message.content.trim();
  if (randomTargets(text) && /nmap/i.test(text)) return targetWarning;
  const goal=memory.goal || '';
  const recent=history.slice(-6);
  const previous=recent.at(-1)?.role==='assistant' ? recent.at(-1).content : '';
  const recentUser=recent.filter(m=>m.role==='user').at(-1)?.content || '';
  const family=isInventory(goal) || isInventory(recentUser);
  const brief=isFollowUp(text);
  const askingForAdapter=adapter.test(text) && /\b(?:which|what|where|how|find|know|check|identify|ifconfig|en\d+|wlan\d*|networksetup)\b/i.test(text);
  // Refer back to an actual adapter question or an earlier model instruction,
  // not the words "interface name" in our own router explanation.
  const adapterFollow=brief && (adapter.test(recentUser) ||
    (adapter.test(previous) && !previous.includes('do not need') && !previous.includes('client list')));
  const onMac=platform==='darwin' && !/\b(?:linux|windows|android|ubuntu)\b/i.test(text);
  if (onMac && (askingForAdapter || adapterFollow) &&
      (wireless.test(text) || family || wireless.test(goal) || /\b(?:ifconfig|networksetup|network interface|en\d+)\b/i.test(text+' '+previous))) {
    return macAdapter(memory.style,family,previous.includes('Hardware Port: Wi-Fi'));
  }
  const incomingReport=report.test(text) && (family || isInventory(text) ||
    (wireless.test(goal) && /\b(?:count|total|how many)\b/i.test(goal)));
  if (incomingReport && /what (does|is) .*(mean|error)|explain (the |this )?error/i.test(text.slice(0,150))) return '';
  const follow=family && (brief || (/\b(?:connections|devices|phones|clients|computers)\b/i.test(text) && inventory.test(text)) ||
    /^(?:what(?:'s| is)? (?:the )?command|which command|give me the command)\??$/i.test(text));
  if (!incomingReport && !isInventory(text) && !follow) return '';
  if (!incomingReport && (previous.includes('Connected devices') || previous.includes('current wireless client list')) && (brief || follow)) {
    return 'If you can’t find the client list, tell me the **router brand or mesh app name** and the menu labels you see. Look in **Network** or **Devices** for an **Online** filter. Hide addresses, account details and passwords. You do not need an interface name for this.';
  }
  const warning=incomingReport ? issue(text) : '';
  return [
    incomingReport ? '**A reachability report cannot give you a Wi-Fi device count.** Wired devices can respond and sleeping wireless devices can be missed.' :
      '**Use your router’s current wireless client list.** You do not need a scan, a Mac interface name or administrator access on your Mac.',
    warning ? 'Warning — '+warning : '',
    '1. Open the app or dashboard for the router or mesh network you manage. Choose **Connected devices** or **Clients**.\n2. Filter to **Online** and **Wi-Fi**. Check each access point and the guest network if applicable. Exclude wired and offline entries.',
    memory.style==='quick'?'':'If the menus differ, tell me only the router brand or app name so I can help locate the list.',
    memory.style==='technical'?'## Technical details\nAn access point tracks current wireless associations. A DHCP lease may remain after a device disconnects. A device name alone cannot establish its owner.':''
  ].filter(Boolean).join('\n\n');
}
module.exports={wifiGuidance};

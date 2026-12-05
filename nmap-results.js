const sax = require('sax');
function parseResults(xml) {
  const parser = sax.parser(true, { trim: true });
  const hosts = []; let host, port, root = false, closed = false;
  parser.onopentag = ({ name, attributes: a }) => {
    if (name === 'nmaprun') root = true;
    if (name === 'host') host = { addresses: [], names: [], state: '', ports: [] };
    if (!host) return;
    if (name === 'status') host.state = a.state;
    if (name === 'address') host.addresses.push(a.addr);
    if (name === 'hostname') host.names.push(a.name);
    if (name === 'port') port = { port: a.portid, protocol: a.protocol, state: '', service: '', version: '' };
    if (port && name === 'state') port.state = a.state;
    if (port && name === 'service') { port.service = a.name || ''; port.version = [a.product, a.version, a.extrainfo].filter(Boolean).join(' '); }
  };
  parser.onclosetag = name => {
    if (name === 'nmaprun') closed = true;
    if (name === 'port' && host && port) { host.ports.push(port); port = null; }
    if (name === 'host' && host) { hosts.push(host); host = null; }
  };
  parser.write(xml).close();
  if (!root || !closed) throw new Error('Nmap returned no XML scan document.');
  return hosts;
}
module.exports = { parseResults };

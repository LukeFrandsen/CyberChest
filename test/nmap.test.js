const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseCommand } = require('../nmap-command');
const { parseResults } = require('../nmap-results');
const { detectNmap } = require('../dependencies');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
test('command parsing preserves arguments and rejects shell operators', () => {
  assert.deepEqual(parseCommand('nmap -p 22,80 127.0.0.1').args, ['-p','22,80','127.0.0.1']);
  for (const cmd of ['nmap x; touch a', 'nmap $(whoami)', 'nmap "unfinished', 'curl x', 'nmap\nx']) assert.throws(() => parseCommand(cmd));
  assert.equal(parseCommand('sudo nmap -O localhost').sudo, true);
});
test('XML results retain hosts, state, protocol, services and escaped version text', () => {
  const hosts = parseResults('<?xml version="1.0"?><nmaprun><host><status state="up"/><address addr="127.0.0.1"/><hostnames><hostname name="localhost"/></hostnames><ports><port protocol="tcp" portid="80"><state state="open"/><service name="http" product="A &amp; B" version="1"/></port></ports></host><host><status state="down"/><address addr="::1"/></host></nmaprun>');
  assert.equal(hosts.length, 2); assert.equal(hosts[0].ports[0].version, 'A & B 1'); assert.equal(hosts[1].state, 'down');
  assert.throws(() => parseResults('<nmaprun>')); assert.throws(() => parseResults('<other/>'));
});
test('installed Nmap scans loopback and returns structured XML', async t => {
  let binary; try { ({ binary } = await detectNmap()); } catch { t.skip('Nmap is not installed'); return; }
  const { stdout } = await promisify(execFile)(binary, ['-sT','-Pn','-p','22,80','127.0.0.1','-oX','-'], { timeout: 30000 });
  const hosts = parseResults(stdout); assert.equal(hosts[0].addresses[0], '127.0.0.1'); assert.ok(hosts[0].ports.length > 0 || stdout.includes('extraports'));
});

test('missing Nmap produces installation guidance without changing the system', async () => {
  await assert.rejects(detectNmap(['/nonexistent-cyberchest-test/nmap']), /Nmap was not found.*Install Nmap/);
});

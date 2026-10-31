const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'misconfig-lab.html');
const read = () => fs.readFileSync(FILE, 'utf8');

test('misconfig-lab.html exists and loads the shell and simulator', () => {
  const html = read();
  assert.match(html, /<link[^>]+href="lab-shell\.css"/);
  assert.match(html, /<script[^>]+src="lab-misconfig\.js"/);
});

test('misconfig-lab.html has every element id the lab needs', () => {
  const html = read();
  for (const id of ['addrInput', 'termInput', 'termBody', 'stepsContainer', 'successBanner', 'adminUser', 'adminPass', 'adminLoginBtn']) {
    assert.match(html, new RegExp('id="' + id + '"'), id);
  }
  assert.match(html, /<input[^>]+id="addrInput"/);
  for (const fn of ['navigate', 'runTerminal', 'resetLab']) {
    assert.match(html, new RegExp('function ' + fn + '\\s*\\('), fn);
  }
});

test('misconfig-lab.html has exactly five guide steps', () => {
  const html = read();
  const m = html.match(/var STEPS\s*=\s*\[([\s\S]*?)\n\];/);
  assert.ok(m, 'STEPS array found');
  assert.equal((m[1].match(/\btitle:/g) || []).length, 5);
});

test('misconfig-lab.html inline scripts never contain a literal closing script tag', () => {
  const html = read();
  const blocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(blocks.length >= 1, 'has an inline script');
  for (const b of blocks) assert.ok(!b[1].includes('</script'), 'inline script body contains </script');
});

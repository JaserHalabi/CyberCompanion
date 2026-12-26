const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const H = require('../src/app/home.js');

// Pull the MODULES literal out of renderer.js (it needs a DOM to load whole).
function loadModules() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'renderer.js'), 'utf8');
  const start = src.indexOf('const MODULES = [');
  const m = /\r?\n\];/.exec(src.slice(start));
  assert.ok(start >= 0 && m, 'MODULES literal found');
  const literal = src.slice(start + 'const MODULES = '.length, start + m.index + m[0].length - 1);
  return JSON.parse(JSON.stringify(vm.runInNewContext('(' + literal + ')')));
}

const MODULES = loadModules();
const ORDER = ['nmap', 'sqli', 'xss', 'sqlmap', 'burp-proxy', 'hydra', 'soc-simulator', 'net-analyst', 'phishing', 'defenses', 'misconfig', 'incident'];

test('MODULES has exactly the expected ids in the learning order', () => {
  assert.deepEqual(MODULES.map((m) => m.id), ORDER);
});

test('every module has a red/blue/advanced track and num is unique within a track', () => {
  MODULES.forEach((m) => assert.ok(['red', 'blue', 'advanced'].includes(m.track), m.id + ' track'));
  for (const track of ['red', 'blue', 'advanced']) {
    const nums = MODULES.filter((m) => m.track === track).map((m) => m.num);
    assert.equal(new Set(nums).size, nums.length, track + ' nums unique');
  }
});

test('tracks and nums match the binding table', () => {
  const got = MODULES.map((m) => `${m.track}-${m.num}-${m.short}`);
  assert.deepEqual(got, [
    'red-01-nmap', 'red-02-sqli', 'red-03-xss', 'red-04-sqlmap', 'red-05-burp', 'red-06-hydra',
    'blue-B1-soc', 'blue-B2-net', 'blue-B3-phish', 'blue-B4-defend', 'advanced-A1-misconfig', 'advanced-A2-incident'
  ]);
});

test('trackGroups splits by track, in array order, keeping array indexes', () => {
  const g = H.trackGroups(MODULES);
  assert.deepEqual(g.red.map((r) => r.id), ORDER.slice(0, 6));
  assert.deepEqual(g.blue.map((r) => r.id), ORDER.slice(6, 10));
  assert.deepEqual(g.blue.map((r) => r.index), [6, 7, 8, 9]);
  assert.deepEqual(g.advanced.map((r) => r.id), ['misconfig', 'incident']);
  assert.deepEqual(g.advanced.map((r) => r.index), [10, 11]);
});

test('trackGroups ignores unknown tracks and bad input', () => {
  assert.deepEqual(H.trackGroups([{ id: 'x', track: 'green' }]), { red: [], blue: [], advanced: [] });
  assert.deepEqual(H.trackGroups(null), { red: [], blue: [], advanced: [] });
});

test('renderer wires the advanced sidebar label and home heading', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'renderer.js'), 'utf8');
  assert.match(src, /TRACK_LABELS\s*=\s*\{[^}]*advanced:\s*'advanced'/);
  assert.match(src, /groupHtml\('advanced',\s*'advanced'\)/);
});

test('incident module has the required shape and names the lab', () => {
  const m = MODULES.find((x) => x.id === 'incident');
  assert.equal(m.title, 'Incident Investigation: Piecing Together a Breach');
  assert.equal(m.tag, 'Advanced A2 — Defensive capstone');
  assert.ok(m.concept.length >= 2 && m.steps.length >= 6 && m.defense.length >= 4 && m.payloads.rows.length >= 6);
  assert.ok(m.analogy && m.analogy.text);
  assert.ok(m.steps.some((st) => /Incident Investigation Challenge/.test(st.title + st.desc)), 'Try It names the lab');
});

test('renderer: defensive modules (incident) get "Open the module" via an explicit rule', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'renderer.js'), 'utf8');
  assert.match(src, /DEFENSIVE_MODULE_IDS\s*=\s*new Set\(\[[^\]]*'incident'/);
  assert.match(src, /src\.track === 'blue' \|\| DEFENSIVE_MODULE_IDS\.has\(src\.id\)/);
});

test('phishing module has the required shape and names the lab', () => {
  const m = MODULES.find((x) => x.id === 'phishing');
  assert.ok(m, 'phishing module exists');
  assert.equal(m.title, 'Phishing Email Analysis');
  assert.equal(m.tag, 'Blue B3 — Email Security');
  assert.ok(m.concept.length >= 3 && m.steps.length >= 8 && m.defense.length >= 4 && m.payloads.rows.length >= 8);
  assert.ok(m.analogy && m.analogy.text);
  assert.ok(m.steps.some((st) => /Phishing Inbox/.test(st.title + st.desc)), 'Try It names the lab');
});

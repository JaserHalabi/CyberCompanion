const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'src', 'labs', 'misconfig', 'misconfig-lab.html');
const read = () => fs.readFileSync(FILE, 'utf8');

test('misconfig-lab.html exists and loads the shell and simulator', () => {
  const html = read();
  assert.match(html, /<link[^>]+href="\.\.\/shared\/lab-shell\.css"/);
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

test('misconfig-lab.html takes its guide from lab-misconfig-guides.js, picked by ?lab=', () => {
  const html = read();
  const sim = html.search(/<script[^>]+src="lab-misconfig\.js"/);
  const guides = html.search(/<script[^>]+src="lab-misconfig-guides\.js"/);
  assert.ok(sim !== -1 && guides !== -1, 'both scripts loaded');
  assert.ok(guides > sim, 'guides load after the simulator');
  assert.ok(!/var STEPS\s*=\s*\[/.test(html), 'no inline STEPS literal');
  assert.match(html, /new URLSearchParams\(location\.search\)/);
  assert.match(html, /getLab\(/);
});

test('misconfig-lab.html marks evidence by splitting text nodes, not innerHTML', () => {
  const html = read();
  assert.match(html, /createTreeWalker\(/);
  assert.match(html, /splitText\(/);
  assert.match(html, /mark\.ev/);
});

test('misconfig-lab.html inline scripts never contain a literal closing script tag', () => {
  const html = read();
  const blocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(blocks.length >= 1, 'has an inline script');
  for (const b of blocks) assert.ok(!b[1].includes('</script'), 'inline script body contains </script');
});

test('every data-href in misconfig-lab.html resolves to a real (non-debug) view', () => {
  const S = require('../src/labs/misconfig/lab-misconfig.js');
  const hrefs = [...read().matchAll(/data-href="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length > 10);
  for (const h of hrefs) {
    const u = S.parseUrl(h);
    assert.ok(u, h);
    const r = S.request(u.path, { query: u.query });
    assert.notEqual(r.view, 'debug', h);
  }
});

test('adminLogin does not push a duplicate history entry', () => {
  const html = read();
  assert.ok(!html.includes(".replace(/^in /,'in ')"));
  assert.match(html, /if\(current&&current!==displayUrl\(S\.HOST,'\/admin\/',''\)\)history_\.push\(current\)/);
});

test('guided labs show a step\'s why only after completion (in the found box); challenge keeps it on the active step', () => {
  const html = read();
  assert.match(html, /LAB\.id==='challenge'/);
  assert.match(html, /step-found-why/);
  assert.ok(!/<div class="step-why">'\+s\.why\+'<\/div>';/.test(html), 'why is no longer unconditionally rendered');
  assert.match(html, /done\[idx\]/);
});

test('Look for / What you found boxes have no one-side accent stripe', () => {
  const html = read();
  assert.ok(!/\.step-look[^{]*\{[^}]*border-left/.test(html));
  assert.ok(!/\.step-found[^{]*\{[^}]*border-left/.test(html));
});

test('progress is order-free: seen() checks every unfinished step, tracks done[] and a skipped state', () => {
  const html = read();
  const m = html.match(/function seen\(ev\)\{[\s\S]*?\n\}/);
  assert.ok(m, 'seen() found');
  assert.ok(!/steps\[currentStep\]\.check/.test(m[0]), 'seen() must not check only steps[currentStep]');
  assert.match(m[0], /forEach|for\s*\(/, 'seen() iterates the steps');
  assert.match(m[0], /\.check\(ev\)/);
  assert.match(html, /var done=\[\]/);
  assert.match(html, /var skipped=\[\]/);
  assert.match(html, /skipped\[/);
  assert.match(html, /'skipped'/);
  const r = html.match(/function resetLab\(\)\{[\s\S]*?\n\}/)[0];
  assert.match(r, /done=\[\]/);
  assert.match(r, /skipped=\[\]/);
});

test('no step is described as locked or as needing an earlier step', () => {
  const html = read();
  assert.ok(!/locked/i.test(html), 'no "locked" in lab page');
  const g = fs.readFileSync(path.join(__dirname, '..', 'src', 'labs', 'misconfig', 'lab-misconfig-guides.js'), 'utf8');
  assert.ok(!/locked|must be done first|do this first|in order/i.test(g));
});

test('solved state: progress reads Solved with found/skipped counts at 100%, and no "Lab solved." toast over the banner', () => {
  const html = read();
  assert.match(html, /'Solved · '/);
  assert.match(html, /skipped'/);
  assert.ok(!/toast\('Lab solved\.'/.test(html), 'banner already says solved');
  assert.match(html, /toast\('Lab restarted\.'/);
});

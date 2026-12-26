'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'src', 'labs', 'soc-wall', 'soc-wall-lab.html');
const read = () => fs.readFileSync(FILE, 'utf8');
const inlineScripts = (html) => [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);

test('soc-wall-lab.html links the shell and loads the engine', () => {
  const html = read();
  assert.match(html, /<link[^>]+href="\.\.\/shared\/lab-shell\.css"/);
  assert.match(html, /<script[^>]+src="soc-wall\.js"/);
  assert.match(html, /<title>SOC Wall Challenge — CyberCompanion<\/title>/);
});

test('soc-wall-lab.html has every element id and function the wall needs', () => {
  const html = read();
  const ids = ['kpiClock', 'kpiScore', 'kpiStreak', 'kpiRps', 'kpiOpen', 'trafficGraph', 'alertQueue',
    'logBody', 'respondPanel', 'pauseBtn', 'summaryPanel'];
  for (const id of ids) assert.match(html, new RegExp('id="' + id + '"'), id);
  for (const fn of ['startShift', 'selectAlert', 'clickLine', 'chooseOption', 'togglePause']) {
    assert.match(html, new RegExp('function ' + fn + '\\s*\\('), fn);
  }
});

test('inline scripts never contain a literal closing script tag', () => {
  const blocks = inlineScripts(read());
  assert.ok(blocks.length >= 1, 'has an inline script');
  for (const b of blocks) assert.ok(!b.includes('</script'), 'inline script body contains </script');
});

test('learner-visible text never goes through innerHTML', () => {
  const js = inlineScripts(read()).join('\n');
  for (const l of js.split('\n').filter((x) => /innerHTML\s*[+]?=/.test(x))) {
    assert.ok(!/line|path|title|why|label|text|proof/i.test(l), 'innerHTML with learner text: ' + l.trim());
  }
});

test('motion respects prefers-reduced-motion', () => {
  assert.match(read(), /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});

test('no font-size below 11px', () => {
  const html = read();
  for (const m of html.matchAll(/font(?:-size)?\s*:[^;}]*?(\d+(?:\.\d+)?)px/g)) {
    assert.ok(parseFloat(m[1]) >= 11, 'small font: ' + m[0]);
  }
});

test('the seed comes from the clock, never Math.random', () => {
  const html = read();
  assert.ok(!/Math\.random/.test(html));
  assert.match(html, /createShift\(\s*seed\s*\)|createShift\(\s*Date\.now/);
  assert.match(html, /Date\.now\(\)/);
});

test('pause stops ticking, and the page caps the time step it passes', () => {
  const html = read();
  assert.match(html, /visibilitychange/);
  assert.match(html, /MAX_DT_MS\s*=\s*1000/);
  assert.match(html, /Math\.min\([^)]*MAX_DT_MS\)/);
  assert.match(html, /if \(!running \|\| paused/);
});

test('the page reads its tuning from the engine and shows the per-alert option order', () => {
  const html = read();
  const js = inlineScripts(html).join('\n');
  assert.match(js, /var LIFETIME_MS = W\.LIFETIME_MS/);
  assert.doesNotMatch(js, /70000/);
  assert.doesNotMatch(js, /\(−40\)/);
  assert.match(js, /W\.MISS_PENALTY/);
  assert.match(js, /a\.optionIds/);
});

test('the learner filters the frozen log themselves; nothing marks the attack', () => {
  const html = read();
  const js = inlineScripts(html).join('\n');
  assert.match(html, /<input id="logFilter" type="search"/);
  assert.match(html, /id="logCount"/);
  assert.match(js, /\$\('logFilter'\)\.addEventListener\('input'/);
  assert.match(js, /pb\.desc/);
  assert.doesNotMatch(html, /\.mine\b|'mine'|Highlighted rows/);
  assert.doesNotMatch(js, /res\.near/);
  assert.doesNotMatch(html, /\.lrow\.bad|status >= 400 \? ' bad'/, 'error lines are not coloured');
});

test('every option explains itself once the alert is resolved', () => {
  const js = inlineScripts(read()).join('\n');
  assert.match(js, /a\.status === 'resolved'\) p\.appendChild\(el\('div', last\.optionId === o\.id \? 'why ok'/);
});

test('scrollable panes use dark thin scrollbars', () => {
  const html = read();
  for (const sel of ['\.col-body', '\.log-body', '\.sheet']) {
    assert.match(html, new RegExp(sel + ' \{ scrollbar-color: [^;]+; scrollbar-width: thin; \}'), sel);
  }
});

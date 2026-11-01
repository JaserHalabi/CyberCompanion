'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'incident-lab.html');
const read = () => fs.readFileSync(FILE, 'utf8');
const inlineScripts = (html) => [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);

test('incident-lab.html exists, links the shell and loads the case file', () => {
  const html = read();
  assert.match(html, /<link[^>]+href="lab-shell\.css"/);
  assert.match(html, /<script[^>]+src="lab-incident\.js"/);
  assert.match(html, /<title>Incident Investigation Challenge — CyberCompanion<\/title>/);
  assert.match(html, /Incident Investigation Challenge/);
});

test('incident-lab.html has every element id and function the console needs', () => {
  const html = read();
  for (const id of ['sourceTabs', 'filterInput', 'logBody', 'stepsContainer', 'successBanner', 'timeline']) {
    assert.match(html, new RegExp('id="' + id + '"'), id);
  }
  assert.match(html, /<input[^>]+id="filterInput"/);
  for (const fn of ['selectSource', 'applyFilter', 'tagLine', 'answerFix', 'resetLab']) {
    assert.match(html, new RegExp('function ' + fn + '\\s*\\('), fn);
  }
});

test('inline scripts never contain a literal closing script tag', () => {
  const blocks = inlineScripts(read());
  assert.ok(blocks.length >= 1, 'has an inline script');
  for (const b of blocks) assert.ok(!b.includes('</script'), 'inline script body contains </script');
});

test('log text and the filter value never go through innerHTML', () => {
  const js = inlineScripts(read()).join('\n');
  const lines = js.split('\n').filter((l) => /innerHTML\s*[+]?=/.test(l));
  assert.ok(lines.length >= 1, 'some static innerHTML exists (guide strings)');
  for (const l of lines) {
    assert.ok(!/\.text\b/.test(l), 'innerHTML with a line .text: ' + l.trim());
    assert.ok(!/\.value\b/.test(l), 'innerHTML with an input value: ' + l.trim());
    assert.ok(!/filterInput|query/.test(l), 'innerHTML with the filter: ' + l.trim());
  }
  assert.match(js, /filterLines\(/, 'filtering goes through IncidentCase.filterLines');
});

test('evidence marks are made by splitting text nodes, not by parsing HTML', () => {
  const html = read();
  assert.match(html, /createTreeWalker\(/);
  assert.match(html, /splitText\(/);
  assert.match(html, /mark\.ev/);
});

test('guide is order-free: done[] / skipped[], suggested step is the first unfinished one', () => {
  const html = read();
  assert.match(html, /var done=\[\]/);
  assert.match(html, /var skipped=\[\]/);
  assert.match(html, /'skipped'/);
  assert.match(html, /stageForLine\(/);
  const r = html.match(/function resetLab\(\)\{[\s\S]*?\n\}/);
  assert.ok(r, 'resetLab found');
  for (const s of [/done=\[\]/, /skipped=\[\]/, /answers=\{\}/, /tags=\{\}/, /filterInput'\)\.value=''/]) assert.match(r[0], s);
});

test('tagging gives a neutral notice for normal and already-used lines', () => {
  const html = read();
  assert.match(html, /Nothing suspicious in this line/);
  assert.match(html, /Already used as evidence/);
});

test('solved state: Solved · N found, M skipped label, no solve toast, timeline from TIMELINE', () => {
  const html = read();
  assert.match(html, /'Solved · '/);
  assert.ok(!/toast\('Lab solved/.test(html));
  assert.match(html, /toast\('Lab restarted\.'/);
  assert.match(html, /TIMELINE/);
});

test('Look for / What you found boxes have no one-side accent stripe', () => {
  const html = read();
  assert.ok(!/\.step-look[^{]*\{[^}]*border-left/.test(html));
  assert.ok(!/\.step-found[^{]*\{[^}]*border-left/.test(html));
  assert.match(html, /Look for/);
  assert.match(html, /What you found/);
});

test('no step is described as locked', () => {
  assert.ok(!/locked/i.test(read()));
});

test('upcoming step titles are real buttons, so keyboard users can open any stage', () => {
  const html = read();
  assert.match(html, /<button type="button" class="step-title step-open"/);
  assert.match(html, /\.step-open:focus-visible/);
});

test('functional text is at least 11px and small pills have room on the sides', () => {
  const html = read();
  const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  for (const m of css.matchAll(/(\d+(?:\.\d+)?)px\s*(?:\/|'|\b)/g)) void m;
  const small = [...css.matchAll(/(?:font:[^;]*?|font-size:\s*)(\d+(?:\.\d+)?)px/g)].filter((m) => parseFloat(m[1]) < 11);
  assert.deepEqual(small.map((m) => m[0]), [], 'font sizes under 11px');
  assert.ok(!/\.log-line \.chip[^{]*\{[^}]*padding: 0 6px/.test(css), 'chip padding');
  assert.match(css, /\.step-skip-tag\s*\{[^}]*11px/);
});

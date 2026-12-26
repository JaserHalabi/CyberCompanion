'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'src', 'labs', 'phishing', 'phishing-lab.html');
const read = () => fs.readFileSync(FILE, 'utf8');
const inlineScripts = (html) => [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
const styles = (html) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');

// Split inline JS into top-level "function name(" chunks so a token can be located inside its function.
function functionChunks(js) {
  const starts = [...js.matchAll(/^function\s+([A-Za-z0-9_$]+)\s*\(/gm)].map((m) => ({ name: m[1], at: m.index }));
  return starts.map((s, i) => ({ name: s.name, text: js.slice(s.at, i + 1 < starts.length ? starts[i + 1].at : js.length) }));
}

test('phishing-lab.html links the shell and loads the engine', () => {
  const html = read();
  assert.match(html, /<link[^>]+href="\.\.\/shared\/lab-shell\.css"/);
  assert.match(html, /<script[^>]+src="phishing\.js"/);
  assert.match(html, /<title>Phishing Inbox Challenge — CyberCompanion<\/title>/);
});

test('phishing-lab.html has every element id and function the inbox needs', () => {
  const html = read();
  const ids = ['scoreVal', 'progressVal', 'queueList', 'tabMessage', 'tabHeaders', 'messageView', 'headersView',
    'linkStatus', 'analystPanel', 'briefLine', 'summaryPanel', 'startBtn'];
  for (const id of ids) assert.match(html, new RegExp('id="' + id + '"'), id);
  for (const fn of ['startInbox', 'selectEmail', 'showTab', 'giveVerdict', 'clickPart', 'chooseOption', 'showSummary']) {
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
    assert.ok(!/text|subject|note|why|label|value|name|href|explanation/i.test(l), 'innerHTML with learner text: ' + l.trim());
  }
});

test('the seed comes from the clock, never Math.random', () => {
  const html = read();
  assert.ok(!/Math\.random/.test(html));
  assert.match(html, /createInbox\(/);
  assert.match(html, /Date\.now\(\)/);
});

test('links never navigate', () => {
  const html = read();
  const js = inlineScripts(html).join('\n');
  assert.ok(!/createElement\('a'\)/.test(js) || /preventDefault/.test(js));
  assert.doesNotMatch(html, /<a\s[^>]*href/i);
  assert.doesNotMatch(js, /window\.open/);
  assert.doesNotMatch(js, /location\.href\s*=/);
});

test('nothing marks the answer before an email is closed', () => {
  const html = read();
  const js = inlineScripts(html).join('\n');
  const hits = functionChunks(js).filter((c) => /tells/.test(c.text));
  assert.ok(hits.length >= 1, 'the closed view reads the explanations');
  for (const c of hits) assert.match(c.name, /Closed|Summary/, 'tells used outside the closed state in ' + c.name);
  assert.doesNotMatch(js.split(/^function\s/m)[0], /tells/, 'tells at top level');
  assert.doesNotMatch(styles(html), /\.part\.(tell|bad)|\.bad\b|class.*tell/);
  assert.doesNotMatch(js, /\.kind\b[^;\n]*(className|classList|style)/, 'kind must not drive styling');
});

test('every part is focusable and carries data-part', () => {
  const js = inlineScripts(read()).join('\n');
  assert.match(js, /data-part/);
  assert.match(js, /tabindex/);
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

test('scrollable panes use dark thin scrollbars', () => {
  const html = read();
  for (const sel of ['\\.col-body', '\\.sheet']) {
    assert.match(html, new RegExp(sel + ' \\{ scrollbar-color: [^;]+; scrollbar-width: thin; \\}'), sel);
  }
});

test('re-rendering restores keyboard focus', () => {
  const js = inlineScripts(read()).join('\n');
  assert.match(js, /function focusTarget\s*\(/);
  assert.match(js, /function restoreFocus\s*\(/);
  assert.match(js, /if \(t\) t\.focus\(\)/);
  for (const fn of ['afterAction', 'selectEmail']) {
    const c = functionChunks(js).find((x) => x.name === fn);
    assert.match(c.text, /focusTarget\(\)/, fn + ' captures focus');
    assert.match(c.text, /restoreFocus\(/, fn + ' restores focus');
  }
});


test('every link part looks like a link, tried parts look the same, and long targets fit', () => {
  const html = read();
  const css = styles(html);
  assert.match(css, /\.msg-body \.part\.link \{[^}]*text-decoration: underline/);
  assert.match(css, /\.part\.checked \{[^}]*dashed/);
  assert.match(css, /\.link-status \{[^}]*overflow-wrap: anywhere/);
  const js = inlineScripts(html).join('\n');
  assert.match(js, /href !== undefined \? ' link'/);
  assert.match(js, /e\.tried\.indexOf\(partId\)/);
  const render = functionChunks(js).find((c) => c.name === 'renderMessage');
  assert.match(render.text, /writeLinkStatus\(''\)/, 'a re-render clears the stale link status');
  assert.match(js, /\.title = href/);
});

test('the summary says what went wrong and lets the learner browse the emails', () => {
  const html = read();
  const js = inlineScripts(html).join('\n');
  for (const text of ['Missed: you marked it Safe', 'False positive: you marked it Phishing', 'ordinary part', 'wrong response']) {
    assert.ok(js.includes(text), text);
  }
  assert.match(js, /mistakeLines\(it\)/);
  assert.match(js, /mistakeLines\(item\)/);
  assert.match(html, /id="summaryBtn"/);
  assert.match(js, /'Review emails'/);
  assert.match(html, /click a part of the email that gives it away/);
  assert.doesNotMatch(html, /click the one part/);
});

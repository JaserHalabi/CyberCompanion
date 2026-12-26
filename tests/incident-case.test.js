'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/labs/incident/lab-incident.js');

const byId = {};
C.SOURCES.forEach((s) => { byId[s.id] = s; });
const allLines = C.SOURCES.reduce((a, s) => a.concat(s.lines), []);
const lineText = {};
allLines.forEach((l) => { lineText[l.id] = l.text; });

test('three sources with expected sizes', () => {
  assert.deepEqual(C.SOURCES.map((s) => s.id), ['access', 'auth', 'capture']);
  assert.ok(Math.abs(byId.access.lines.length - 120) <= 10);
  assert.ok(Math.abs(byId.auth.lines.length - 60) <= 10);
  assert.ok(Math.abs(byId.capture.lines.length - 40) <= 10);
  C.SOURCES.forEach((s) => assert.ok(s.name));
});

test('constants are fictional and in range', () => {
  assert.equal(C.COMPANY, 'Pinecrest Couriers');
  assert.equal(C.HOST, 'portal.pinecrest-couriers.local');
  assert.match(C.ATTACKER_IP, /^203\.0\.113\.\d{1,3}$/);
  assert.ok(C.banner.title && C.banner.text);
});

test('line ids are unique', () => {
  const ids = allLines.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
  ids.forEach((id) => assert.match(id, /^[acu]-\d{3}$|^[a-z]+-\d{3}$/));
});

test('every line looks like its real format', () => {
  const apache = /^\d+\.\d+\.\d+\.\d+ - \S+ \[31\/Oct\/2026:\d\d:\d\d:\d\d \+0000\] "[A-Z]+ \S+ HTTP\/1\.1" \d{3} \d+ "[^"]*" "[^"]*"$/;
  const sshd = /^Oct 31 \d\d:\d\d:\d\d web01 [A-Za-z]+(\(\w+\))?\[\d+\]: .+$/;
  const cap = /^\d\d:\d\d:\d\d\.\d{3}\s+\S+ \u2192 \S+\s+\w+\s+.+$/;
  byId.access.lines.forEach((l) => assert.match(l.text, apache, l.text));
  byId.auth.lines.forEach((l) => assert.match(l.text, sshd, l.text));
  byId.capture.lines.forEach((l) => assert.match(l.text, cap, l.text));
});

test('lines are in time order within each source', () => {
  const t = (s, l) => {
    const m = s === 'access' ? l.text.match(/:(\d\d:\d\d:\d\d) \+0000/) : s === 'auth' ? l.text.match(/^Oct 31 (\d\d:\d\d:\d\d)/) : l.text.match(/^(\d\d:\d\d:\d\d)/);
    return m[1];
  };
  C.SOURCES.forEach((s) => {
    const ts = s.lines.map((l) => t(s.id, l));
    assert.deepEqual(ts, ts.slice().sort());
  });
});

test('stages: five, with required fields', () => {
  assert.deepEqual(C.STAGES.map((s) => s.id), ['recon', 'sqli', 'xss', 'misconfig', 'bruteforce']);
  C.STAGES.forEach((s) => {
    ['module', 'title', 'desc', 'look', 'hint', 'found', 'why'].forEach((k) => assert.ok(typeof s[k] === 'string' && s[k], s.id + '.' + k));
    assert.ok(s.evidence.length >= 1);
    assert.ok(s.marks.length >= 1);
  });
});

test('evidence ids exist, map to exactly one stage', () => {
  const seen = {};
  C.STAGES.forEach((s) => s.evidence.forEach((id) => {
    assert.ok(lineText[id], id + ' exists');
    assert.equal(seen[id], undefined, id + ' in two stages');
    seen[id] = s.id;
    assert.equal(C.stageForLine(id), s.id);
  }));
  allLines.forEach((l) => { if (!seen[l.id]) assert.equal(C.stageForLine(l.id), null); });
  assert.equal(C.stageForLine('nope'), null);
  assert.equal(C.stageForLine(undefined), null);
  assert.ok(allLines.length - Object.keys(seen).length > allLines.length / 2, 'normal lines dominate');
  ['access', 'auth', 'capture'].forEach((sid) => {
    const n = byId[sid].lines.filter((l) => !seen[l.id]).length;
    assert.ok(n > byId[sid].lines.length * 0.6, sid + ' mostly normal');
  });
});

test('marks appear in every evidence line of the stage', () => {
  C.STAGES.forEach((s) => s.evidence.forEach((id) => s.marks.forEach((m) => {
    assert.ok(lineText[id].includes(m), s.id + ' ' + id + ' missing ' + m);
  })));
});

test('look never gives away the line or the attacker IP', () => {
  C.STAGES.concat([C.CONTAIN]).forEach((s) => {
    assert.ok(!s.look.includes(C.ATTACKER_IP), s.id);
    allLines.forEach((l) => assert.ok(!s.look.includes(l.text), s.id));
  });
});

test('filterLines is a safe case-insensitive substring match', () => {
  const lines = byId.access.lines;
  assert.equal(C.filterLines(lines, '').length, lines.length);
  assert.equal(C.filterLines(lines, undefined).length, lines.length);
  ['([', '*', '(', '[', '\\', '.*', 'x'.repeat(10000)].forEach((q) => {
    assert.doesNotThrow(() => C.filterLines(lines, q));
  });
  assert.equal(C.filterLines(lines, '*').length, 0);
  const a = C.filterLines(lines, 'nmap').length;
  assert.ok(a > 0);
  assert.equal(C.filterLines(lines, 'NMAP').length, a);
  assert.equal(C.filterLines(lines, 'NmAp').length, a);
});

test('recon: attacker only, many distinct 404 paths in a short window', () => {
  const s = C.STAGES.find((x) => x.id === 'recon');
  s.evidence.forEach((id) => assert.ok(lineText[id].includes(C.ATTACKER_IP)));
  const acc = s.evidence.filter((id) => byId.access.lines.some((l) => l.id === id)).map((id) => lineText[id]);
  const paths = new Set();
  const secs = [];
  acc.forEach((t) => {
    const m = t.match(/\d\d\/Oct\/2026:(\d\d):(\d\d):(\d\d) \+0000\] "[A-Z]+ (\S+) HTTP\/1\.1" (\d{3})/);
    if (m[5] === '404') paths.add(m[4]);
    secs.push(+m[1] * 3600 + +m[2] * 60 + +m[3]);
  });
  assert.ok(paths.size >= 8, 'distinct 404 paths: ' + paths.size);
  assert.ok(Math.max.apply(null, secs) - Math.min.apply(null, secs) <= 10);
});

test('bruteforce: many failures and the one Accepted password from the attacker', () => {
  const s = C.STAGES.find((x) => x.id === 'bruteforce');
  const texts = s.evidence.map((id) => lineText[id]);
  const acc = texts.filter((t) => t.includes('Accepted password') && t.includes(C.ATTACKER_IP));
  assert.equal(acc.length, 1);
  assert.ok(texts.filter((t) => t.includes('Failed password')).length >= 10);
  const accAll = byId.auth.lines.filter((l) => l.text.includes('Accepted password') && l.text.includes(C.ATTACKER_IP));
  assert.equal(accAll.length, 1);
});

test('containment questions are well formed, one per stage', () => {
  const c = C.CONTAIN;
  assert.equal(c.id, 'contain');
  assert.equal(c.module, 'All modules');
  assert.equal(c.questions.length, 5);
  c.questions.forEach((q) => {
    assert.ok(q.id && q.prompt);
    assert.ok(q.options.length >= 3);
    assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
    assert.equal(q.explain.length, q.options.length);
    q.explain.forEach((e) => assert.ok(e));
  });
  assert.equal(new Set(c.questions.map((q) => q.id)).size, 5);
  const answers = c.questions.map((q) => q.answer);
  assert.ok(new Set(answers).size > 1, 'answers not all the same position');
});

test('timeline is time-sorted and covers all stages', () => {
  const ts = C.TIMELINE.map((e) => e.time);
  assert.deepEqual(ts, ts.slice().sort());
  assert.deepEqual(C.TIMELINE.map((e) => e.stageId).sort(), C.STAGES.map((s) => s.id).sort());
  C.TIMELINE.forEach((e) => assert.ok(e.text));
});

test('the misconfig stage hint filter matches only the misconfig evidence', () => {
  const st = C.STAGES.find((s) => s.id === 'misconfig');
  const m = st.hint.match(/Filter for (\S+?),/);
  assert.ok(m, 'hint names a filter term');
  const hits = C.filterLines(allLines, m[1]).map((l) => l.id);
  assert.ok(hits.length > 0);
  hits.forEach((id) => assert.ok(st.evidence.includes(id), id + ' is not misconfig evidence'));
});

test('containment answers cannot be guessed by length or position', () => {
  const qs = C.CONTAIN.questions;
  const notLongest = qs.filter((q) => {
    const max = Math.max(...q.options.map((o) => o.length));
    return q.options[q.answer].length < max;
  });
  assert.ok(notLongest.length >= 3, 'correct option is not the longest in at least 3 questions');
  assert.ok(new Set(qs.map((q) => q.answer)).size > 1, 'answer indexes vary');
  qs.forEach((q) => assert.equal(q.explain.length, q.options.length));
});

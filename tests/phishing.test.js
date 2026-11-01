'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../phishing.js');

const SEEDS_25 = Array.from({ length: 25 }, (_, i) => i + 1);
const SEEDS_10 = SEEDS_25.slice(0, 10);

function partIds(e) {
  return ['sender', ...e.headers.map((h) => h.id), ...e.body.map((b) => b.id), ...e.attachments.map((a) => a.id)];
}
function rightOption(e) {
  if (e.kind === 'safe') return 'release';
  return { none: 'purge', password: 'purge-reset', attachment: 'purge-isolate' }[e.situation];
}
function byId(inbox, id) { return inbox.emails.find((e) => e.id === id); }
function firstPhish(inbox) { return inbox.emails.find((e) => e.kind === 'phish'); }
function firstSafe(inbox) { return inbox.emails.find((e) => e.kind === 'safe'); }

// Plays the whole inbox. mode: 'perfect' | 'phish' | 'safe' (blind players).
function play(inbox, mode) {
  for (const e of inbox.emails) {
    if (mode === 'perfect') {
      P.verdict(inbox, e.id, e.kind);
      if (e.kind === 'phish') P.pointAt(inbox, e.id, Object.keys(e.tells)[0]);
      P.respond(inbox, e.id, rightOption(e));
    } else {
      P.verdict(inbox, e.id, mode);
      if (e.status === 'evidence') {
        for (const pid of partIds(e)) {
          if (P.pointAt(inbox, e.id, pid).kind === 'tell') break;
        }
      }
      for (const oid of e.optionIds) {
        if (P.respond(inbox, e.id, oid).kind === 'correct') break;
      }
    }
  }
}

test('createInbox is deterministic per seed', () => {
  assert.deepEqual(P.createInbox(7).emails, P.createInbox(7).emails);
  assert.notDeepEqual(P.createInbox(1).emails, P.createInbox(2).emails);
});

test('every inbox has 12 emails, 8 phish and 4 safe, and all three situations', () => {
  for (const seed of SEEDS_25) {
    const inbox = P.createInbox(seed);
    assert.equal(inbox.emails.length, 12);
    assert.equal(inbox.emails.filter((e) => e.kind === 'phish').length, 8);
    assert.equal(inbox.emails.filter((e) => e.kind === 'safe').length, 4);
    const sits = new Set(inbox.emails.filter((e) => e.kind === 'phish').map((e) => e.situation));
    for (const s of ['none', 'password', 'attachment']) assert.ok(sits.has(s), `seed ${seed} lacks ${s}`);
    assert.deepEqual(inbox.emails.map((e) => e.id), Array.from({ length: 12 }, (_, i) => 'm' + (i + 1)));
    assert.equal(inbox.score, 0);
    assert.equal(inbox.startedAt, null);
  }
});

test('the template pool is big enough and every phish template has a tell', () => {
  assert.ok(P.TEMPLATES.length >= 20);
  assert.ok(P.TEMPLATES.filter((t) => t.kind === 'phish').length >= 14);
  assert.ok(P.TEMPLATES.filter((t) => t.kind === 'safe').length >= 6);
  const seen = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    for (const e of P.createInbox(seed).emails) {
      seen.add(e.templateId);
      const ids = new Set(partIds(e));
      if (e.kind === 'phish') assert.ok(Object.keys(e.tells).length >= 1, e.templateId);
      else assert.equal(Object.keys(e.tells).length, 0);
      for (const t of Object.keys(e.tells)) assert.ok(ids.has(t), `${e.templateId}: tell ${t} is not a part`);
    }
  }
  assert.equal(seen.size, P.TEMPLATES.length, 'every template turns up in some inbox');
});

test('situations fit their template', () => {
  for (const seed of SEEDS_25) {
    for (const e of P.createInbox(seed).emails) {
      if (e.situation === 'password') assert.ok(e.body.some((b) => b.kind === 'link'), e.templateId);
      if (e.situation === 'attachment') assert.ok(e.attachments.length >= 1, e.templateId);
      assert.equal(e.kind === 'safe', e.situation === 'odd');
    }
  }
});

test('all domains and IPs are fictional', () => {
  const okIp = (ip) => /^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$/.test(ip) || /^10\.\d+\.\d+\.\d+$/.test(ip);
  const hostOk = (h) => /\.(example|local)$/.test(h);
  for (const seed of SEEDS_25) {
    for (const e of P.createInbox(seed).emails) {
      const texts = [e.sender.address, e.reporter.address, ...e.headers.map((h) => h.value),
        ...e.body.filter((b) => b.href).map((b) => b.href)];
      for (const t of texts) {
        for (const m of t.matchAll(/[\w.+-]+@([\w.-]+\w)/g)) assert.ok(hostOk(m[1]), `${e.templateId}: ${m[1]}`);
        for (const m of t.matchAll(/https?:\/\/([^/\s:?#]+)/g)) assert.ok(hostOk(m[1]), `${e.templateId}: ${m[1]}`);
      }
      for (const h of e.headers) {
        for (const m of h.value.matchAll(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/g)) assert.ok(okIp(m[1]), `${e.templateId}: ${m[1]}`);
        for (const m of h.value.matchAll(/\bfrom ([\w.-]+)/g)) assert.ok(hostOk(m[1]), `${e.templateId}: ${m[1]}`);
        for (const m of h.value.matchAll(/\bby ([\w.-]+)/g)) assert.ok(hostOk(m[1]), `${e.templateId}: ${m[1]}`);
      }
      assert.ok(e.reporter.address.endsWith('@' + P.DOMAIN));
    }
  }
});

test('part ids are unique within an email and options are shuffled', () => {
  const rightIdx = new Set();
  for (const seed of SEEDS_25) {
    for (const e of P.createInbox(seed).emails) {
      const ids = partIds(e);
      assert.equal(new Set(ids).size, ids.length, e.templateId);
      const sorted = e.optionIds.slice().sort();
      if (e.kind === 'phish') assert.deepEqual(sorted, ['delete-one', 'purge', 'purge-isolate', 'purge-reset']);
      else assert.deepEqual(sorted, ['block', 'release', 'reset']);
      if (e.kind === 'phish') rightIdx.add(e.optionIds.indexOf(rightOption(e)));
      assert.deepEqual(P.options(e).map((o) => o.id), e.optionIds);
      for (const o of P.options(e)) assert.ok(o.label && !('why' in o));
    }
  }
  assert.ok(rightIdx.size > 1, 'right option moves around');
});

test('the happy path scores and closes', () => {
  const inbox = P.createInbox(3);
  const e = firstPhish(inbox);
  assert.deepEqual(
    { kind: 'right', delta: 30 },
    (({ kind, delta }) => ({ kind, delta }))(P.verdict(inbox, e.id, 'phish')));
  assert.equal(e.status, 'evidence');
  const tell = Object.keys(e.tells)[0];
  const r = P.pointAt(inbox, e.id, tell);
  assert.equal(r.kind, 'tell');
  assert.equal(r.delta, 20);
  assert.equal(e.tellFound, tell);
  assert.equal(e.status, 'respond');
  const c = P.respond(inbox, e.id, rightOption(e));
  assert.equal(c.kind, 'correct');
  assert.equal(c.delta, 50);
  assert.ok(c.why);
  assert.equal(e.status, 'closed');
  assert.equal(inbox.score, 100);

  const s = firstSafe(inbox);
  assert.equal(P.verdict(inbox, s.id, 'safe').delta, 30);
  assert.equal(s.status, 'respond');
  assert.equal(P.respond(inbox, s.id, 'release').delta, 50);
  assert.equal(s.status, 'closed');
  assert.equal(inbox.score, 180);
});

test('wrong verdicts still teach the rest', () => {
  const inbox = P.createInbox(4);
  const p = firstPhish(inbox);
  const r = P.verdict(inbox, p.id, 'safe');
  assert.equal(r.kind, 'wrong');
  assert.equal(r.delta, -30);
  assert.ok(r.why);
  assert.equal(p.status, 'evidence');
  assert.equal(p.wrongVerdict, true);
  const s = firstSafe(inbox);
  const r2 = P.verdict(inbox, s.id, 'phish');
  assert.equal(r2.kind, 'wrong');
  assert.equal(r2.delta, -30);
  assert.ok(r2.why);
  assert.equal(s.status, 'respond');
  assert.equal(inbox.score, -60);
});

test('false alarms, retries and out-of-order calls', () => {
  const inbox = P.createInbox(5);
  const e = firstPhish(inbox);
  const notTell = partIds(e).find((id) => !e.tells[id]);
  const tell = Object.keys(e.tells)[0];
  let r = P.pointAt(inbox, e.id, tell);
  assert.deepEqual([r.kind, r.delta], ['not-ready', 0]);
  r = P.respond(inbox, e.id, 'purge');
  assert.deepEqual([r.kind, r.delta], ['not-ready', 0]);
  P.verdict(inbox, e.id, 'phish');
  r = P.verdict(inbox, e.id, 'phish');
  assert.deepEqual([r.kind, r.delta], ['not-ready', 0]);
  r = P.respond(inbox, e.id, 'purge');
  assert.deepEqual([r.kind, r.delta], ['not-ready', 0]);
  r = P.pointAt(inbox, e.id, 'no-such-part');
  assert.deepEqual([r.kind, r.delta], ['unknown', 0]);
  r = P.pointAt(inbox, e.id, notTell);
  assert.deepEqual([r.kind, r.delta], ['false-alarm', -10]);
  assert.equal(e.falseAlarms, 1);
  P.pointAt(inbox, e.id, tell);
  r = P.pointAt(inbox, e.id, tell);
  assert.deepEqual([r.kind, r.delta], ['already', 0]);
  const wrong = e.optionIds.find((o) => o !== rightOption(e));
  r = P.respond(inbox, e.id, wrong);
  assert.deepEqual([r.kind, r.delta], ['wrong', -15]);
  assert.ok(r.why);
  assert.equal(e.wrongResponses, 1);
  assert.equal(e.status, 'respond');
  r = P.respond(inbox, e.id, 'nonsense');
  assert.deepEqual([r.kind, r.delta], ['unknown', 0]);
  P.respond(inbox, e.id, rightOption(e));
  assert.equal(e.status, 'closed');
  for (const r2 of [P.verdict(inbox, e.id, 'phish'), P.pointAt(inbox, e.id, tell), P.respond(inbox, e.id, 'purge')]) {
    assert.deepEqual([r2.kind, r2.delta], ['closed', 0]);
  }
  // unknown email ids
  assert.equal(P.verdict(inbox, 'm99', 'phish').kind, 'closed');
  assert.equal(P.respond(inbox, 'm99', 'purge').kind, 'closed');
  assert.equal(P.pointAt(inbox, 'm99', 'sender').kind, 'unknown');
  // safe emails never have an evidence step: not-ready before the verdict, already after it
  inbox.score = 0;
  const s = firstSafe(inbox);
  assert.equal(P.pointAt(inbox, s.id, 'sender').kind, 'not-ready');
  P.verdict(inbox, s.id, 'safe');
  assert.deepEqual([P.pointAt(inbox, s.id, 'sender').kind, P.pointAt(inbox, s.id, 'sender').delta], ['already', 0]);
  assert.equal(inbox.score, 30);
});

test('a perfect run grades A and blind play grades D or F', () => {
  for (const seed of SEEDS_10) {
    const inbox = P.createInbox(seed);
    play(inbox, 'perfect');
    const s = P.summary(inbox);
    assert.equal(s.accuracy, 1);
    assert.equal(s.grade, 'A');
    assert.equal(s.clean, 12);
    assert.equal(s.total, 12);
    assert.equal(s.score, 8 * 100 + 4 * 80);
  }
  for (const mode of ['phish', 'safe']) {
    for (let seed = 1; seed <= 2000; seed++) {
      const inbox = P.createInbox(seed);
      play(inbox, mode);
      for (const e of inbox.emails) assert.equal(e.status, 'closed');
      const s = P.summary(inbox);
      assert.ok(['D', 'F'].includes(s.grade), `${mode} seed ${seed}: ${s.grade} (${s.accuracy.toFixed(2)})`);
    }
  }
});

test('grade boundaries', () => {
  assert.deepEqual(P.GRADES, [[0.9, 'A'], [0.75, 'B'], [0.55, 'C'], [0.35, 'D']]);
});

test('summary lists tells and the right fix for every email', () => {
  const inbox = P.createInbox(9);
  play(inbox, 'perfect');
  const s = P.summary(inbox, 123456);
  assert.equal(s.elapsedMs, 123456);
  assert.equal(s.items.length, 12);
  assert.deepEqual(s.items.map((i) => i.id), inbox.emails.map((e) => e.id));
  for (const it of s.items) {
    assert.ok(it.rightOptionLabel);
    assert.ok(it.rightWhy);
    assert.equal(it.credit, 1);
    if (it.kind === 'phish') {
      assert.ok(it.tells.length >= 1);
      for (const t of it.tells) { assert.ok(t.label); assert.ok(t.explanation); assert.ok(t.partId); }
    } else assert.equal(it.tells.length, 0);
  }
});

test('mistakes cost accuracy credit and show up in the summary', () => {
  const inbox = P.createInbox(2);
  const phish = inbox.emails.filter((e) => e.kind === 'phish');
  const p = phish[0];
  P.verdict(inbox, p.id, 'phish');
  P.pointAt(inbox, p.id, partIds(p).find((id) => !p.tells[id]));
  P.pointAt(inbox, p.id, Object.keys(p.tells)[0]);
  P.respond(inbox, p.id, p.optionIds.find((o) => o !== rightOption(p)));
  let it = P.summary(inbox).items.find((i) => i.id === p.id);
  assert.equal(it.wrongVerdict, false);
  assert.equal(it.falseAlarms, 1);
  assert.equal(it.wrongResponses, 1);
  assert.equal(it.credit, 0); // 1 - 0.4 - 0.9, floored at 0
  const q = phish[1];
  P.verdict(inbox, q.id, 'safe');
  it = P.summary(inbox).items.find((i) => i.id === q.id);
  assert.equal(it.wrongVerdict, true);
  assert.equal(it.credit, 0.5);
  P.pointAt(inbox, q.id, partIds(q).find((id) => !q.tells[id]));
  assert.ok(Math.abs(P.summary(inbox).items.find((i) => i.id === q.id).credit - 0.1) < 1e-9);
});

// ---- fairness: nothing suspicious hides outside the listed tells ----
const AUTH_PART = 'h-auth';
function authOf(e) { return e.headers.find((h) => h.id === AUTH_PART).value; }

test('safe emails check out completely', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 100; seed++) {
    for (const e of P.createInbox(seed).emails.filter((x) => x.kind === 'safe')) {
      seen.add(e.templateId);
      const a = authOf(e);
      assert.match(a, /spf=pass/); assert.match(a, /dkim=pass/); assert.match(a, /dmarc=pass/);
      for (const b of e.body.filter((x) => x.kind === 'link')) {
        const m = b.text.match(/^https?:\/\/([^/\s]+)/);
        if (m) assert.equal(new URL(b.href).host, m[1], `${e.templateId} link text vs href`);
      }
      for (const at of e.attachments) assert.ok(/\.(pdf|xlsx|docx)$/.test(at.name) && !/\.\w+\.\w+$/.test(at.name), at.name);
      const home = e.sender.address.split('@')[1];
      // the return path is on the same domain as the From address
      const rp = e.headers.find((x) => x.id === 'h-return-path').value;
      assert.equal(rp.replace(/[<>]/g, '').split('@')[1], home, `${e.templateId}: return path domain`);
      // no Reply-To that differs from From
      const rt = e.headers.find((x) => x.id === 'h-reply-to');
      if (rt) assert.equal(rt.value.replace(/[<>]/g, ''), e.sender.address, `${e.templateId}: reply-to`);
      // a display name that claims Tidewater must come from the Tidewater domain
      if (/tidewater/i.test(e.sender.name)) assert.equal(home, P.DOMAIN, `${e.templateId}: display name vs domain`);
      // every outside domain in the sender, headers and links is a plain .example, with no look-alike of Tidewater
      assert.ok(!/tidewat+er-outfi?tters\.example|tidewatter/.test(JSON.stringify(e)), e.templateId);
    }
  }
  assert.ok(seen.size >= 6);
});

test('phish templates list every part that carries their giveaway', () => {
  const byT = new Map();
  for (let seed = 1; seed <= 200; seed++) for (const e of P.createInbox(seed).emails) if (e.kind === 'phish') byT.set(e.templateId, e);
  for (const [tid, e] of byT) {
    const tpl = P.TEMPLATES.find((t) => t.id === tid);
    // any part mentioning a look-alike string is a tell
    for (const bad of tpl.bad || []) {
      const texts = {
        sender: e.sender.name + ' ' + e.sender.address,
        ...Object.fromEntries(e.headers.map((h) => [h.id, h.value])),
        ...Object.fromEntries(e.body.map((b) => [b.id, (b.text || '') + ' ' + (b.href || '')]))
      };
      for (const [pid, text] of Object.entries(texts)) {
        if (text.includes(bad)) assert.ok(e.tells[pid], `${tid}: ${pid} mentions ${bad} but is not a tell`);
      }
    }
    // auth line is a tell exactly when something does not pass
    const a = authOf(e);
    const allPass = /spf=pass/.test(a) && /dkim=pass/.test(a) && /dmarc=pass/.test(a);
    const namesBad = (tpl.bad || []).some((b) => a.includes(b));
    assert.equal(!!e.tells[AUTH_PART], !allPass || namesBad, `${tid}: auth line vs tell`);
    // generic rule: an outside domain that a tell part points at (for links, the real target) must be a tell wherever it
    // appears, apart from the Authentication-Results line, which has its own rule above
    const outside = (s) => [...s.matchAll(/[a-z0-9.-]+\.(?:example|local)\b/g)]
      .map((m) => m[0].split('.').slice(-2).join('.')).filter((d) => d !== P.DOMAIN);
    const partsText = [
      ['sender', e.sender.name + ' ' + e.sender.address, null],
      ...e.headers.map((h) => [h.id, h.value, null]),
      ...e.body.map((b) => [b.id, b.href ? b.href : b.text, b.kind]),
      ...e.attachments.map((x) => [x.id, x.name, null])
    ].filter(([pid]) => pid !== AUTH_PART);
    const tellDomains = new Set();
    for (const [pid, text] of partsText) if (e.tells[pid]) outside(text).forEach((d) => tellDomains.add(d));
    for (const [pid, text] of partsText) {
      for (const d of outside(text)) {
        if (tellDomains.has(d)) assert.ok(e.tells[pid], `${tid}: ${pid} shares tell domain ${d} but is not a tell`);
      }
    }
    // a Reply-To is only present when it is a tell
    const rt = e.headers.find((h) => h.id === 'h-reply-to');
    if (rt) assert.ok(e.tells['h-reply-to'], `${tid}: reply-to not a tell`);
    // attachments are tells; so are links that do not match their text
    for (const at of e.attachments) assert.ok(e.tells[at.id], `${tid}: attachment ${at.id}`);
    for (const b of e.body.filter((x) => x.kind === 'link')) {
      const m = b.text.match(/^https?:\/\/([^/\s]+)/);
      if (m && new URL(b.href).host !== m[1]) assert.ok(e.tells[b.id], `${tid}: mismatched link ${b.id}`);
    }
  }
});

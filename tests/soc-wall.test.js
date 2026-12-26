'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../src/labs/soc-wall/soc-wall.js');

function runAll(shift, step) {
  const events = [];
  while (!shift.ended) events.push(...W.tick(shift, step || 1000));
  return events;
}
function lineOf(shift, id) { return shift.lines.find((l) => l.id === id); }
function correctId(type) { return W.PLAYBOOK[type].options.find((o) => o.correct).id; }
function wrongIds(type) { return W.PLAYBOOK[type].options.filter((o) => !o.correct).map((o) => o.id); }

// Ticks 100 ms at a time until the first alert's proof line is on screen.
function toFirstProof(shift) {
  let guard = 0;
  while (guard++ < 5000) {
    W.tick(shift, 100);
    const a = shift.alerts[0];
    if (a && lineOf(shift, a.proofLineId)) return a;
  }
  throw new Error('no proof line appeared');
}

// A learner who proves and fixes every alert the moment its proof line appears.
function playPerfect(shift) {
  while (!shift.ended) {
    W.tick(shift, 100);
    shift.alerts.forEach((a) => {
      if (a.status === 'open' && lineOf(shift, a.proofLineId)) {
        W.proveLine(shift, a.id, a.proofLineId);
        W.respond(shift, a.id, correctId(a.type));
      }
    });
  }
}

test('constants', () => {
  assert.equal(W.SHIFT_MS, 300000);
  assert.equal(W.COMPANY, 'Tidewater Outfitters');
  assert.equal(W.HOST, 'shop.tidewater-outfitters.local');
  assert.deepEqual(W.ATTACK_TYPES, ['sqli', 'xss', 'brute', 'path', 'cmdi', 'idor', 'ssrf']);
  assert.deepEqual(Object.keys(W.PLAYBOOK).sort(), [...W.ATTACK_TYPES].sort());
});

test('determinism: same seed same shift, different seed different attack order', () => {
  const a = W.createShift(7); const b = W.createShift(7); const c = W.createShift(8);
  runAll(a, 1000); runAll(b, 250); runAll(c, 1000);
  assert.deepEqual(a.lines, b.lines);
  assert.deepEqual(a.alerts, b.alerts);
  const order = (s) => s.alerts.map((x) => x.type).join(',');
  assert.notEqual(order(a), order(c));
});

test('coverage: every attack type spawns, shift ends exactly once at SHIFT_MS', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = W.createShift(seed);
    const events = runAll(s, 1000);
    const types = new Set(s.alerts.map((x) => x.type));
    W.ATTACK_TYPES.forEach((t) => assert.ok(types.has(t), 'seed ' + seed + ' missing ' + t));
    assert.ok(s.alerts.length >= 7 && s.alerts.length <= 9, 'alerts ' + s.alerts.length);
    assert.equal(s.elapsed, W.SHIFT_MS);
    assert.equal(events.filter((e) => e.type === 'end').length, 1);
    s.alerts.forEach((a) => assert.ok(a.spawnedAt >= 15000 && a.spawnedAt <= 270000));
  }
});

test('addresses and paths give nothing away', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = W.createShift(seed);
    runAll(s, 1000);
    s.lines.forEach((l) => {
      if (l.alertId) assert.match(l.ip, /^(198\.51\.100|203\.0\.113)\.\d+$/);
      else assert.match(l.ip, /^10\./);
      assert.notEqual(l.ip, '13.37.13.37');
      assert.doesNotMatch(l.path, /attack|malicious|belongs to|hacker|evil/i);
    });
  }
});

test('normal traffic is busy and not every non-200 is an attack', () => {
  const s = W.createShift(3);
  runAll(s, 1000);
  const normal = s.lines.filter((l) => !l.alertId);
  assert.ok(normal.length / 300 >= 3 && normal.length / 300 <= 6, 'rate ' + normal.length / 300);
  assert.ok(normal.some((l) => l.status === 404));
  assert.ok(normal.some((l) => l.status === 401));
});

test('bursts: 3+ lines, exactly one proof, brute force ends on a 200', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = W.createShift(seed);
    runAll(s, 1000);
    s.alerts.forEach((a) => {
      assert.ok(a.lineIds.length >= 3);
      assert.ok(a.lineIds.includes(a.proofLineId));
      const lines = a.lineIds.map((id) => lineOf(s, id));
      lines.forEach((l) => assert.equal(l.alertId, a.id));
      assert.equal(lines.filter((l) => l.proof).length, 1);
      assert.equal(lineOf(s, a.proofLineId).proof, true);
      if (a.type === 'brute') {
        const last = lines[lines.length - 1];
        assert.equal(last.id, a.proofLineId);
        assert.equal(last.status, 200);
        const fails = lines.slice(0, -1);
        assert.ok(fails.length >= 5);
        fails.forEach((l) => { assert.equal(l.status, 401); assert.equal(l.path, '/login'); assert.equal(l.ip, last.ip); });
      }
    });
  }
});

test('playbook: 3-4 options, one correct (never a block), every option explains itself', () => {
  W.ATTACK_TYPES.forEach((t) => {
    const p = W.PLAYBOOK[t];
    assert.ok(p.title);
    assert.ok(p.desc && p.desc.length > 30, t + ' has a description');
    assert.ok(['low', 'medium', 'high'].includes(p.severity));
    assert.ok(p.options.length >= 3 && p.options.length <= 4);
    assert.equal(p.options.filter((o) => o.correct).length, 1);
    assert.equal(new Set(p.options.map((o) => o.id)).size, p.options.length);
    p.options.forEach((o) => assert.ok(o.label && o.why));
    assert.doesNotMatch(p.options.find((o) => o.correct).label, /^block/i);
  });
});

test('proving a line', () => {
  const s = W.createShift(2);
  const a = toFirstProof(s);
  const normal = s.lines.find((l) => !l.alertId);
  s.streak = 3;
  let r = W.proveLine(s, a.id, normal.id);
  assert.equal(r.kind, 'false-alarm');
  assert.ok(r.delta < 0);
  assert.equal(s.streak, 0);
  assert.equal(a.status, 'open');

  // a line that belongs to some other alert
  while (s.alerts.length < 2 || !lineOf(s, s.alerts[1].proofLineId)) W.tick(s, 100);
  const before = s.score;
  r = W.proveLine(s, a.id, s.alerts[1].proofLineId);
  assert.equal(r.kind, 'wrong-alert');
  assert.equal(r.delta, 0);
  assert.equal(s.score, before);

  r = W.proveLine(s, a.id, a.proofLineId);
  assert.equal(r.kind, 'proved');
  assert.equal(a.status, 'proved');
  const after = s.score;
  r = W.proveLine(s, a.id, a.proofLineId);
  assert.equal(r.kind, 'already');
  assert.equal(s.score, after);
});

test('responding', () => {
  const s = W.createShift(2);
  const a = toFirstProof(s);
  let r = W.respond(s, a.id, correctId(a.type));
  assert.equal(r.kind, 'not-proved');
  assert.equal(a.status, 'open');
  W.proveLine(s, a.id, a.proofLineId);
  const wrong = wrongIds(a.type)[0];
  r = W.respond(s, a.id, wrong);
  assert.equal(r.kind, 'wrong');
  assert.ok(r.delta < 0);
  assert.ok(r.why);
  assert.equal(a.status, 'proved');
  assert.equal(a.wrongTries, 1);
  r = W.respond(s, a.id, correctId(a.type));
  assert.equal(r.kind, 'correct');
  assert.ok(r.delta > 0);
  assert.equal(a.status, 'resolved');
  assert.notEqual(a.answeredAt, null);
  assert.equal(W.respond(s, a.id, correctId(a.type)).kind, 'closed');
});

test('speed matters: a faster correct fix scores more', () => {
  const quick = W.createShift(4); const slow = W.createShift(4);
  const aq = toFirstProof(quick); const as = toFirstProof(slow);
  for (let i = 0; i < 150; i++) W.tick(slow, 100); // 15 s later
  W.proveLine(quick, aq.id, aq.proofLineId); W.proveLine(slow, as.id, as.proofLineId);
  const q = W.respond(quick, aq.id, correctId(aq.type));
  const sl = W.respond(slow, as.id, correctId(as.type));
  assert.ok(q.delta > sl.delta);
  assert.ok(quick.score > slow.score);
});

test('trying every wrong option first never beats answering right first time', () => {
  const first = W.createShift(4); const every = W.createShift(4);
  const af = toFirstProof(first); const ae = toFirstProof(every);
  W.proveLine(first, af.id, af.proofLineId); W.proveLine(every, ae.id, ae.proofLineId);
  W.respond(first, af.id, correctId(af.type));
  wrongIds(ae.type).forEach((id) => {
    const before = every.score;
    const r = W.respond(every, ae.id, id);
    assert.equal(r.kind, 'wrong');
    assert.ok(every.score < before);
    assert.equal(ae.status, 'proved');
  });
  assert.equal(ae.wrongTries, wrongIds(ae.type).length);
  assert.equal(W.respond(every, ae.id, correctId(ae.type)).kind, 'correct');
  assert.ok(every.score <= first.score);
  assert.ok(every.score < first.score);
});

test('unknown option id and closed alerts', () => {
  const s = W.createShift(2);
  const a = toFirstProof(s);
  W.proveLine(s, a.id, a.proofLineId);
  const before = s.score;
  const r = W.respond(s, a.id, 'zzz');
  assert.equal(r.kind, 'unknown');
  assert.equal(r.delta, 0);
  assert.equal(s.score, before);
  assert.equal(a.status, 'proved');
  while (a.status !== 'missed') W.tick(s, 100);
  assert.equal(W.respond(s, a.id, correctId(a.type)).kind, 'closed');
  assert.equal(W.proveLine(s, a.id, a.proofLineId).kind, 'closed');
});

test('false alarms reset a real streak; any line of the attack proves it', () => {
  const s = W.createShift(5);
  // earn a streak of 2 through real correct answers
  let done = 0;
  while (done < 2) {
    W.tick(s, 100);
    s.alerts.forEach((a) => {
      if (a.status === 'open' && done < 2 && lineOf(s, a.proofLineId)) {
        W.proveLine(s, a.id, a.proofLineId);
        assert.equal(W.respond(s, a.id, correctId(a.type)).kind, 'correct');
        done++;
      }
    });
  }
  assert.equal(s.streak, 2);
  while (!s.alerts.some((a) => a.status === 'open' && lineOf(s, a.proofLineId))) W.tick(s, 100);
  const a = s.alerts.find((x) => x.status === 'open' && lineOf(s, x.proofLineId));
  const normal = s.lines.find((l) => !l.alertId);
  const fa = W.proveLine(s, a.id, normal.id);
  assert.equal(fa.kind, 'false-alarm');
  assert.ok(fa.delta < 0);
  assert.equal(s.streak, 0);

  // any request from the attack counts, not only the one that succeeded
  const other = s.lines.find((l) => l.alertId === a.id && !l.proof);
  assert.ok(other, 'burst has a non-proof line on screen');
  const before = s.score;
  const r = W.proveLine(s, a.id, other.id);
  assert.equal(r.kind, 'proved');
  assert.ok(r.delta > 0);
  assert.equal(s.score, before + r.delta);
  assert.equal(a.status, 'proved');
  assert.equal(r.near, undefined);
});

test('escalation: severity only rises, untouched alerts are missed, score and streak drop', () => {
  const s = W.createShift(5);
  const first = toFirstProof(s);
  W.proveLine(s, first.id, first.proofLineId);
  W.respond(s, first.id, correctId(first.type));
  assert.equal(s.streak, 1);
  const scoreBefore = s.score;

  const rank = { low: 0, medium: 1, high: 2 };
  let target = null; const seen = []; let sawEscalate = false; let sawMissed = false;
  while (!s.ended) {
    const ev = W.tick(s, 100);
    if (!target && s.alerts.length > 1) target = s.alerts[1];
    if (target) {
      if (seen.length === 0 || seen[seen.length - 1] !== target.severity) seen.push(target.severity);
    }
    ev.forEach((e) => { if (e.type === 'escalate') sawEscalate = true; if (e.type === 'missed') sawMissed = true; });
    if (target && target.status === 'missed') break;
  }
  assert.equal(target.status, 'missed');
  assert.ok(sawEscalate && sawMissed);
  for (let i = 1; i < seen.length; i++) assert.ok(rank[seen[i]] > rank[seen[i - 1]]);
  assert.equal(seen[seen.length - 1], 'high');
  assert.equal(s.streak, 0);
  assert.ok(s.stats.missed >= 1);
  assert.ok(s.score < scoreBefore);
});

test('never more than three live alerts without any player action', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = W.createShift(seed);
    while (!s.ended) {
      W.tick(s, 100);
      assert.ok(s.alerts.filter((a) => a.status === 'open' || a.status === 'proved').length <= 3);
    }
  }
});

test('end of shift closes everything', () => {
  const s = W.createShift(6);
  const a = toFirstProof(s);
  runAll(s, 1000);
  s.alerts.forEach((x) => assert.equal(x.status, 'missed'));
  assert.deepEqual(W.tick(s, 1000), []);
  assert.equal(W.proveLine(s, a.id, a.proofLineId).kind, 'closed');
  assert.equal(W.respond(s, a.id, correctId(a.type)).kind, 'closed');
});

test('one huge tick equals many small ones', () => {
  const big = W.createShift(9); const small = W.createShift(9);
  const ev = W.tick(big, 400000);
  runAll(small, 500);
  assert.equal(ev.filter((e) => e.type === 'end').length, 1);
  assert.equal(big.elapsed, W.SHIFT_MS);
  assert.equal(big.elapsed, small.elapsed);
  assert.deepEqual(big.alerts.map((a) => a.status), small.alerts.map((a) => a.status));
  assert.deepEqual(big.lines, small.lines);
});

test('summary', () => {
  const perfect = W.createShift(11);
  playPerfect(perfect);
  const sp = W.summary(perfect);
  assert.equal(sp.grade, 'A');
  assert.equal(sp.accuracy, 1);
  assert.equal(sp.rightFixes, sp.total);
  assert.ok(sp.avgResponseMs > 0);
  assert.equal(sp.items.length, perfect.alerts.length);
  assert.deepEqual(W.summary(perfect), sp);

  const idle = W.createShift(11);
  runAll(idle, 1000);
  const si = W.summary(idle);
  assert.equal(si.items.length, idle.alerts.length);
  assert.equal(si.grade, 'F');
  assert.equal(si.accuracy, 0);
  si.items.forEach((it) => {
    assert.equal(it.outcome, 'missed');
    assert.ok(it.fix && it.proofLine);
    assert.match(it.proofLine, /^\d\d:\d\d:\d\d \S+ [A-Z]+ \S+ \d{3}$/);
  });
});

test('formatLine reads like an access log', () => {
  assert.equal(W.formatLine({ t: 4000, ip: '198.51.100.23', method: 'POST', path: '/login', status: 200 }),
    '09:10:04 198.51.100.23 POST /login 200');
});

test('trafficSeries shows an attack burst as a spike', () => {
  const s = W.createShift(1);
  const a = toFirstProof(s);
  while (s.elapsed < a.spawnedAt + 4000) W.tick(s, 100);
  const series = W.trafficSeries(s, 10);
  assert.equal(series.length, 10);
  const sorted = series.slice().sort((x, y) => x - y);
  const median = (sorted[4] + sorted[5]) / 2;
  assert.ok(Math.max(...series) > median);
  assert.equal(W.trafficSeries(W.createShift(1), 5).join(), '0,0,0,0,0');
});

// ---------- fix wave: fairness and un-gameability ----------
const GRADE_RANK = { A: 4, B: 3, C: 2, D: 1, F: 0 };
function optionsInOrder(shift, a) {
  return a.optionIds.map((id) => W.PLAYBOOK[a.type].options.find((o) => o.id === id));
}
// Burst is complete once none of its lines are still waiting to arrive.
function burstDone(shift, a) { return !shift._pending.some((p) => p.alert === a); }

test('exports the tuning the page shows', () => {
  assert.equal(W.LIFETIME_MS, 70000);
  assert.equal(W.MISS_PENALTY, 40);
});

test('the correct option is not simply the longest one', () => {
  let notLongest = 0;
  W.ATTACK_TYPES.forEach((t) => {
    const opts = W.PLAYBOOK[t].options;
    const c = opts.find((o) => o.correct);
    if (opts.some((o) => !o.correct && o.label.length >= c.label.length)) notLongest++;
  });
  assert.ok(notLongest >= 5, 'only ' + notLongest + ' types');
});

test('option order is stored per alert, is a permutation, varies, and is deterministic', () => {
  const orders = {};
  for (let seed = 1; seed <= 20; seed++) {
    const s = W.createShift(seed); runAll(s, 1000);
    s.alerts.forEach((a) => {
      const ids = W.PLAYBOOK[a.type].options.map((o) => o.id).sort();
      assert.deepEqual(a.optionIds.slice().sort(), ids);
      (orders[a.type] = orders[a.type] || new Set()).add(a.optionIds.join(''));
    });
  }
  W.ATTACK_TYPES.forEach((t) => assert.ok(orders[t].size > 1, t + ' order never varies'));
  const x = W.createShift(5); const y = W.createShift(5); runAll(x, 1000); runAll(y, 100);
  assert.deepEqual(x.alerts.map((a) => a.optionIds), y.alerts.map((a) => a.optionIds));
});

test('player actions do not change the shift that follows', () => {
  const quiet = W.createShift(8); const busy = W.createShift(8);
  while (!busy.ended) {
    W.tick(busy, 100); W.tick(quiet, 100);
    busy.alerts.forEach((a) => { if (a.status === 'open') W.proveLine(busy, a.id, busy.lines[0].id); });
  }
  assert.deepEqual(busy.lines, quiet.lines);
  assert.deepEqual(busy.alerts.map((a) => a.optionIds), quiet.alerts.map((a) => a.optionIds));
});

// A learner who proves each alert, then keeps picking the longest remaining option.
function playLongest(shift) {
  while (!shift.ended) {
    W.tick(shift, 100);
    shift.alerts.forEach((a) => {
      if (a.status === 'open' && lineOf(shift, a.proofLineId)) W.proveLine(shift, a.id, a.proofLineId);
      if (a.status === 'proved') {
        const sorted = optionsInOrder(shift, a).slice().sort((p, q) => q.label.length - p.label.length);
        for (const o of sorted) { if (W.respond(shift, a.id, o.id).kind === 'correct') break; }
      }
    });
  }
}

test('always picking the longest option does not earn an A', () => {
  let low = 0; let sum = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const s = W.createShift(seed); playLongest(s);
    const g = W.summary(s).grade; sum += GRADE_RANK[g];
    if (GRADE_RANK[g] <= GRADE_RANK.C) low++;
  }
  assert.ok(low >= 20, 'only ' + low + ' of 30 shifts graded C or lower');
  assert.ok(sum / 30 < GRADE_RANK.B, 'average rank ' + sum / 30);
});

// A learner who clicks every line of a finished burst, then every option in listed order.
function playClickEverything(shift) {
  const done = {};
  while (!shift.ended) {
    W.tick(shift, 100);
    shift.alerts.forEach((a) => {
      if (done[a.id] || a.status !== 'open' || !burstDone(shift, a)) return;
      done[a.id] = true;
      const first = shift.lines.findIndex((l) => l.id === a.lineIds[0]);
      shift.lines.slice(Math.max(0, first - 12), first).forEach((l) => { if (!l.alertId) W.proveLine(shift, a.id, l.id); });
      a.lineIds.forEach((id) => W.proveLine(shift, a.id, id));
      optionsInOrder(shift, a).forEach((o) => W.respond(shift, a.id, o.id));
    });
  }
}

test('clicking down the log and every option grades D or lower', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = W.createShift(seed); playClickEverything(s);
    const g = W.summary(s).grade;
    assert.ok(GRADE_RANK[g] <= GRADE_RANK.D, 'seed ' + seed + ' graded ' + g);
  }
});

test('line-click mistakes lower that alert\'s accuracy; careful play still gets an A', () => {
  const careful = W.createShift(3); const sloppy = W.createShift(3);
  const ac = toFirstProof(careful); const as = toFirstProof(sloppy);
  while (!burstDone(sloppy, as)) { W.tick(sloppy, 100); W.tick(careful, 100); }
  W.proveLine(sloppy, as.id, sloppy.lines.find((l) => !l.alertId).id);
  W.proveLine(sloppy, as.id, as.proofLineId);
  W.proveLine(careful, ac.id, ac.proofLineId);
  W.respond(sloppy, as.id, correctId(as.type)); W.respond(careful, ac.id, correctId(ac.type));
  assert.ok(W.summary(sloppy).accuracy < W.summary(careful).accuracy);
  const perfect = W.createShift(11); playPerfect(perfect);
  assert.equal(W.summary(perfect).grade, 'A');
});

test('every burst has exactly one successful line and it is the proof', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = W.createShift(seed); runAll(s, 1000);
    s.alerts.forEach((a) => {
      const ok = a.lineIds.map((id) => lineOf(s, id)).filter((l) => l.status >= 200 && l.status < 300);
      assert.equal(ok.length, 1, 'seed ' + seed + ' ' + a.type + ' has ' + ok.length + ' successes');
      assert.equal(ok[0].id, a.proofLineId);
    });
  }
});

test('stray clicks on the attack\'s own lines are free once it is proved', () => {
  const s = W.createShift(2);
  const a = toFirstProof(s);
  while (!burstDone(s, a)) W.tick(s, 100);
  W.proveLine(s, a.id, a.proofLineId);
  const other = a.lineIds.find((id) => id !== a.proofLineId);
  const before = s.score;
  const r = W.proveLine(s, a.id, other);
  assert.equal(r.kind, 'already');
  assert.equal(r.delta, 0);
  assert.equal(s.score, before);
  assert.equal(a.status, 'proved');
  assert.equal(W.proveLine(s, a.id, a.proofLineId).kind, 'already');
  assert.equal(W.proveLine(s, a.id, a.proofLineId).delta, 0);
});

test('trafficSeries ends at the last completed second', () => {
  const s = W.createShift(1);
  while (s.elapsed < 20500) W.tick(s, 100);
  const series = W.trafficSeries(s, 10);
  const inSecond = (n) => s.lines.filter((l) => Math.floor(l.t / 1000) === n).length;
  assert.equal(series[9], inSecond(19));
  assert.equal(series[8], inSecond(18));
  assert.equal(W.trafficSeries(s, 3).join(), [17, 18, 19].map(inSecond).join());
});

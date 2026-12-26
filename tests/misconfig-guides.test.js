const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../src/labs/misconfig/lab-misconfig-guides.js');
const S = require('../src/labs/misconfig/lab-misconfig.js');

const NAMES = {
  headers: 'Leaky Headers Lab',
  debug: 'Debug Mode Lab',
  files: 'Exposed Backup Files Lab',
  creds: 'Default Credentials Lab',
  challenge: 'Security Misconfiguration Challenge'
};
const COUNTS = { headers: 2, debug: 2, files: 3, creds: 3, challenge: 5 };
const GUIDED = ['headers', 'debug', 'files', 'creds'];

const term = (cmd) => {
  const r = S.runCommand(cmd);
  return Object.assign({ source: 'terminal' }, r.visited);
};
const browser = (path, opts) => {
  const o = opts || {};
  const p = path.split('?')[0];
  const r = S.request(path, o);
  return { source: 'browser', view: r.view, path: p, headersOnly: false };
};
const H = 'http://' + S.HOST;
const post = (u, p) => browser('/admin/', { method: 'POST', form: { username: u, password: p } });

// The events that complete each step of each lab, in order.
const WALK = {
  headers: [() => term('curl -I ' + H + '/'), () => term('curl -I ' + H + '/robots.txt')],
  debug: [() => browser('/appointments.php?id=1'), () => browser('/appointments.php?id=abc')],
  files: [() => browser('/robots.txt'), () => browser('/backup/'), () => browser('/backup/config.php.bak')],
  creds: [() => browser('/admin/'), () => post('x', 'y'), () => post('admin', 'admin')],
  challenge: [
    () => term('curl -I ' + H + '/'),
    () => browser('/appointments.php?id=abc'),
    () => browser('/backup/'),
    () => browser('/backup/config.php.bak'),
    () => post('admin', 'admin')
  ]
};

// Simulator output each guided step's marks must appear in.
const EVIDENCE = {
  headers: [
    () => S.runCommand('curl -I ' + H + '/').lines.join('\n'),
    () => S.runCommand('curl -I ' + H + '/robots.txt').lines.join('\n')
  ],
  debug: [() => S.request('/appointments.php?id=1').body, () => S.request('/appointments.php?id=abc').body],
  files: [() => S.request('/robots.txt').body, () => S.request('/backup/').body, () => S.request('/backup/config.php.bak').body],
  creds: [
    () => S.request('/admin/').body,
    () => S.request('/admin/', { method: 'POST', form: { username: 'x', password: 'y' } }).body,
    () => S.request('/admin/', { method: 'POST', form: { username: 'admin', password: 'admin' } }).body
  ]
};

test('lab ids and names', () => {
  assert.deepEqual(G.LAB_IDS, ['headers', 'debug', 'files', 'creds', 'challenge']);
  for (const id of G.LAB_IDS) {
    assert.equal(G.getLab(id).id, id);
    assert.equal(G.getLab(id).name, NAMES[id]);
    assert.ok(G.getLab(id).intro.length > 20);
  }
  assert.equal(G.getLab('nope').id, 'challenge');
  assert.equal(G.getLab(undefined).id, 'challenge');
  assert.equal(G.getLab('<img>').id, 'challenge');
});

test('step counts and fields', () => {
  for (const id of G.LAB_IDS) {
    const steps = G.getLab(id).steps;
    assert.equal(steps.length, COUNTS[id], id);
    for (const s of steps) {
      for (const k of ['title', 'desc', 'action', 'why', 'hint']) assert.ok(typeof s[k] === 'string' && s[k], id + ' ' + k);
      assert.equal(typeof s.check, 'function');
    }
  }
});

test('guided steps have look + marks and a valid target; challenge has neither', () => {
  for (const id of GUIDED) {
    for (const s of G.getLab(id).steps) {
      assert.ok(s.look && s.look.length > 0, id + ' look');
      assert.ok(Array.isArray(s.marks) && s.marks.length > 0, id + ' marks');
      for (const m of s.marks) assert.ok(m.text && m.why, id + ' mark');
      assert.ok(['term', 'addr', 'admin'].includes(s.target), id + ' target');
    }
  }
  for (const s of G.getLab('challenge').steps) {
    assert.equal(s.look, undefined);
    assert.equal(s.marks, undefined);
  }
});

test('look strings never give the answer', () => {
  for (const id of GUIDED) {
    for (const s of G.getLab(id).steps) {
      for (const bad of ['Apache/2.4.49', 'PHP/7.4.3', 'Larkf1eld', 'admin / admin', 'FLAG{']) {
        assert.ok(!s.look.includes(bad), id + ' look contains ' + bad);
      }
    }
  }
});

test('every mark occurs in the simulator output', () => {
  for (const id of GUIDED) {
    G.getLab(id).steps.forEach((s, i) => {
      const text = EVIDENCE[id][i]();
      for (const m of s.marks) assert.ok(text.includes(m.text), id + ' step ' + (i + 1) + ': ' + m.text);
    });
  }
});

test('walking each lab completes every step in order', () => {
  for (const id of G.LAB_IDS) {
    const steps = G.getLab(id).steps;
    WALK[id].forEach((mk, i) => assert.ok(steps[i].check(mk()), id + ' step ' + (i + 1)));
  }
});

test('strict order: a later action does not satisfy an earlier step', () => {
  for (const id of G.LAB_IDS) {
    const steps = G.getLab(id).steps;
    for (let i = 1; i < steps.length; i++) {
      for (let j = 0; j < i; j++) assert.ok(!steps[j].check(WALK[id][i]()), id + ': step ' + (i + 1) + ' event satisfies step ' + (j + 1));
    }
  }
});

test('step-specific guards', () => {
  const h = G.getLab('headers').steps;
  assert.ok(!h[1].check(term('curl -I ' + H + '/')));
  assert.ok(!h[0].check(term('curl ' + H + '/')));
  const d = G.getLab('debug').steps;
  assert.ok(!d[0].check(browser('/appointments.php?id=abc')));
  // other labs' actions never complete these steps
  assert.ok(!h[0].check(browser('/backup/')));
  assert.ok(!G.getLab('creds').steps[2].check(browser('/backup/config.php.bak')));
});

test('banners', () => {
  for (const id of G.LAB_IDS) {
    const b = G.getLab(id).banner;
    assert.ok(b.title && b.text);
    assert.ok(Array.isArray(b.fixes) && b.fixes.length > 0, id);
  }
});

test('final-review fixes: gobuster, debug look, creds guards and banner, consistent wording', () => {
  const files = G.getLab('files').steps;
  assert.ok(/gobuster dir -u http:\/\/portal\.larkfield-medical\.local -w common\.txt/.test(files[0].desc + files[0].hint), 'gobuster in files step 1');
  const dbg = G.getLab('debug').steps;
  assert.ok(/DEBUG/.test(dbg[1].look) && /starts with <code>\/<\/code>/.test(dbg[1].look), 'debug look names path and DEBUG setting');
  assert.ok(!/capital letters/.test(dbg[1].look), 'debug look not ambiguous');
  assert.ok(!/address bar/.test(dbg[0].desc.split(/after it opens/i)[0]), 'debug step 1 desc: address bar only after opening');
  assert.ok(/Click Appointments/.test(dbg[0].desc), 'debug step 1 desc matches action');
  const creds = G.getLab('creds');
  assert.ok(!creds.steps[0].check(term('curl -I ' + H + '/admin/')), 'curl -I /admin/ must not satisfy creds step 1');
  assert.ok(creds.steps[0].check(browser('/admin/')));
  assert.ok(!/capital letters inside curly/.test(creds.steps[2].look));
  assert.ok(/capital letters followed by text in curly braces/.test(creds.steps[2].look));
  assert.ok(creds.banner.fixes.some((f) => /Limit sign-in attempts/.test(f)));
});

test('order-free: every check is self-contained, so events fed in REVERSE order complete every step', () => {
  for (const id of G.LAB_IDS) {
    const steps = G.getLab(id).steps;
    const done = steps.map(() => false);
    // the lab page's rule: every event is checked against every unfinished step
    for (let i = steps.length - 1; i >= 0; i--) {
      const ev = WALK[id][i]();
      steps.forEach((s, j) => { if (!done[j] && s.check(ev)) done[j] = true; });
    }
    assert.deepEqual(done, steps.map(() => true), id + ' completes in reverse');
  }
});

test('order-free: the goal event completes the last step on its own', () => {
  for (const id of G.LAB_IDS) {
    const steps = G.getLab(id).steps;
    assert.ok(steps[steps.length - 1].check(WALK[id][steps.length - 1]()), id);
  }
});

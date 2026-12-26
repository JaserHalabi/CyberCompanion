const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/labs/misconfig/lab-misconfig.js');

const BAD = ['content-security-policy', 'strict-transport-security', 'x-frame-options', 'x-content-type-options'];
const hdr = (r, n) => (r.headers.find((h) => h[0].toLowerCase() === n.toLowerCase()) || [])[1];

test('constants', () => {
  assert.equal(S.HOST, 'portal.larkfield-medical.local');
  assert.equal(S.ADMIN_USER, 'admin');
  assert.equal(S.ADMIN_PASS, 'admin');
  assert.equal(S.FLAG, 'FLAG{default_creds_and_debug_mode}');
  assert.ok(Array.isArray(S.WORDLIST) && S.WORDLIST.length >= 18);
  for (const w of ['admin', 'backup', 'robots.txt', 'index.php', 'images', 'css', 'login', '.git', 'config', 'uploads', 'api', 'server-status', 'phpinfo.php', 'test']) {
    assert.ok(S.WORDLIST.includes(w), w);
  }
});

test('parseUrl: the URL forms', () => {
  for (const u of ['http://portal.larkfield-medical.local/backup/', 'portal.larkfield-medical.local/backup/', '/backup/', 'https://portal.larkfield-medical.local/backup/']) {
    const p = S.parseUrl(u);
    assert.equal(p.host, S.HOST);
    assert.equal(p.path, '/backup/');
  }
  assert.equal(S.parseUrl('evil.example/x').host, 'evil.example');
  assert.equal(S.parseUrl('  '), null);
  assert.equal(S.parseUrl(''), null);
  assert.equal(S.parseUrl(undefined), null);
  const q = S.parseUrl('/appointments.php?id=abc');
  assert.equal(q.path, '/appointments.php');
  assert.equal(q.query, 'id=abc');
  assert.equal(S.parseUrl('http://portal.larkfield-medical.local').path, '/');
});

test('routes', () => {
  const cases = [
    ['/', 200, 'home'], ['/index.php', 200, 'home'], ['/robots.txt', 200, 'robots'],
    ['/backup', 200, 'listing'], ['/backup/', 200, 'listing'],
    ['/backup/config.php.bak', 200, 'file'], ['/backup/other.txt', 404, 'debug'], ['/backup/portal-2026-09-30.sql.gz', 403, 'forbidden'], ['/backup/old/', 403, 'forbidden'], ['/backup/old/x', 403, 'forbidden'],
    ['/admin', 200, 'admin-login'], ['/admin/', 200, 'admin-login'],
    ['/nope', 404, 'debug']
  ];
  for (const [p, status, view] of cases) {
    const r = S.request(p);
    assert.equal(r.status, status, p);
    assert.equal(r.view, view, p);
  }
  const a = S.request('/appointments.php', { query: 'id=3' });
  assert.equal(a.status, 200); assert.equal(a.view, 'appointments');
  const b = S.request('/appointments.php', { query: 'id=abc' });
  assert.equal(b.status, 500); assert.equal(b.view, 'debug');
  const l = S.request('/backup/');
  for (const f of ['config.php.bak', 'portal-2026-09-30.sql.gz', 'old/']) assert.ok(l.body.includes(f), f);
});

test('headers on every response', () => {
  const calls = ['/', '/robots.txt', '/backup/', '/backup/config.php.bak', '/backup/x', '/admin/', '/nope', '/appointments.php?id=1']
    .map((p) => S.request(p))
    .concat([S.request('/appointments.php', { query: 'id=x' }), S.request('/admin/', { method: 'POST', form: { username: 'a', password: 'b' } }), S.request('/', { method: 'HEAD' })]);
  for (const r of calls) {
    assert.equal(hdr(r, 'Server'), 'Apache/2.4.49 (Ubuntu)');
    assert.equal(hdr(r, 'X-Powered-By'), 'PHP/7.4.3');
    for (const h of r.headers) assert.ok(!BAD.includes(h[0].toLowerCase()), h[0]);
  }
});

test('exact bodies', () => {
  const r = S.request('/robots.txt');
  assert.equal(r.body, 'User-agent: *\nDisallow: /backup/\nDisallow: /admin/\n');
  assert.match(hdr(r, 'Content-Type'), /^text\/plain/);
  const c = S.request('/backup/config.php.bak');
  assert.match(hdr(c, 'Content-Type'), /^text\/plain/);
  for (const line of [
    "define('APP_DEBUG', true);",
    "define('DB_USER', 'larkfield_app');",
    "define('DB_PASS', 'Larkf1eld#2019');",
    '// TODO: change the ClinicDesk admin login from the default (admin / admin) before go-live'
  ]) assert.ok(c.body.includes(line), line);
});

test('debug pages leak details', () => {
  for (const r of [S.request('/nope'), S.request('/appointments.php', { query: 'id=abc' })]) {
    assert.ok(r.body.includes('APP_DEBUG=true'));
    assert.ok(r.body.includes('PHP 7.4.3'));
    assert.ok(r.body.includes('/var/www/larkfield-portal/'));
  }
});

test('admin login', () => {
  const ok = S.request('/admin/', { method: 'POST', form: { username: 'admin', password: 'admin' } });
  assert.equal(ok.view, 'admin-dash');
  assert.ok(ok.body.includes(S.FLAG));
  const bad = S.request('/admin/', { method: 'POST', form: { username: 'admin', password: 'wrong' } });
  assert.equal(bad.view, 'admin-fail');
  assert.ok(!bad.body.includes(S.FLAG));
  const none = S.request('/admin', { method: 'POST' });
  assert.equal(none.view, 'admin-fail');
});

test('HEAD has empty body, same status and headers', () => {
  const g = S.request('/');
  const h = S.request('/', { method: 'HEAD' });
  assert.equal(h.body, '');
  assert.equal(h.status, g.status);
  assert.deepEqual(h.headers, g.headers);
});

test('runCommand: curl', () => {
  const i = S.runCommand('curl -I http://portal.larkfield-medical.local/');
  assert.equal(i.lines[0], 'HTTP/1.1 200 OK');
  assert.ok(i.lines.includes('Server: Apache/2.4.49 (Ubuntu)'));
  assert.equal(i.visited.headersOnly, true);
  const b = S.runCommand('curl portal.larkfield-medical.local/robots.txt');
  assert.deepEqual(b.lines.slice(0, 2), ['User-agent: *', 'Disallow: /backup/']);
  assert.equal(b.visited.view, 'robots');
  assert.equal(b.visited.headersOnly, false);
  assert.equal(b.visited.path, '/robots.txt');
  assert.equal(S.runCommand('curl http://other.host/').lines[0], 'curl: (6) Could not resolve host: other.host');
  assert.equal(S.runCommand('curl http://other.host/').visited, undefined);
  assert.ok(S.runCommand('curl').lines[0].startsWith('curl:'));
  assert.ok(S.runCommand('curl -I').lines[0].startsWith('curl:'));
  assert.equal(S.runCommand('curl   -I    /backup').lines[0], 'HTTP/1.1 200 OK');
});

test('runCommand: misc input never throws', () => {
  assert.equal(S.runCommand('nmap x').lines[0], 'bash: nmap: command not found');
  assert.deepEqual(S.runCommand('').lines, []);
  assert.deepEqual(S.runCommand('   ').lines, []);
  assert.deepEqual(S.runCommand(undefined).lines, []);
  assert.equal(S.runCommand('clear').clear, true);
  assert.ok(S.runCommand('help').lines.length > 0);
  for (const l of ['curl -', 'curl ???', 'gobuster', 'gobuster dir', 'gobuster dir -u', 'gobuster dir -u http://x -w', 'curl ://', 'help me', '  clear  ']) {
    assert.doesNotThrow(() => S.runCommand(l), l);
  }
});

test('runCommand: gobuster', () => {
  const out = S.runCommand('gobuster dir -u http://portal.larkfield-medical.local -w common.txt').lines;
  for (const p of ['/admin', '/backup', '/robots.txt']) assert.ok(out.some((l) => l.startsWith(p)), p);
  const backup = out.find((l) => l.startsWith('/backup'));
  assert.match(backup, /\(Status: 301\) \[Size: \d+\] \[--> http:\/\/portal\.larkfield-medical\.local\/backup\/\]/);
  assert.match(out.find((l) => l.startsWith('/robots.txt')), /\(Status: 200\)/);
  assert.ok(out.some((l) => /Finished/.test(l)));
  for (const w of S.WORDLIST) {
    if (S.request('/' + w).status === 404) assert.ok(!out.some((l) => l.startsWith('/' + w + ' ')), w);
  }
  assert.ok(!out.some((l) => l.startsWith('/login ')));
  const noU = S.runCommand('gobuster dir -w common.txt').lines;
  assert.ok(noU.some((l) => /^Error/.test(l)));
  assert.ok(!noU.some((l) => l.includes('(Status:')));
  const extra = S.runCommand('gobuster   dir  -u   portal.larkfield-medical.local   -w  common.txt').lines;
  assert.ok(extra.some((l) => l.startsWith('/backup')));
});

test('site pages and patient sign-in are 200 and not the debug view', () => {
  for (const p of ['/login.php', '/prescriptions.php', '/results.php', '/contact.php', '/privacy.php', '/accessibility.php']) {
    const r = S.request(p);
    assert.equal(r.status, 200, p);
    assert.notEqual(r.view, 'debug', p);
    assert.ok(!r.body.includes('APP_DEBUG'), p);
  }
  assert.equal(S.request('/login.php').view, 'patient-login');
  assert.equal(S.request('/results.php').view, 'page');
  assert.equal(S.request('/contact.php').page.title, 'Contact us');
  const f = S.request('/login.php', { method: 'POST', form: { nhs: '1', dob: '2' } });
  assert.equal(f.view, 'patient-login-fail');
  assert.match(f.body, /could not be verified\. Please contact reception/);
  assert.equal(S.request('/made-up').view, 'debug');
});

test('curl: flag clusters, value flags and POST', () => {
  for (const c of ['curl -sI http://portal.larkfield-medical.local/', 'curl -Is /', 'curl -kI /', 'curl -I -s /']) {
    const r = S.runCommand(c);
    assert.equal(r.visited.headersOnly, true, c);
    assert.match(r.lines[0], /^HTTP\/1\.1 200/);
  }
  const s = S.runCommand('curl -s -k -L -v /robots.txt');
  assert.equal(s.visited.headersOnly, false);
  assert.equal(s.visited.view, 'robots');
  const i = S.runCommand('curl -i /robots.txt');
  assert.match(i.lines[0], /^HTTP\/1\.1 200/);
  assert.ok(i.lines.includes('User-agent: *'));
  const h = S.runCommand('curl -H "Host: x" -A agent /robots.txt');
  assert.equal(h.visited.view, 'robots');
  const h2 = S.runCommand("curl -H 'Host: evil.example' http://portal.larkfield-medical.local/robots.txt");
  assert.equal(h2.visited.path, '/robots.txt');
  const ok = S.runCommand("curl -X POST -d 'username=admin&password=admin' http://portal.larkfield-medical.local/admin/");
  assert.equal(ok.visited.view, 'admin-dash');
  assert.ok(ok.lines.join('\n').includes(S.FLAG));
  const bad = S.runCommand('curl -X POST -d "username=admin&password=nope" /admin/');
  assert.equal(bad.visited.view, 'admin-fail');
  assert.ok(!bad.lines.join('\n').includes(S.FLAG));
  assert.equal(S.runCommand('curl -d "username=admin&password=admin" /admin/').visited.view, 'admin-dash');
  assert.deepEqual(S.runCommand('curl -X PUT /').lines, ["curl: this lab's curl supports GET, HEAD (-I) and POST (-d)"]);
});

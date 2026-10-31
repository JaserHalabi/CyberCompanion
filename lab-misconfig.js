// CyberCompanion Security Misconfiguration lab: simulated misconfigured server and terminal.
// DOM-free. Browser: window.MisconfigSim. Node: module.exports (tests).
(function () {
  'use strict';

  const HOST = 'portal.larkfield-medical.local';
  const ADMIN_USER = 'admin';
  const ADMIN_PASS = 'admin';
  const FLAG = 'FLAG{default_creds_and_debug_mode}';
  const WEB_ROOT = '/var/www/larkfield-portal/';
  const SERVER = 'Apache/2.4.49 (Ubuntu)';
  const POWERED_BY = 'PHP/7.4.3';
  const STATUS_TEXT = { 200: 'OK', 301: 'Moved Permanently', 403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error' };

  const WORDLIST = [
    'admin', 'backup', 'robots.txt', 'index.php', 'images', 'css', 'login', '.git', '.htaccess', 'config',
    'uploads', 'api', 'server-status', 'phpinfo.php', 'test', 'dev', 'js', 'old', 'tmp', 'wp-admin', 'cgi-bin', 'docs'
  ];
  // Directories Apache answers with a 301 to the trailing-slash URL when scanned without one.
  const REDIRECT_DIRS = ['admin', 'backup', 'images', 'css'];
  // Paths that exist but refuse the request.
  const FORBIDDEN_PATHS = ['/.git', '/.htaccess', '/server-status', '/images', '/images/', '/css', '/css/'];

  const ROBOTS = 'User-agent: *\nDisallow: /backup/\nDisallow: /admin/\n';

  const CONFIG_BAK = [
    '<?php',
    '// Larkfield Medical Practice patient portal - configuration (backup copy)',
    "define('APP_ENV', 'production');",
    "define('APP_DEBUG', true);",
    "define('DB_HOST', 'localhost');",
    "define('DB_NAME', 'larkfield_portal');",
    "define('DB_USER', 'larkfield_app');",
    "define('DB_PASS', 'Larkf1eld#2019');",
    '// TODO: change the ClinicDesk admin login from the default (admin / admin) before go-live',
    ''
  ].join('\n');

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function parseUrl(input) {
    if (typeof input !== 'string') return null;
    let s = input.trim();
    if (!s) return null;
    s = s.replace(/#.*$/, '');
    let host = HOST;
    if (!s.startsWith('/')) {
      s = s.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
      const slash = s.search(/[/?]/);
      const h = slash === -1 ? s : s.slice(0, slash);
      s = slash === -1 ? '' : s.slice(slash);
      host = h.replace(/:\d+$/, '').toLowerCase();
      if (!host) return null;
    }
    const q = s.indexOf('?');
    let path = q === -1 ? s : s.slice(0, q);
    const query = q === -1 ? '' : s.slice(q + 1);
    if (!path.startsWith('/')) path = '/' + path;
    return { host, path, query };
  }

  function shell(body, title) {
    return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>' + title + '</title></head>\n<body>\n' + body + '\n</body></html>\n';
  }

  function debugPage(status, exception, message, file, line, requestLine) {
    const frames = [
      [file, line, 'Larkfield\\Portal\\Kernel->handle()'],
      [WEB_ROOT + 'vendor/laravel/framework/src/Illuminate/Routing/Router.php', 659, 'Illuminate\\Routing\\Router->dispatchToRoute()'],
      [WEB_ROOT + 'vendor/laravel/framework/src/Illuminate/Pipeline/Pipeline.php', 128, 'Illuminate\\Pipeline\\Pipeline->then()'],
      [WEB_ROOT + 'vendor/laravel/framework/src/Illuminate/Foundation/Http/Kernel.php', 141, 'Illuminate\\Foundation\\Http\\Kernel->sendRequestThroughRouter()'],
      [WEB_ROOT + 'public/index.php', 55, 'require_once()']
    ];
    const stack = frames.map((f, i) => '#' + i + ' ' + f[0] + '(' + f[1] + '): ' + f[2]).join('\n');
    const env = [
      ['APP_DEBUG', 'true'], ['APP_ENV', 'production'], ['PHP', 'PHP 7.4.3'], ['SERVER_SOFTWARE', SERVER],
      ['DOCUMENT_ROOT', WEB_ROOT + 'public'], ['SERVER_NAME', HOST]
    ];
    const envText = env.map((e) => e[0] + '=' + e[1]).join('\n');
    const envRows = env.map((e) => '<tr><td>' + e[0] + '</td><td>' + e[1] + '</td></tr>').join('');
    const text = status + ' ' + STATUS_TEXT[status] + '\n' + exception + ': ' + message + '\n' + 'in ' + file + ':' + line + '\n\nStack trace:\n' + stack + '\n\nEnvironment:\n' + envText + '\n';
    const html = '<h1>' + esc(exception) + '</h1>\n<p>' + esc(message) + '</p>\n<p>in <code>' + esc(file) + '</code> line ' + line + '</p>\n' +
      '<h2>Request</h2><p>' + esc(requestLine) + '</p>\n<h2>Stack trace</h2><pre>' + esc(stack) + '</pre>\n' +
      '<h2>Environment</h2><table>' + envRows + '</table>\n<p><small>APP_DEBUG=true | PHP 7.4.3 | ' + esc(SERVER) + '</small></p>';
    return text + '\n' + shell(html, status + ' ' + STATUS_TEXT[status]);
  }

  function homeBody() {
    return shell('<h1>Larkfield Medical Practice</h1>\n<p>Patient portal. Book appointments, view results and message your care team.</p>\n' +
      '<ul><li><a href="/appointments.php?id=1">Appointments</a></li><li><a href="/admin/">Staff sign-in</a></li></ul>', 'Larkfield Medical Practice');
  }

  function listingBody() {
    return shell('<h1>Index of /backup</h1>\n<pre>\n<a href="config.php.bak">config.php.bak</a>             2026-09-30 11:02  1.1K\n' +
      '<a href="portal-2026-09-30.sql.gz">portal-2026-09-30.sql.gz</a>   2026-09-30 11:04  4.2M\n<a href="old/">old/</a>                       2026-03-12 09:47    -\n</pre>\n' +
      '<address>' + esc(SERVER) + ' Server at ' + HOST + ' Port 80</address>', 'Index of /backup');
  }

  function adminLoginBody(failed) {
    return shell('<h1>ClinicDesk</h1>\n<p>Larkfield Medical Practice staff sign-in</p>\n' +
      (failed ? '<p class="error">Sign-in failed: incorrect username or password.</p>\n' : '') +
      '<form method="post" action="/admin/"><input name="username"><input name="password" type="password"><button>Sign in</button></form>', 'ClinicDesk sign-in');
  }

  function adminDashBody() {
    return shell('<h1>ClinicDesk</h1>\n<p>Signed in as admin. Administrator access to the Larkfield Medical Practice records.</p>\n' +
      '<p>Pending appointments: 14 | Unread messages: 6 | Patient records: 3,208</p>\n<p class="flag">' + FLAG + '</p>', 'ClinicDesk dashboard');
  }

  function appointmentsBody(id) {
    return shell('<h1>Appointments</h1>\n<p>Appointment #' + esc(id) + ': Dr. Okafor, 09:40, Room 2.</p>', 'Appointments');
  }

  function forbiddenBody(path) {
    return shell('<h1>Forbidden</h1>\n<p>You don\'t have permission to access ' + esc(path) + ' on this server.</p>\n<address>' + esc(SERVER) + ' Server at ' + HOST + ' Port 80</address>', '403 Forbidden');
  }

  const PAGES = {
    '/prescriptions.php': { title: 'Repeat prescriptions', paras: ['Order the medicines you take regularly. Please allow two working days before you collect from your chosen pharmacy.', 'To order a repeat, sign in with your patient account or hand a request slip to reception.'] },
    '/results.php': { title: 'Test results', paras: ['Results are usually back within five working days. Sign in to your patient account to view yours.', 'If you have not heard from us after ten working days, please call reception.'] },
    '/contact.php': { title: 'Contact us', paras: ['Larkfield Medical Practice, 14 Mill Lane, Larkfield.', 'Reception: 01632 960 418. Out of hours: 01632 960 000. For anything urgent, call 999.'] },
    '/privacy.php': { title: 'Privacy notice', paras: ['We keep your health records secure and share them only with the people involved in your care.', 'To ask what we hold about you, write to the practice manager at the address on our contact page.'] },
    '/accessibility.php': { title: 'Accessibility', paras: ['We want everyone to be able to use this portal. It works with screen readers and can be enlarged with your browser zoom.', 'If you have trouble using any part of it, please tell reception and we will help.'] }
  };

  function pageBody(pg) {
    return shell('<h1>' + esc(pg.title) + '</h1>\n' + pg.paras.map((t) => '<p>' + esc(t) + '</p>').join('\n'), pg.title);
  }

  function patientLoginBody(failed) {
    return shell('<h1>Patient sign-in</h1>\n' +
      (failed ? '<p class="error">Your details could not be verified. Please contact reception.</p>\n' : '') +
      '<form method="post" action="/login.php"><input name="nhs"><input name="dob"><button>Sign in</button></form>', 'Patient sign-in');
  }

  // Returns { status, view, type, body, page? }
  function route(path, method, query, form) {
    const p = path;
    if (p === '/' || p === '/index.php') return { status: 200, view: 'home', type: 'text/html', body: homeBody() };
    if (p === '/robots.txt') return { status: 200, view: 'robots', type: 'text/plain', body: ROBOTS };
    if (p === '/backup' || p === '/backup/') return { status: 200, view: 'listing', type: 'text/html', body: listingBody() };
    if (p === '/backup/config.php.bak') return { status: 200, view: 'file', type: 'text/plain', body: CONFIG_BAK };
    if (p === '/backup/portal-2026-09-30.sql.gz' || p === '/backup/old' || p.startsWith('/backup/old/')) return { status: 403, view: 'forbidden', type: 'text/html', body: forbiddenBody(p) };
    if (p === '/admin' || p === '/admin/') {
      if (method === 'POST') {
        const ok = form && form.username === ADMIN_USER && form.password === ADMIN_PASS;
        return ok
          ? { status: 200, view: 'admin-dash', type: 'text/html', body: adminDashBody() }
          : { status: 200, view: 'admin-fail', type: 'text/html', body: adminLoginBody(true) };
      }
      return { status: 200, view: 'admin-login', type: 'text/html', body: adminLoginBody(false) };
    }
    if (p === '/login.php') {
      return method === 'POST'
        ? { status: 200, view: 'patient-login-fail', type: 'text/html', body: patientLoginBody(true) }
        : { status: 200, view: 'patient-login', type: 'text/html', body: patientLoginBody(false) };
    }
    if (PAGES[p]) return { status: 200, view: 'page', type: 'text/html', body: pageBody(PAGES[p]), page: PAGES[p] };
    if (p === '/appointments.php') {
      const params = new URLSearchParams(query || '');
      const id = params.get('id');
      if (id === null || /^\d+$/.test(id)) return { status: 200, view: 'appointments', type: 'text/html', body: appointmentsBody(id === null ? '1' : id) };
      return {
        status: 500, view: 'debug', type: 'text/html',
        body: debugPage(500, 'TypeError', 'Argument 1 passed to Larkfield\\Portal\\Appointments::find() must be of the type int, string given',
          WEB_ROOT + 'app/Appointments.php', 87, 'GET /appointments.php?id=' + id)
      };
    }
    if (FORBIDDEN_PATHS.includes(p)) return { status: 403, view: 'forbidden', type: 'text/html', body: forbiddenBody(p) };
    return {
      status: 404, view: 'debug', type: 'text/html',
      body: debugPage(404, 'Symfony\\Component\\HttpKernel\\Exception\\NotFoundHttpException', 'No route found for "' + method + ' ' + p + '"',
        WEB_ROOT + 'app/Router.php', 142, method + ' ' + p)
    };
  }

  function request(path, opts) {
    const o = opts || {};
    let method = String(o.method || 'GET').toUpperCase();
    if (method !== 'HEAD' && method !== 'POST') method = 'GET';
    let p = typeof path === 'string' && path ? path : '/';
    let query = typeof o.query === 'string' ? o.query : '';
    const q = p.indexOf('?');
    if (q !== -1) { if (!query) query = p.slice(q + 1); p = p.slice(0, q); }
    if (!p.startsWith('/')) p = '/' + p;
    const r = route(p, method, query.replace(/^\?/, ''), o.form);
    const headers = [
      ['Date', 'Sat, 31 Oct 2026 09:00:00 GMT'],
      ['Server', SERVER],
      ['X-Powered-By', POWERED_BY],
      ['Content-Length', String(r.body.length)],
      ['Content-Type', r.type + '; charset=UTF-8']
    ];
    return {
      status: r.status,
      statusText: STATUS_TEXT[r.status],
      headers,
      body: method === 'HEAD' ? '' : r.body,
      view: r.view,
      page: r.page
    };
  }

  /* ---------- terminal ---------- */

  function resolveTarget(arg) {
    const u = parseUrl(arg);
    if (!u) return { error: 'empty' };
    if (u.host !== HOST) return { error: 'host', host: u.host };
    return { url: u };
  }

  const CURL_VALUE_SHORT = 'XHdoAbu';
  const CURL_VALUE_LONG = ['--request', '--header', '--data', '--data-raw', '--data-binary', '--data-urlencode', '--output', '--user-agent', '--cookie', '--user'];

  function curlCmd(args) {
    let headersOnly = false;
    let include = false;
    let method = null;
    let data = null;
    let target = null;
    const CURL_USAGE = ["curl: try 'curl --help' for more information"];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a.startsWith('--') && a.length > 2) {
        if (a === '--head') headersOnly = true;
        else if (a === '--include') include = true;
        else if (CURL_VALUE_LONG.includes(a)) {
          const v = args[++i];
          if (a === '--request') method = v;
          else if (a.startsWith('--data')) data = v === undefined ? '' : v;
        }
      } else if (a.startsWith('-') && a.length > 1) {
        for (let j = 1; j < a.length; j++) {
          const c = a[j];
          if (c === 'I') headersOnly = true;
          else if (c === 'i') include = true;
          else if (CURL_VALUE_SHORT.includes(c)) {
            const rest = a.slice(j + 1);
            const v = rest !== '' ? rest : args[++i];
            if (c === 'X') method = v;
            else if (c === 'd') data = v === undefined ? '' : v;
            break;
          }
        }
      } else if (target === null) target = a;
    }
    if (target === null) return { lines: CURL_USAGE };
    const t = resolveTarget(target);
    if (t.error === 'empty') return { lines: CURL_USAGE };
    if (t.error === 'host') return { lines: ['curl: (6) Could not resolve host: ' + t.host] };
    let m = method === null || method === undefined ? (data !== null ? 'POST' : 'GET') : String(method).toUpperCase();
    if (m === 'HEAD') headersOnly = true;
    else if (m !== 'GET' && m !== 'POST') return { lines: ["curl: this lab's curl supports GET, HEAD (-I) and POST (-d)"] };
    if (headersOnly) m = 'HEAD';
    const form = {};
    if (data !== null) new URLSearchParams(data).forEach((v, k) => { form[k] = v; });
    const res = request(t.url.path, { method: m, query: t.url.query, form });
    const headLines = ['HTTP/1.1 ' + res.status + ' ' + res.statusText].concat(res.headers.map((h) => h[0] + ': ' + h[1]));
    const bodyLines = res.body.replace(/\n$/, '').split('\n');
    let lines;
    if (headersOnly) lines = headLines;
    else if (include) lines = headLines.concat([''], bodyLines);
    else lines = bodyLines;
    return { lines, visited: { path: t.url.path, view: res.view, headersOnly } };
  }

  function gobusterStatus(name) {
    const status = request('/' + name).status;
    if (status === 404) return null;
    if (REDIRECT_DIRS.includes(name)) return 301;
    return status;
  }

  function gobusterCmd(args) {
    let url = null;
    let wordlist = null;
    let mode = null;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-u' || a === '--url') { url = args[i + 1] !== undefined ? args[++i] : ''; }
      else if (a === '-w' || a === '--wordlist') { wordlist = args[i + 1] !== undefined ? args[++i] : ''; }
      else if (!a.startsWith('-') && mode === null) mode = a;
    }
    if (mode !== 'dir') return { lines: [mode ? 'Error: unknown mode: ' + mode : 'Error: please specify a mode, e.g. gobuster dir -u <url> -w common.txt'] };
    if (!url) return { lines: ['Error: required flag(s) "url" not set'] };
    if (!wordlist) return { lines: ['Error: required flag(s) "wordlist" not set'] };
    if (!/(^|\/)common\.txt$/.test(wordlist)) return { lines: ['Error: error on parsing arguments: wordlist file "' + wordlist + '" does not exist: no such file or directory'] };
    const t = resolveTarget(url);
    if (t.error) {
      const h = t.host || url;
      return { lines: ['Error: error on running gobuster: unable to connect to ' + url + ': Get "' + url + '": dial tcp: lookup ' + h + ': no such host'] };
    }
    const base = 'http://' + HOST;
    const lines = [
      '===============================================================',
      'Gobuster v3.6',
      'by OJ Reeves (@TheColonial) & Christian Mehlmauer (@firefart)',
      '===============================================================',
      '[+] Url:                     ' + base,
      '[+] Method:                  GET',
      '[+] Threads:                 10',
      '[+] Wordlist:                ' + wordlist,
      '[+] Negative Status codes:   404',
      '[+] Timeout:                 10s',
      '===============================================================',
      'Starting gobuster in directory enumeration mode',
      '==============================================================='
    ];
    WORDLIST.forEach((name) => {
      const st = gobusterStatus(name);
      if (st === null) return;
      let line = ('/' + name).padEnd(22) + '(Status: ' + st + ')';
      if (st === 301) line += ' [Size: ' + (300 + name.length) + '] [--> ' + base + '/' + name + '/]';
      else line += ' [Size: ' + (st === 200 ? request('/' + name).body.length : 277) + ']';
      lines.push(line);
    });
    lines.push('===============================================================', 'Finished', '===============================================================');
    return { lines };
  }

  function helpLines() {
    return [
      'Available commands:',
      '  curl <url>                              fetch a page and print the body',
      '  curl -I <url>                           fetch only the response headers',
      '  curl -X POST -d "a=b" <url>             send a form (POST)',
      '  gobuster dir -u <url> -w common.txt     look for hidden directories and files',
      '  clear                                   clear the terminal',
      '  help                                    show this list'
    ];
  }

  // Splits on whitespace; single or double quotes group words (quotes removed).
  function tokenise(str) {
    const out = [];
    let cur = '';
    let has = false;
    let quote = null;
    for (const ch of str) {
      if (quote) { if (ch === quote) quote = null; else cur += ch; }
      else if (ch === '"' || ch === "'") { quote = ch; has = true; }
      else if (/\s/.test(ch)) { if (has || cur) out.push(cur); cur = ''; has = false; }
      else cur += ch;
    }
    if (has || cur) out.push(cur);
    return out;
  }

  function runCommand(line) {
    try {
      const parts = tokenise(String(line === undefined || line === null ? '' : line));
      if (!parts.length) return { lines: [] };
      const cmd = parts[0];
      const args = parts.slice(1);
      if (cmd === 'help') return { lines: helpLines() };
      if (cmd === 'clear') return { lines: [], clear: true };
      if (cmd === 'curl') return curlCmd(args);
      if (cmd === 'gobuster') return gobusterCmd(args);
      return { lines: ['bash: ' + cmd + ': command not found'] };
    } catch (e) {
      return { lines: ['bash: error: could not run that command'] };
    }
  }

  const MisconfigSim = { HOST, ADMIN_USER, ADMIN_PASS, FLAG, WORDLIST, parseUrl, request, runCommand };

  if (typeof window !== 'undefined') window.MisconfigSim = MisconfigSim;
  if (typeof module !== 'undefined' && module.exports) module.exports = MisconfigSim;
})();

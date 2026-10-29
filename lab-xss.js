/* XSS labs — shared engine.
   XssLab.inject(el, html, mode) puts untrusted HTML into the page the way the vulnerable
   site would, but never runs it: <script> elements and on* handlers are taken out and
   replayed by a tiny interpreter that only understands alert/confirm/prompt with literal,
   document.cookie, document.domain or location arguments. Dialogs look like Chrome's.
   DevTools.show(...) renders HTML in the docked panel with the injected part marked. */
(function () {
  'use strict';

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  // ─── Page environment (set by each lab) ───────────────────────────────────────
  var env = { host: 'localhost', cookie: '', url: '' };
  var listeners = [];

  // ─── Interpreter ─────────────────────────────────────────────────────────────
  function splitPlus(s) {
    var parts = [], cur = '', q = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (q) { if (c === q) q = ''; cur += c; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; cur += c; continue; }
      if (c === '+') { parts.push(cur); cur = ''; continue; }
      cur += c;
    }
    parts.push(cur);
    return parts;
  }

  /** Value of one argument expression, or undefined when real JS would throw. */
  function value(expr) {
    expr = expr.trim();
    if (expr === '') return '';
    var parts = splitPlus(expr);
    if (parts.length > 1) {
      var out = '';
      for (var i = 0; i < parts.length; i++) { var v = value(parts[i]); if (v === undefined) return undefined; out += v; }
      return out;
    }
    var m;
    if (/^-?\d+(\.\d+)?$/.test(expr)) return String(Number(expr));
    if ((m = expr.match(/^(['"`])([\s\S]*)\1$/))) return m[2];
    var origin = 'http://' + env.host;
    var known = {
      'document.cookie': env.cookie, 'document.domain': env.host,
      'origin': origin, 'window.origin': origin, 'location.origin': origin,
      'location': env.url, 'location.href': env.url, 'window.location': env.url, 'document.URL': env.url
    };
    return Object.prototype.hasOwnProperty.call(known, expr) ? known[expr] : undefined;
  }

  /** Runs a script body and queues one dialog per alert/confirm/prompt call. */
  function run(code) {
    var re = /\b(alert|confirm|prompt)\s*(?:\(([^()]*)\)|`([^`]*)`)/g, m, calls = [];
    while ((m = re.exec(code))) {
      var v = m[3] !== undefined ? m[3] : value(m[2] || '');
      if (v === undefined) break; // ReferenceError: the rest of the script never runs
      calls.push({ kind: m[1], msg: v });
    }
    calls.forEach(dialog);
    listeners.forEach(function (fn) { fn(code, calls); });
    return calls;
  }

  // ─── Chrome-style dialogs, one at a time ─────────────────────────────────────
  var queue = [], open = false;
  function dialog(call) { queue.push(call); if (!open) next(); }
  function next() {
    var call = queue.shift();
    if (!call) { open = false; return; }
    open = true;
    var vp = document.querySelector('.br-viewport');
    var scrim = document.createElement('div');
    scrim.className = 'xd-scrim';
    var box = document.createElement('div');
    box.className = 'xd';
    box.setAttribute('role', 'alertdialog');
    box.innerHTML = '<div class="xd-host">' + esc(env.host) + ' says</div><div class="xd-msg"></div>'
      + (call.kind === 'prompt' ? '<input type="text">' : '')
      + '<div class="xd-btns">' + (call.kind === 'alert' ? '' : '<button class="xd-cancel">Cancel</button>') + '<button class="xd-ok">OK</button></div>';
    box.querySelector('.xd-msg').textContent = call.msg;
    function close() { scrim.remove(); box.remove(); document.removeEventListener('keydown', key, true); setTimeout(next, 60); }
    function key(e) { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); close(); } }
    box.querySelectorAll('button').forEach(function (b) { b.onclick = close; });
    document.addEventListener('keydown', key, true);
    vp.appendChild(scrim);
    vp.appendChild(box);
    box.querySelector('.xd-ok').focus();
  }

  // ─── Rendering untrusted HTML ────────────────────────────────────────────────
  var DROP = { script: 1, style: 1, link: 1, meta: 1, base: 1, object: 1, embed: 1, frame: 1, frameset: 1, template: 1 };
  var IMAGEISH = /\.(png|jpe?g|gif|webp|svg|ico)(\?.*)?$/i;

  /**
   * mode 'server': the HTML arrived in the server's response, so inline scripts run.
   * mode 'innerHTML': the page's own JS assigned it to innerHTML, so <script> stays inert.
   * Returns { elements, scripts, handlers } counts.
   */
  function inject(target, html, mode) {
    var tpl = document.createElement('template');
    tpl.innerHTML = html;
    var auto = [], stats = { elements: 0, scripts: 0, handlers: 0 };
    Array.prototype.slice.call(tpl.content.querySelectorAll('*')).forEach(function (el) {
      var tag = el.localName;
      stats.elements++;
      if (tag === 'script') {
        stats.scripts++;
        if (mode === 'server' && !el.hasAttribute('src')) auto.push(el.textContent);
      }
      if (tag === 'iframe') {
        var fsrc = (el.getAttribute('src') || '').trim();
        if (/^javascript:/i.test(fsrc)) auto.push(decodeJs(fsrc));
        var blank = document.createElement('div');
        blank.style.cssText = 'display:inline-block;width:300px;height:150px;max-width:100%;border:2px inset #ccc;background:#fff;vertical-align:middle';
        el.replaceWith(blank);
        return;
      }
      if (DROP[tag]) { el.remove(); return; }
      var origSrc = el.getAttribute('src');
      Array.prototype.slice.call(el.attributes).forEach(function (a) {
        var name = a.name.toLowerCase(), val = a.value;
        if (name.indexOf('on') === 0) {
          stats.handlers++;
          el.removeAttribute(a.name);
          var ev = name.slice(2);
          if (fires(el, ev, origSrc)) auto.push(val);
          else listen(el, ev, val);
        } else if (/^(href|src|action|formaction|xlink:href)$/.test(name) && /^\s*javascript:/i.test(val)) {
          el.removeAttribute(a.name);
          if (name === 'href' || name === 'xlink:href') { el.setAttribute('href', '#'); listen(el, 'click', decodeJs(val)); }
        } else if (name === 'srcdoc' || ((name === 'src' || name === 'href' || name === 'action') && /^\s*[a-z][\w+.-]*:|^\s*\/\//i.test(val))) {
          el.removeAttribute(a.name); // nothing leaves the lab
        } else if (name === 'style' && /position|url\s*\(|expression/i.test(val)) {
          el.removeAttribute(a.name);
        }
      });
      if (tag === 'script') el.remove();
    });
    target.replaceChildren(tpl.content);
    if (auto.length) setTimeout(function () { auto.forEach(run); }, 120);
    return stats;
  }

  function decodeJs(url) {
    var code = url.trim().replace(/^javascript:/i, '');
    try { return decodeURIComponent(code); } catch (e) { return code; }
  }

  /** Events the browser would fire on its own, without the user doing anything. */
  function fires(el, ev, src) {
    var tag = el.localName;
    if (ev === 'error') return /^(img|image|video|audio|source|input|object)$/.test(tag) && !(src && IMAGEISH.test(src));
    if (ev === 'load') return tag === 'svg' || ((tag === 'img' || tag === 'image') && !!src && IMAGEISH.test(src));
    if (ev === 'toggle') return tag === 'details' && el.hasAttribute('open');
    if (ev === 'focus' || ev === 'focusin') return el.hasAttribute('autofocus');
    return false;
  }

  function listen(el, ev, code) {
    el.addEventListener(ev, function (e) { if (ev === 'click') e.preventDefault(); run(code); });
  }

  // ─── DevTools dock ───────────────────────────────────────────────────────────
  function segments(src) {
    var segs = [], re = /<!--[\s\S]*?-->|<\/?[A-Za-z][^>]*>?|[^<]+|</g, m;
    while ((m = re.exec(src))) {
      var t = m[0], at = m.index;
      if (t.indexOf('<!--') === 0) segs.push([at, at + t.length, 'vs-cm']);
      else if (/^<\/?[A-Za-z]/.test(t)) tagSegments(t, at, segs);
      else segs.push([at, at + t.length, '']);
    }
    return segs;
  }
  function tagSegments(t, at, segs) {
    var head = t.match(/^<\/?[A-Za-z][\w:-]*/)[0];
    segs.push([at, at + head.length, 'vs-tg']);
    var pos = at + head.length;
    var re = /(\s+)|(\/?>)|([^\s=>\/]+)(?:(\s*=\s*)("[^"]*"?|'[^']*'?|[^\s>]*))?|([\s\S])/g, m;
    var rest = t.slice(head.length);
    while ((m = re.exec(rest))) {
      var parts = [[m[1], ''], [m[2], 'vs-tg'], [m[3], 'vs-an'], [m[4], ''], [m[5], 'vs-av'], [m[6], '']];
      parts.forEach(function (p) { if (p[0]) { segs.push([pos, pos + p[0].length, p[1]]); pos += p[0].length; } });
    }
  }

  /** marks: [[start, end, 'safe'?], ...] character ranges of src to highlight */
  function highlight(src, marks) {
    var out = '';
    segments(src).forEach(function (s) {
      var cuts = [s[0], s[1]];
      marks.forEach(function (mk) { [mk[0], mk[1]].forEach(function (c) { if (c > s[0] && c < s[1]) cuts.push(c); }); });
      cuts.sort(function (a, b) { return a - b; });
      for (var i = 0; i < cuts.length - 1; i++) {
        var a = cuts[i], b = cuts[i + 1];
        if (a === b) continue;
        var text = esc(src.slice(a, b));
        if (s[2]) text = '<span class="' + s[2] + '">' + text + '</span>';
        var mk = marks.filter(function (k) { return a >= k[0] && b <= k[1]; })[0];
        if (mk) text = '<mark class="vs-inj' + (mk[2] ? ' ' + mk[2] : '') + '">' + text + '</mark>';
        out += text;
      }
    });
    return out;
  }

  /** Finds every occurrence of each needle: [[needle, 'safe'?], ...] */
  function find(src, needles) {
    var marks = [];
    needles.forEach(function (n) {
      if (!n[0]) return;
      var i = 0;
      while ((i = src.indexOf(n[0], i)) !== -1) { marks.push([i, i + n[0].length, n[1]]); i += n[0].length; }
    });
    return marks;
  }

  var dock = document.getElementById('devtools');
  function setOpen(o) {
    dock.classList.toggle('open', o);
    document.getElementById('dtChev').textContent = o ? '▾ Hide' : '▴ Show';
  }

  window.DevTools = {
    /** opts: { tab, path, src, needles, preview } */
    show: function (opts) {
      document.querySelectorAll('.dt-tab').forEach(function (t) { t.classList.toggle('on', t.textContent === opts.tab); });
      document.getElementById('dtPath').innerHTML = esc(opts.path) + (opts.preview ? ' <span class="dt-pill">Preview of your input, not sent yet</span>' : '');
      var n = opts.src.split('\n').length, g = [];
      for (var i = 1; i <= n; i++) g.push(i);
      var body = document.getElementById('dtBody');
      body.innerHTML = '<div class="gutter">' + g.join('\n') + '</div><pre>' + highlight(opts.src, find(opts.src, opts.needles || [])) + '</pre>';
      var mark = body.querySelector('mark');
      if (mark) body.scrollTop = Math.max(0, mark.offsetTop - 60);
    },
    toggle: function () { setOpen(!dock.classList.contains('open')); }
  };

  window.XssLab = {
    env: env,
    esc: esc,
    inject: inject,
    run: run,
    /** fn(code, calls) after any script or handler runs */
    onRun: function (fn) { listeners.push(fn); }
  };

  // Injected links and forms must never navigate the lab window away
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.target-body a')) e.preventDefault(); });
  document.addEventListener('submit', function (e) { if (e.target.closest('.target-body')) e.preventDefault(); });

  setOpen(true);
})();

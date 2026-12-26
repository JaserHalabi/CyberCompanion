/* Burp module labs — shared message editor and response viewer.
   Included at the end of <body>, right before each lab's own script. The labs keep reading and writing
   burpEditor.value and responseBody.textContent; the setters below re-render
   the line numbers and Burp-style highlighting whenever those change. */
(function () {
  'use strict';

  var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.86 Safari/537.36';

  function esc(s) {
    return s.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; });
  }
  function span(cls, s) { return '<span class="' + cls + '">' + esc(s) + '</span>'; }

  function hlPairs(s, sep) {
    return s.split(sep).map(function (part) {
      var i = part.indexOf('=');
      if (i < 0) return esc(part);
      var lead = part.match(/^\s*/)[0];
      return esc(lead) + span('hl-pn', part.slice(lead.length, i)) + '=' + span('hl-pv', part.slice(i + 1));
    }).join(sep);
  }

  function hlJson(s) {
    var out = '', last = 0, re = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?)|\b(true|false|null)\b/g, m;
    while ((m = re.exec(s))) {
      out += esc(s.slice(last, m.index));
      if (m[1] && m[2]) out += span('hl-pn', m[1]) + esc(m[2]);
      else out += span('hl-pv', m[0]);
      last = re.lastIndex;
    }
    return out + esc(s.slice(last));
  }

  function hlHttp(text) {
    var lines = text.split('\n'), inBody = false, isJson = /^[\s]*[{[]/m.test(text.split('\n\n').slice(1).join('\n\n'));
    return lines.map(function (line, i) {
      if (inBody) return isJson ? hlJson(line) : (/^[^\s=&]+=/.test(line) ? hlPairs(line, '&') : esc(line));
      if (i === 0) {
        var r = line.match(/^([A-Z]+) (\S+) (HTTP\/[\d.]+)$/);
        if (r) {
          var q = r[2].indexOf('?');
          var path = q < 0 ? esc(r[2]) : esc(r[2].slice(0, q + 1)) + hlPairs(r[2].slice(q + 1), '&');
          return span('hl-m', r[1]) + ' ' + path + ' ' + span('hl-v', r[3]);
        }
        var s = line.match(/^(HTTP\/[\d.]+) (.*)$/);
        if (s) return span('hl-v', s[1]) + ' ' + span('hl-st', s[2]);
        return esc(line);
      }
      if (line === '') { inBody = true; return ''; }
      var h = line.match(/^([^:\s][^:]*):(.*)$/);
      if (!h) return esc(line);
      var val = /^(cookie|set-cookie)$/i.test(h[1]) ? hlPairs(h[2], ';') : esc(h[2]);
      return span('hl-hn', h[1]) + ':' + val;
    }).join('\n');
  }

  function numbers(n) {
    var a = [];
    for (var i = 1; i <= n; i++) a.push(i);
    return a.join('\n');
  }

  function setupEditor(ta) {
    var editor = ta.closest('.msg-editor');
    var gutter = editor.querySelector('.gutter');
    var pre = editor.querySelector('.code-hl');
    var desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    function sync() {
      pre.scrollTop = ta.scrollTop;
      pre.scrollLeft = ta.scrollLeft;
      gutter.scrollTop = ta.scrollTop;
    }
    function render() {
      var v = desc.get.call(ta);
      pre.innerHTML = hlHttp(v) + '\n ';
      gutter.textContent = v ? numbers(v.split('\n').length) : '';
      sync();
    }
    Object.defineProperty(ta, 'value', {
      configurable: true,
      get: function () { return desc.get.call(this); },
      set: function (v) { desc.set.call(this, v); this.scrollTop = 0; render(); }
    });
    ta.addEventListener('input', render);
    ta.addEventListener('scroll', sync);
    render();
  }

  function setupViewer(el) {
    var desc = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
    var raw = '';
    function render() {
      if (!raw) {
        el.innerHTML = '<div class="rv-empty">' + esc(el.getAttribute('data-empty') || '') + '</div>';
        return;
      }
      el.innerHTML = '<div class="gutter">' + numbers(raw.split('\n').length) + '</div><pre>' + hlHttp(raw) + '</pre>';
      el.scrollTop = 0;
    }
    Object.defineProperty(el, 'textContent', {
      configurable: true,
      get: function () { return raw; },
      set: function (v) { raw = v == null ? '' : String(v); render(); }
    });
    raw = desc.get.call(el).trim();
    render();
  }

  /** Builds a raw HTTP response with realistic headers and a correct Content-Length. */
  function response(status, body, contentType, extra) {
    var len = new TextEncoder().encode(body).length;
    return 'HTTP/1.1 ' + status + '\n'
      + 'Date: ' + new Date().toUTCString() + '\n'
      + 'Server: nginx/1.24.0\n'
      + 'Content-Type: ' + (contentType || 'application/json; charset=utf-8') + '\n'
      + 'Content-Length: ' + len + '\n'
      + (extra ? extra + '\n' : '')
      + 'Connection: keep-alive\n'
      + '\n'
      + body;
  }

  window.BurpUI = { UA: UA, response: response };

  var ta = document.getElementById('burpEditor');
  var rb = document.getElementById('responseBody');
  if (ta) setupEditor(ta);
  if (rb) setupViewer(rb);
})();

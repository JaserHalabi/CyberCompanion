/* SQL injection labs — shared query log.
   Renders the database server's general query log under the browser. Labs call
   QueryLog.record(sql, result) after each request and QueryLog.preview(sql)
   while the user types, so the SQL their input builds is visible live. */
(function () {
  'use strict';

  var el = document.getElementById('qlog');
  var body = document.getElementById('qlogBody');
  var chev = document.getElementById('qlogChev');
  var EMPTY = '<div class="qlog-empty">Waiting for queries&hellip; submit a form on the site.</div>';
  var conn = 40 + Math.floor(Math.random() * 40);
  var entries = [];

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  /* Highlights one SQL statement. String literals are cut out first so keywords
     inside a user's quoted input stay plain text, the same way a client would show them. */
  function highlight(sql) {
    var out = '', i = 0;
    var re = /'(?:[^']|'')*'?|--[^\n]*|#[^\n]*/g, m;
    function words(s) {
      return esc(s)
        .replace(/\b(SELECT|FROM|WHERE|AND|OR|UNION|ALL|LIKE|ORDER|BY|LIMIT|NULL|AS)\b/gi, '<span class="ql-kw">$1</span>')
        .replace(/\b(users|products)\b/g, '<span class="ql-tbl">$1</span>');
    }
    while ((m = re.exec(sql))) {
      out += words(sql.slice(i, m.index));
      out += '<span class="' + (m[0][0] === "'" ? 'ql-str' : 'ql-cmt') + '">' + esc(m[0]) + '</span>';
      i = re.lastIndex;
    }
    return out + words(sql.slice(i));
  }

  function stamp() {
    return new Date().toISOString().replace('Z', '000Z');
  }

  function entryHtml(e) {
    return '<div class="ql-entry"><div class="ql-meta' + (e.live ? ' live' : '') + '">' + esc(e.meta) + '</div>'
      + '<div>' + highlight(e.sql) + '</div>'
      + (e.res ? '<div class="ql-res ' + (e.cls || '') + '">' + esc(e.res) + '</div>' : '')
      + '</div>';
  }

  function render(live) {
    var list = live ? entries.concat([live]) : entries;
    body.innerHTML = list.length ? list.map(entryHtml).join('') : EMPTY;
    body.scrollTop = body.scrollHeight;
  }

  function setOpen(open) {
    el.classList.toggle('open', open);
    chev.textContent = open ? '▾ Hide' : '▴ Show';
  }

  /* MySQL quotes the query from the start of the string literal it could not close */
  function syntaxError(sql) {
    var start = -1;
    for (var i = 0; i < sql.length; i++) {
      if (sql[i] !== "'") continue;
      if (start < 0) start = i;
      else if (sql[i + 1] === "'") i++;
      else start = -1;
    }
    return "You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near '" + (start < 0 ? sql : sql.slice(start)) + "' at line 1";
  }

  window.QueryLog = {
    syntaxError: syntaxError,
    /** result: { res: 'text after the query', cls: 'ok' | 'err' | '' } */
    record: function (sql, result) {
      entries.push({ meta: stamp() + '   ' + conn + ' Query', sql: sql, res: result.res, cls: result.cls });
      if (entries.length > 12) entries.shift();
      render();
    },
    preview: function (sql) {
      render({ meta: '-- live: the query your input builds (not sent until you submit)', sql: sql, live: true });
    },
    toggle: function () { setOpen(!el.classList.contains('open')); },
    isOpen: function () { return el.classList.contains('open'); },
    clear: function () { entries = []; render(); setOpen(true); }
  };

  setOpen(true);
  render();
})();

/* Hlibz.McpDocs — docs page for MCP servers, with an optional try-it console. No dependencies. Served as a file, or inlined by a static
   export under a CSP that allows it by hash. */
(function () {
  'use strict';

  var root = document.documentElement;
  var THEME_KEY = 'mcp-docs-theme';
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  // A static export opens in the theme it was saved with. Its storage is shared with every other file opened from
  // disk, so a choice saved there would override that; the file neither reads nor writes one.
  var STATIC = root.hasAttribute('data-static');
  var saved = STATIC ? null : store(THEME_KEY);
  if (saved === 'dark' || saved === 'light') root.setAttribute('data-theme', saved);
  else if (saved === 'system') root.removeAttribute('data-theme'); // also overrides a light or dark DefaultColorMode

  document.addEventListener('DOMContentLoaded', init);

  // ---------------------------------------------------------------- helpers
  function el(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'html') n.innerHTML = v; // only ever fed by md(), which escapes first
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) append(n, arguments[i]);
    return n;
  }
  function append(n, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(n, x); }); return; }
    n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // Small, safe Markdown subset. Inline: **bold**, *italic*, `code`, [text](https://…)
  function inline(s) {
    var codes = [];
    s = esc(s).replace(/`([^`]+)`/g, function (_, c) { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
         .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
         .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)\u0001]+)\)/g, '<a href="$2" rel="noopener noreferrer" target="_blank">$1</a>');
    return s.replace(/\u0000(\d+)\u0000/g, function (_, i) { return '<code>' + codes[+i] + '</code>'; });
  }
  // Blocks: paragraphs (a line break is a space, as in Markdown; two spaces or a backslash before it keep it),
  // headings, fenced code, bullet and numbered lists with wrapped lines and nesting. Everything ends up in inline() or
  // esc(), which escape first.
  var MD_ITEM = /^( *)([-*+]|\d{1,9}[.)]) +(\S.*)$/, MD_HEADING = /^ {0,3}#{1,6} +(.*?)(?: +#+)? *$/, MD_FENCE = /^( *)(`{3,}|~{3,})[^`]*$/;
  function md(text) {
    if (!text) return '';
    return mdBlocks(String(text).replace(/[\u0000\u0001]/g, '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), 0);
  }
  function mdBlocks(lines, depth) {
    var out = '', para = [], i = 0, m;
    function flush() {
      if (para.length) out += '<p>' + inline(para.join('').trim()).replace(/\u0001/g, '<br>') + '</p>';
      para = [];
    }
    while (i < lines.length) {
      var line = lines[i];
      if (!line.trim()) { flush(); i++; continue; }
      if ((m = MD_FENCE.exec(line))) {
        flush();
        var code = [], indent = new RegExp('^ {0,' + m[1].length + '}'), end = new RegExp('^ *' + m[2].charAt(0) + '{' + m[2].length + ',} *$');
        for (i++; i < lines.length && !end.test(lines[i]); i++) code.push(lines[i].replace(indent, ''));
        i++;
        out += '<pre><code>' + esc(code.join('\n')) + '</code></pre>';
        continue;
      }
      if ((m = MD_HEADING.exec(line))) { flush(); out += '<p class="md-h">' + inline(m[1]) + '</p>'; i++; continue; }
      // A number in the middle of a paragraph starts a list only when it is 1: "… in\n2024. Then …" is a sentence.
      if (depth < 8 && (m = MD_ITEM.exec(line)) && (!para.length || !/^\d/.test(m[2]) || parseInt(m[2], 10) === 1)) {
        flush();
        var list = mdList(lines, i, m, depth);
        out += list.html; i = list.next;
        continue;
      }
      para.push(line.trim().replace(/\\$/, '') + (/( {2,}|\\)$/.test(line) ? '\u0001' : ' '));
      i++;
    }
    flush();
    return out;
  }
  function mdList(lines, i, first, depth) {
    var base = first[1].length, ordered = /^\d/.test(first[2]), items = [], item = null, offset = 0, m;
    for (; i < lines.length; i++) {
      var line = lines[i], indent = /^ */.exec(line)[0].length;
      if (!line.trim()) {
        // A blank line ends the list unless what follows still belongs to it.
        var next = i + 1;
        while (next < lines.length && !lines[next].trim()) next++;
        var n = next < lines.length ? MD_ITEM.exec(lines[next]) : null;
        if (next < lines.length && (/^ */.exec(lines[next])[0].length > base + 1 || (n && /^\d/.test(n[2]) === ordered && n[1].length >= base))) { item.push(''); continue; }
        break;
      }
      m = MD_ITEM.exec(line);
      if (m && indent <= base + 1) {
        if (/^\d/.test(m[2]) !== ordered || indent < base) break;
        offset = line.length - m[3].length;
        items.push(item = [m[3]]);
      } else if (indent > base + 1) item.push(line.slice(Math.min(indent, m ? base + 2 : offset)));
      else if (!item[item.length - 1].trim() || MD_HEADING.test(line) || MD_FENCE.test(line)) break;
      else item.push(line); // a wrapped line that wasn't indented
    }
    var start = ordered ? parseInt(first[2], 10) : 1, tag = ordered ? 'ol' : 'ul';
    return { next: i, html: '<' + tag + (start !== 1 ? ' start="' + start + '"' : '') + '>' + items.map(function (x) {
      return '<li>' + mdBlocks(x, depth + 1).replace(/^<p>([\s\S]*?)<\/p>/, '$1') + '</li>'; // no paragraph around an item's first text
    }).join('') + '</' + tag + '>' };
  }
  function mdEl(tag, cls, text) { return text ? el(tag, { class: cls ? cls + ' md' : 'md', html: md(text) }) : null; }

  function highlight(json) {
    var frag = document.createDocumentFragment();
    var re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
    var last = 0, m;
    while ((m = re.exec(json))) {
      if (m.index > last) frag.appendChild(document.createTextNode(json.slice(last, m.index)));
      var cls = m[1] ? (m[2] ? 'k' : 's') : m[3] ? 'b' : 'n';
      frag.appendChild(el('span', { class: cls, text: m[1] || m[0] }));
      if (m[2]) frag.appendChild(document.createTextNode(m[2]));
      last = re.lastIndex;
    }
    if (last < json.length) frag.appendChild(document.createTextNode(json.slice(last)));
    return frag;
  }
  function codeBlock(text, isJson) { var pre = el('pre', { class: 'code' }); append(pre, isJson ? highlight(text) : text); return pre; }

  // Foldable JSON with an editor-style gutter. Indentation and newlines stay real text and the controls
  // carry none (chevrons are CSS, the "n keys" pill is hidden while open and unselectable), so selecting
  // expanded JSON copies valid JSON. Alt+click folds or unfolds a node with everything inside it.
  function setFold(f, open) { f.classList.toggle('shut', !open); f.firstChild.setAttribute('aria-expanded', String(open)); }
  function jsonView(value) {
    value = JSON.parse(JSON.stringify(value === undefined ? null : value));
    function line(key, v, ind, comma) {
      var head = [ind, key != null ? [el('span', { class: 'k', text: JSON.stringify(key) }), ': '] : null];
      if (v === null || typeof v !== 'object')
        return [head, el('span', { class: typeof v === 'string' ? 's' : typeof v === 'number' ? 'n' : 'b', text: JSON.stringify(v) }), comma];
      var arr = Array.isArray(v), entries = arr ? v.map(function (x) { return [null, x]; }) : Object.keys(v).map(function (k) { return [k, v[k]]; });
      var open = arr ? '[' : '{', close = arr ? ']' : '}';
      if (!entries.length) return [head, open + close, comma];
      var inner = el('span', { class: 'j-in' });
      entries.forEach(function (e, i) { append(inner, ['\n', line(e[0], e[1], ind + '  ', i < entries.length - 1 ? ',' : '')]); });
      append(inner, '\n' + ind);
      var n = entries.length, count = n + (arr ? (n === 1 ? ' item' : ' items') : (n === 1 ? ' key' : ' keys'));
      return el('span', { class: 'j-fold' },
        el('button', { type: 'button', class: 'j-tog', 'aria-expanded': 'true', 'aria-label': key != null ? key + ' (' + count + ')' : count, title: 'Fold (Alt+click: everything inside)' }),
        head, open, inner, el('button', { type: 'button', class: 'j-sum', tabindex: '-1', text: count, title: 'Unfold' }), close, comma);
    }
    var pre = el('pre', { class: 'code json' }, line(null, value, '', ''));
    pre.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.j-tog, .j-sum');
      if (!b) return;
      var f = b.parentNode, open = f.classList.contains('shut');
      setFold(f, open);
      if (e.altKey) f.querySelectorAll('.j-fold').forEach(function (c) { setFold(c, open); });
      if (open && b.classList.contains('j-sum')) f.firstChild.focus({ preventScroll: true });
    });
    return pre;
  }

  // navigator.clipboard exists only in a secure context (https, localhost). Over plain http, or when it refuses,
  // copy through a hidden textarea. Resolves to whether the text was copied.
  function copyText(t) {
    if (window.isSecureContext && navigator.clipboard && navigator.clipboard.writeText)
      return navigator.clipboard.writeText(t).then(function () { return true; }, function () { return legacyCopy(t); });
    return Promise.resolve(legacyCopy(t));
  }
  function legacyCopy(t) {
    var focused = document.activeElement, ok = false;
    var ta = el('textarea', { class: 'copy-buf', readonly: true, 'aria-hidden': 'true', tabindex: '-1' });
    ta.value = t;
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    if (focused && focused.focus) focused.focus({ preventScroll: true });
    return ok;
  }
  // The same for text that has to be fetched first. The clipboard takes a promise, which keeps the click's permission
  // while it loads (Safari refuses a write that starts later).
  function copyLater(load) {
    var text = load(), written = null;
    if (window.isSecureContext && window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      try {
        written = navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(function (t) { return new Blob([t], { type: 'text/plain' }); }) })]);
      } catch (e) { written = null; } // an older ClipboardItem takes no promise
    }
    function plain() { return text.then(copyText, function () { return false; }); }
    return written ? written.then(function () { return true; }, plain) : plain();
  }
  // Runs a copy and says how it went, on the button and to screen readers, which don't announce a button's new text.
  var copyStatus = null;
  function copying(b, copied) {
    var label = b._label || (b._label = b.textContent);
    copied.then(function (ok) {
      b.textContent = ok ? 'Copied' : 'Copy failed';
      if (!copyStatus) copyStatus = document.body.appendChild(el('div', { class: 'sr-only', role: 'status' }));
      // Inside an open modal dialog the rest of the page is inert, a live region included.
      (b.closest('dialog') || document.body).appendChild(copyStatus);
      copyStatus.textContent = '';
      requestAnimationFrame(function () { copyStatus.textContent = b.textContent === label ? '' : b.textContent; });
      clearTimeout(b._timer);
      b._timer = setTimeout(function () { b.textContent = label; copyStatus.textContent = ''; }, 1400);
    });
  }
  function copyButton(getText) {
    return el('button', { class: 'btn', type: 'button', text: 'Copy', onclick: function (e) { copying(e.currentTarget, copyText(getText())); } });
  }
  // A sample panel: foldable JSON, Copy, and one Collapse all / Expand all toggle when there is
  // something below the top level to fold. Collapse all keeps the top level open.
  function panelBlock(title, value, extra) {
    var text = JSON.stringify(value, null, 2), pre = jsonView(value);
    var nested = function () { return pre.querySelectorAll('.j-fold .j-fold'); };
    var all = null;
    if (nested().length) {
      var sync = function () {
        all.textContent = [].some.call(nested(), function (f) { return !f.classList.contains('shut'); }) ? 'Collapse all' : 'Expand all';
      };
      all = el('button', { class: 'btn', type: 'button', text: 'Collapse all', onclick: function () {
        var open = all.textContent === 'Expand all';
        setFold(pre.querySelector('.j-fold'), true);
        nested().forEach(function (f) { setFold(f, open); });
        sync();
      } });
      pre.addEventListener('click', sync);
    }
    return [el('div', { class: 'panel-title' }, el('span', { text: title }),
      el('span', { class: 'panel-actions' }, extra, all, copyButton(function () { return text; }))), pre];
  }

  var ICON_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var ICON_MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  var ICON_SYSTEM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>';
  var ICON_DOWNLOAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>';
  var ICON_MENU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  var ICON_LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

  function isDark() {
    var t = root.getAttribute('data-theme');
    return t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  // ---------------------------------------------------------------- JSON Schema
  function lookup(ref, rootSchema) {
    return ref.slice(1).split('/').filter(Boolean).reduce(function (o, p) {
      return o == null ? o : o[p.replace(/~1/g, '/').replace(/~0/g, '~')];
    }, rootSchema);
  }
  // Follows local $refs, then merges allOf. Returns [schema, pointer]: the pointer is where the schema lives in the
  // root (a $ref moves it), which is what recursion is checked against. The SDK refers back by pointer
  // (#/properties/x), so names alone would mix up two fields called x.
  function follow(s, ptr, rootSchema, depth) {
    var guard = 0;
    while (s && typeof s === 'object' && typeof s.$ref === 'string' && s.$ref.charAt(0) === '#' && guard++ < 20) {
      var target = lookup(s.$ref, rootSchema);
      if (!target) break;
      ptr = s.$ref;
      // Siblings of $ref apply too. An empty one allows anything, so it adds nothing: the SDK writes
      // { "$ref": …, "items": {} } for a list it already described, and that must not erase the items.
      var rest = {};
      for (var k in s) {
        var v = s[k];
        if (k === '$ref' || (v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length && target[k] !== undefined)) continue;
        rest[k] = v;
      }
      s = Object.assign({}, target, rest);
    }
    s = s || {};
    if (Array.isArray(s.allOf) && (depth || 0) < 8) s = mergeAllOf(s, ptr, rootSchema, depth || 0);
    return [s, ptr];
  }
  function resolve(s, rootSchema) { return follow(s, '#', rootSchema)[0]; }
  // allOf: every part applies, so its fields, required names and constraints add up. The schema's own keys win.
  function mergeAllOf(s, ptr, rootSchema, depth) {
    var out = {}, props = {}, required = [];
    function add(part, own) {
      Object.keys(part).forEach(function (k) {
        if (k === 'properties') Object.assign(props, part.properties);
        else if (k === 'required') (part.required || []).forEach(function (r) { if (required.indexOf(r) < 0) required.push(r); });
        else if (k !== 'allOf' && (own || out[k] === undefined)) out[k] = part[k];
      });
    }
    s.allOf.forEach(function (p, i) { add(follow(p, ptr + '/allOf/' + i, rootSchema, depth + 1)[0], false); });
    add(s, true);
    if (Object.keys(props).length) { out.properties = props; if (!out.type) out.type = 'object'; }
    if (required.length) out.required = required;
    return out;
  }
  // The name of a $defs type, else null: other refs point at a field (#/properties/x), which is no type name.
  function defName(s) {
    var m = s && typeof s.$ref === 'string' && /^#\/(\$defs|definitions)\/([^/]+)$/.exec(s.$ref);
    return m ? m[2].replace(/~1/g, '/').replace(/~0/g, '~') : null;
  }
  // "#/properties/category/properties/children/items" → "category.children[]", for the reader.
  function pointerPath(ptr) {
    var parts = ptr.slice(1).split('/').filter(Boolean), out = '', i = 0;
    while (parts.length && /^(anyOf|oneOf)$/.test(parts[parts.length - 2])) parts.length -= 2; // nullable wrapper
    for (; i < parts.length; i++) {
      var p = parts[i], next = parts[i + 1];
      if (p === 'properties' && next != null) { out += (out ? '.' : '') + next.replace(/~1/g, '/').replace(/~0/g, '~'); i++; }
      else if (p === 'items') out += '[]';
      else if (p === 'additionalProperties') out += '.<key>';
      else if ((p === 'anyOf' || p === 'oneOf') && next != null) { out += ' (option ' + (+next + 1) + ')'; i++; }
      else if ((p === '$defs' || p === 'definitions') && next != null) { out = next; i++; }
    }
    return out;
  }
  // What a recursion chip says it repeats: the $defs name, the schema's title, else the field it first appeared as.
  function recursionLabel(ptr, rootSchema) {
    var m = /^#\/(\$defs|definitions)\/([^/]+)$/.exec(ptr);
    if (m) return m[2];
    var t = lookup(ptr, rootSchema);
    if (t && typeof t.title === 'string' && t.title) return t.title;
    var path = pointerPath(ptr);
    return 'same as ' + (path || 'the top level');
  }
  function types(s) { var t = s.type; return t == null ? [] : Array.isArray(t) ? t : [t]; }
  function nonNull(s) { return types(s).filter(function (t) { return t !== 'null'; }); }
  function isNullable(s) {
    return types(s).indexOf('null') >= 0 || ['anyOf', 'oneOf'].some(function (k) { return Array.isArray(s[k]) && s[k].some(function (x) { return x && x.type === 'null'; }); });
  }
  function variants(s) {
    var v = s.oneOf || s.anyOf;
    if (!Array.isArray(v)) return null;
    v = v.filter(function (x) { return !(x && x.type === 'null'); });
    return v.length > 1 ? v : null;
  }
  // The non-null options with their pointers, when there are two or more.
  function variantsAt(s, ptr) {
    var key = Array.isArray(s.oneOf) ? 'oneOf' : Array.isArray(s.anyOf) ? 'anyOf' : null;
    if (!key) return null;
    var v = [];
    s[key].forEach(function (x, i) { if (!(x && x.type === 'null')) v.push([x, ptr + '/' + key + '/' + i]); });
    return v.length > 1 ? v : null;
  }
  function single(s, rootSchema) { // unwrap anyOf:[X, null]
    var v = s.oneOf || s.anyOf;
    if (Array.isArray(v)) { var nn = v.filter(function (x) { return !(x && x.type === 'null'); }); if (nn.length === 1) return Object.assign({}, s, { oneOf: undefined, anyOf: undefined }, nn[0]); }
    return s;
  }
  // follow() after unwrapping anyOf:[X, null], keeping X's pointer.
  function unwrap(raw, ptr, rootSchema) {
    var f = follow(raw, ptr, rootSchema), s = f[0];
    var key = Array.isArray(s.oneOf) ? 'oneOf' : Array.isArray(s.anyOf) ? 'anyOf' : null;
    if (key) {
      var nn = [];
      s[key].forEach(function (x, i) { if (!(x && x.type === 'null')) nn.push(i); });
      if (nn.length === 1) {
        var g = follow(s[key][nn[0]], f[1] + '/' + key + '/' + nn[0], rootSchema);
        return [Object.assign({}, s, { oneOf: undefined, anyOf: undefined }, g[0]), g[1]];
      }
    }
    return f;
  }
  // The object whose fields show nested under a value (object, array of objects, map of objects, union), with its
  // pointer: what recursion is checked against.
  function target(raw, ptr, rootSchema) {
    var x = unwrap(raw, ptr, rootSchema);
    for (var guard = 0; guard < 10; guard++) {
      var s = x[0];
      if (s.properties || variants(s)) return x;
      if (s.items && typeof s.items === 'object' && !Array.isArray(s.items)) x = unwrap(s.items, x[1] + '/items', rootSchema);
      else if (s.additionalProperties && typeof s.additionalProperties === 'object') x = unwrap(s.additionalProperties, x[1] + '/additionalProperties', rootSchema);
      else return null;
    }
    return null;
  }
  function escPtr(name) { return String(name).replace(/~/g, '~0').replace(/\//g, '~1'); }

  function typeLabel(raw, rootSchema, depth) {
    depth = depth || 0;
    var name = defName(single(raw, rootSchema));
    var s = resolve(single(raw, rootSchema), rootSchema);
    if (depth > 4) return [el('span', { text: name || 'any' })];
    if (variants(s)) return [el('span', { text: 'one of' })];
    var t = nonNull(s);
    if (t[0] === 'array') {
      var it = s.items || {};
      return [el('span', { text: 'array of ' })].concat(typeLabel(it, rootSchema, depth + 1));
    }
    if ((t[0] === 'object' || !t.length) && s.additionalProperties && typeof s.additionalProperties === 'object' && !s.properties)
      return [el('span', { text: 'map of ' })].concat(typeLabel(s.additionalProperties, rootSchema, depth + 1));
    var out = [];
    if (name) out.push(el('span', { class: 'ref', text: name }));
    else out.push(el('span', { text: t.length ? t.join(' | ') : (s.enum ? 'enum' : s.const !== undefined ? 'const' : 'any') }));
    if (s.format) out.push(el('span', { text: ' <' + s.format + '>' }));
    return out;
  }

  // Values that not: { enum: […] } or not: { const: … } rules out, and the enum without them.
  function forbidden(s) {
    var n = s.not;
    return !n || typeof n !== 'object' ? [] : Array.isArray(n.enum) ? n.enum : n.const !== undefined ? [n.const] : [];
  }
  function allows(s, v) { v = JSON.stringify(v); return !forbidden(s).some(function (x) { return JSON.stringify(x) === v; }); }
  function enumValues(s) { return s.enum.filter(function (x) { return x !== null && allows(s, x); }); }

  function constraintChips(s) {
    var chips = [];
    function chip(label, val) { chips.push(el('span', { class: 'chip' }, label ? label + ' ' : '', el('code', { text: typeof val === 'string' ? val : JSON.stringify(val) }))); }
    if (Array.isArray(s.enum)) {
      var vals = enumValues(s);
      chips.push(el('span', { class: 'chip' }, 'one of ', vals.map(function (v, i) { return [i ? ', ' : '', el('code', { text: JSON.stringify(v) })]; })));
    }
    else forbidden(s).forEach(function (v) { chip('not', v); });
    if (s.const !== undefined) chip('=', s.const);
    if (s.default !== undefined) chip('default', s.default);
    if (s.minimum !== undefined) chip('≥', s.minimum);
    if (s.exclusiveMinimum !== undefined) chip('>', s.exclusiveMinimum);
    if (s.maximum !== undefined) chip('≤', s.maximum);
    if (s.exclusiveMaximum !== undefined) chip('<', s.exclusiveMaximum);
    if (s.minLength !== undefined) chip('min length', s.minLength);
    if (s.maxLength !== undefined) chip('max length', s.maxLength);
    if (s.pattern) chip('pattern', s.pattern);
    if (s.minItems !== undefined) chip('min items', s.minItems);
    if (s.maxItems !== undefined) chip('max items', s.maxItems);
    if (s.uniqueItems) chips.push(el('span', { class: 'chip', text: 'unique items' }));
    if (Array.isArray(s.examples) && s.examples.length) chip('example', s.examples[0]);
    return chips.length ? el('div', { class: 'chips' }, chips) : null;
  }

  // path: pointers of the objects being expanded, outermost first. ptr: where objSchema lives in the root.
  function propsView(objSchema, rootSchema, path, depth, ptr) {
    var list = el('div', { class: 'props' });
    var required = objSchema.required || [];
    var props = objSchema.properties || {};
    Object.keys(props).forEach(function (name) {
      list.appendChild(propView(name, props[name], required.indexOf(name) >= 0, rootSchema, path, depth, ptr + '/properties/' + escPtr(name)));
    });
    return list;
  }

  function propView(name, raw, required, rootSchema, path, depth, ptr) {
    var s = resolve(single(raw, rootSchema), rootSchema);
    var head = el('div', { class: 'prop-head' },
      el('span', { class: 'prop-name', text: name }),
      el('span', { class: 'prop-type' }, typeLabel(raw, rootSchema)),
      required ? el('span', { class: 'req', text: 'required' }) : null,
      isNullable(s) || isNullable(raw) ? el('span', { class: 'opt', text: 'nullable' }) : null);
    var row = el('div', { class: 'prop' }, head, mdEl('div', 'prop-desc', s.description || raw.description), constraintChips(s));

    var t = target(raw, ptr, rootSchema);
    if (t) {
      var child = t[0];
      if (path.indexOf(t[1]) >= 0) {
        row.appendChild(el('div', { class: 'chips' }, el('span', { class: 'chip recursive', title: 'Not expanded again: it contains itself' }, '↻ recursive: ', recursionLabel(t[1], rootSchema))));
      } else if (depth < 8) {
        // Deep fields start closed and are built when first opened: on a large server they are half of the page.
        var kids = el('div', { class: 'kids' }), built = false;
        var build = function () {
          if (built) return;
          built = true;
          append(kids, schemaBody(child, rootSchema, path.concat([t[1]]), depth + 1, t[1]));
        };
        if (depth < 2) build();
        var n = Object.keys(child.properties || {}).length;
        var toggle = el('button', { class: 'toggle', type: 'button', 'aria-expanded': String(depth < 2), onclick: function () {
          // At first render safeSection reports a schema that can't be shown; here nothing else would.
          try { build(); } catch (e) { if (window.console) console.error(e); append(kids, el('p', { class: 'error', text: 'Could not show these fields: ' + e.message })); }
          toggle.setAttribute('aria-expanded', String(!row.classList.toggle('collapsed')));
        } },
          n ? n + (n === 1 ? ' field' : ' fields') : 'variants');
        row.appendChild(toggle);
        row.appendChild(kids);
        if (depth >= 2) row.classList.add('collapsed');
      }
    }
    return row;
  }

  function schemaBody(s, rootSchema, path, depth, ptr) {
    var v = variantsAt(s, ptr);
    if (v) {
      return el('div', null, v.map(function (opt, i) {
        var f = follow(opt[0], opt[1], rootSchema), r = f[0], name = defName(opt[0]) || r.title;
        return [el('div', { class: 'variant-label', text: 'Option ' + (i + 1) + (name ? ' · ' + name : '') }),
          r.properties ? propsView(r, rootSchema, path.concat([f[1]]), depth, f[1]) : el('div', { class: 'prop-type' }, typeLabel(opt[0], rootSchema))];
      }));
    }
    return propsView(s, rootSchema, path, depth, ptr);
  }

  function schemaView(schema) {
    if (!schema) return el('p', { class: 'none', text: 'No parameters.' });
    var f = follow(schema, '#', schema), s = f[0], path = f[1] === '#' ? ['#'] : ['#', f[1]];
    if (!s.properties || !Object.keys(s.properties).length) {
      if (variants(s)) return schemaBody(s, schema, path, 0, f[1]);
      return el('p', { class: 'none', text: 'No parameters.' });
    }
    return propsView(s, schema, path, 0, f[1]);
  }

  // outputSchema need not be an object (protocol 2026-07-28+): a list or a bare value is shown as one typed row.
  function resultView(schema) {
    var f = follow(schema, '#', schema), s = f[0], path = f[1] === '#' ? ['#'] : ['#', f[1]];
    if (s.properties && Object.keys(s.properties).length) return propsView(s, schema, path, 0, f[1]);
    if (variants(s) && nonNull(s)[0] !== 'array') return schemaBody(s, schema, path, 0, f[1]);
    return [el('div', { class: 'props result-value' }, propView('value', schema, false, schema, [], 0, '#')),
      el('p', { class: 'none', html: 'Not an object: clients on protocol <code>2025-11-25</code> or older receive it wrapped as <code>{ "result": … }</code>.' })];
  }

  // Example value from a schema — used for the request/response samples. sparse: only what a caller must send
  // (required fields), plus defaults and constants: .NET doesn't list a polymorphic type's discriminator, a const, as
  // required, and the call fails without it. A made-up value for an optional argument is a filter nobody
  // asked for, or one of two that exclude each other.
  function example(raw, rootSchema, depth, seen, sparse) {
    depth = depth || 0; seen = seen || [];
    var one = raw && typeof raw === 'object' ? single(raw, rootSchema) : raw;
    var key = one && typeof one.$ref === 'string' ? one.$ref : null; // by pointer: names repeat across fields
    if (key && seen.indexOf(key) >= 0) return undefined;
    if (key) seen = seen.concat([key]);
    var s = resolve(single(raw, rootSchema), rootSchema);
    if (Array.isArray(s.examples) && s.examples.length) return s.examples[0];
    if (s.example !== undefined) return s.example;
    if (s.const !== undefined) return s.const;
    if (hasDefault(s)) return s.default;
    if (Array.isArray(s.enum) && enumValues(s).length) return enumValues(s)[0];
    var v = variants(s); if (v) return example(v[0], rootSchema, depth + 1, seen, sparse);
    var t = nonNull(s)[0] || (s.properties ? 'object' : null);
    switch (t) {
      case 'string':
        switch (s.format) {
          case 'date-time': return '2026-01-15T09:30:00Z';
          case 'date': return '2026-01-15';
          case 'time': return '09:30:00';
          case 'email': return 'user@example.com';
          case 'uri': case 'url': return 'https://example.com';
          case 'uuid': return '3fa85f64-5717-4562-b3fc-2c963f66afa6';
          case 'duration': return 'PT1H';
        }
        return 'string';
      case 'integer': return s.minimum !== undefined ? s.minimum : 0;
      case 'number': return s.minimum !== undefined ? s.minimum : 0;
      case 'boolean': return false;
      case 'array': { if (depth > 5) return []; var item = example(s.items || {}, rootSchema, depth + 1, seen, sparse); return item == null ? [] : [item]; }
      case 'object': {
        var o = {}, required = s.required || [];
        if (depth > 5) return o;
        Object.keys(s.properties || {}).forEach(function (k) {
          var p = s.properties[k];
          if (sparse && required.indexOf(k) < 0) {
            var d = resolve(single(p, rootSchema), rootSchema);
            if (d.const !== undefined) o[k] = d.const;
            else if (hasDefault(d)) o[k] = d.default;
            return;
          }
          var v = example(p, rootSchema, depth + 1, seen, sparse);
          if (v !== undefined) o[k] = v;
        });
        if (!sparse && !s.properties && s.additionalProperties && typeof s.additionalProperties === 'object') o.key = example(s.additionalProperties, rootSchema, depth + 1, seen);
        return o;
      }
    }
    return null;
  }

  function hasDefault(s) { return s.default !== undefined && s.default !== null && allows(s, s.default); }
  function exampleArguments(schema) { return example(schema || {}, schema || {}, 0, ['#'], true) || {}; }

  // ---------------------------------------------------------------- annotations
  // Spec defaults: readOnly=false, destructive=true, idempotent=false, openWorld=true.
  function risk(tool) {
    var a = tool.annotations;
    if (!a) return { level: '', badges: [{ cls: 'plain', text: 'No annotations' }] };
    var b = [];
    var ro = a.readOnlyHint === true;
    if (ro) b.push({ cls: 'ok', text: 'Read-only' });
    else if (a.destructiveHint === false) b.push({ cls: 'warn', text: 'Modifies data' });
    else b.push({ cls: 'danger', text: 'Destructive' });
    if (!ro && a.idempotentHint === true) b.push({ cls: 'info', text: 'Idempotent' });
    b.push(a.openWorldHint === false ? { cls: 'plain', text: 'Closed world' } : { cls: 'info', text: 'Open world' });
    return { level: ro ? 'ok' : a.destructiveHint === false ? 'warn' : 'danger', badges: b };
  }
  // The sidebar dot's name; its shape differs too (circle, ring, diamond), so colour isn't the only signal.
  var DOT_LABELS = { ok: 'Read-only', warn: 'Modifies data', danger: 'Destructive', '': 'No annotations' };
  var RISK_TITLES = {
    'Read-only': 'Does not modify its environment (readOnlyHint)',
    'Modifies data': 'May change state, but not destructively (destructiveHint: false)',
    'Destructive': 'May perform destructive updates (destructiveHint)',
    'Idempotent': 'Repeated calls with the same arguments have no extra effect (idempotentHint)',
    'Open world': 'Interacts with external systems (openWorldHint)',
    'Closed world': 'Works only within the server\u2019s own domain (openWorldHint: false)',
    'No annotations': 'The server does not describe this tool\u2019s side effects'
  };
  function badgeRow(list, extra, last) {
    return el('div', { class: 'badges' }, extra, list.map(function (b) { return el('span', { class: 'badge ' + b.cls, title: RISK_TITLES[b.text] || null, text: b.text }); }), last);
  }

  // ---------------------------------------------------------------- authorization
  // entry.authorization is present on every [Authorize]d primitive listed: all of them by default, or with
  // GatedPrimitives = Hide (docs.filtersGated) only those the viewer is allowed to see.
  // roles: inner array = any of, outer = all of (several [Authorize(Roles = …)]).
  function authParts(a) {
    var parts = [];
    (a.policies || []).forEach(function (p) { parts.push('policy ' + p); });
    (a.roles || []).forEach(function (set) { parts.push((set.length > 1 ? 'roles ' : 'role ') + set.join(' or ')); });
    if (a.custom) parts.push('custom requirements');
    return parts;
  }
  function authLabel(a) {
    var names = (a.roles || []).map(function (set) { return set.join(' | '); }).concat(a.policies || []);
    return names.length ? names.join(' · ') : a.custom ? 'Restricted' : 'Signed-in users';
  }
  function lockBadge(a) {
    if (!a) return null;
    var parts = authParts(a);
    return el('span', { class: 'badge lock', title: 'Requires authorization' + (parts.length ? ': ' + parts.join('; ') : ' (any signed-in user)') + (FILTERS_GATED ? '. Shown because you have access.' : '. The server refuses callers without it.') },
      el('span', { class: 'ic', html: ICON_LOCK }), authLabel(a));
  }
  function authSearch(a) { return a ? ['restricted', authLabel(a)].concat(authParts(a)).join(' ') : ''; }

  // ---------------------------------------------------------------- connect snippets
  // How a client reaches the server: Streamable HTTP at a URL, or a stdio command the client runs. A static
  // export may have neither (it documents the primitives only); the served page always has a URL.
  function connection(d) {
    var s = d.stdio;
    if (s && typeof s.command === 'string' && s.command) {
      var args = Array.isArray(s.args) ? s.args.map(String) : [];
      return { stdio: true, command: s.command, args: args, line: [s.command].concat(args).map(shellArg).join(' ') };
    }
    if (d.static && !d.mcpEndpoint) return null;
    return { stdio: false, url: new URL(d.mcpEndpoint || '/mcp', location.href).href };
  }
  function shellArg(a) { return /^[\w@%+=:,.\/-]+$/.test(a) ? a : "'" + a.replace(/'/g, "'\\''") + "'"; }

  // A key Codex reads bare: [mcp_servers.acme-orders]; anything else is quoted, as TOML allows.
  function tomlKey(k) { return /^[\w-]+$/.test(k) ? k : JSON.stringify(k); }
  // The auth value as VS Code asks for it: a prompt when the server first starts, kept in its secret storage, so the
  // token isn't in a file people commit. The placeholder's <…> is what the reader fills in; its scheme stays.
  function promptedAuth(key, h, p) {
    var id = key + '-token', ref = '${input:' + id + '}', slot = /<[^<>]*>/, scheme = h.toLowerCase() === 'authorization' && /^(\S+)\s+\S/.exec(p);
    return {
      value: slot.test(p) ? p.replace(slot, function () { return ref; }) : scheme ? scheme[1] + ' ' + ref : ref,
      inputs: [{ type: 'promptString', id: id, description: h + ' for ' + key, password: true }]
    };
  }
  // Codex reads secrets from environment variables. A bearer token has its own setting; any other value goes whole.
  function codexSnippet(key, url, h, p) {
    if (!h) return { hint: 'Run in a terminal:', text: 'codex mcp add ' + shellArg(key) + ' --url ' + shellArg(url) };
    var env = key.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^(\d)/, '_$1') + '_TOKEN'; // [A-Z0-9_] only: safe in the hint
    if (h.toLowerCase() === 'authorization' && /^bearer\s/i.test(p))
      return { hint: 'Put the token in the environment variable <code>' + env + '</code> and run in a terminal:',
        text: 'codex mcp add ' + shellArg(key) + ' --url ' + shellArg(url) + ' \\\n  --bearer-token-env-var ' + env };
    return { hint: 'Put the header\u2019s whole value in the environment variable <code>' + env + '</code> and add to <code>~/.codex/config.toml</code>:',
      text: '[mcp_servers.' + tomlKey(key) + ']\nurl = ' + JSON.stringify(url) + '\nenv_http_headers = { ' + JSON.stringify(h) + ' = "' + env + '" }' };
  }
  var VS_HINT = 'Add to <code>.mcp.json</code> in the solution folder, or to <code>%USERPROFILE%\\.mcp.json</code> for every solution:';

  function stdioSnippets(c, key, installLinks) {
    function j(o) { return JSON.stringify(o, null, 2); }
    var q = JSON.stringify, srv;
    var claudeCode = 'claude mcp add ' + shellArg(key) + ' -- ' + c.line;
    srv = {}; srv[key] = { command: c.command, args: c.args };
    var desktop = j({ mcpServers: srv });
    var cursor = desktop;
    srv = {}; srv[key] = { type: 'stdio', command: c.command, args: c.args };
    var vscode = j({ servers: srv });
    var goose = 'extensions:\n  ' + key + ':\n    name: ' + q(key) + '\n    type: stdio\n    cmd: ' + q(c.command) +
      '\n    args: ' + q(c.args) + '\n    enabled: true\n    timeout: 300';
    var vscodeLink = null, cursorLink = null;
    if (installLinks) {
      vscodeLink = 'vscode:mcp/install?' + encodeURIComponent(JSON.stringify({ name: key, type: 'stdio', command: c.command, args: c.args }));
      cursorLink = cursorInstall(key, { command: c.command, args: c.args });
    }
    return [
      { id: 'claude-code', label: 'Claude Code', hint: 'Run in a terminal:', text: claudeCode, json: false },
      { id: 'claude-desktop', label: 'Claude Desktop', hint: 'Add to <code>claude_desktop_config.json</code>:', text: desktop, json: true },
      { id: 'codex', label: 'Codex', hint: 'Run in a terminal:', text: 'codex mcp add ' + shellArg(key) + ' -- ' + c.line, json: false },
      { id: 'vscode', label: 'VS Code', hint: 'Add to <code>.vscode/mcp.json</code>:', text: vscode, json: true, install: vscodeLink && { label: 'Add to VS Code', href: vscodeLink, note: 'Opens VS Code to review and install.' } },
      { id: 'visual-studio', label: 'Visual Studio', hint: VS_HINT, text: vscode, json: true },
      { id: 'cursor', label: 'Cursor', hint: 'Add to <code>~/.cursor/mcp.json</code>:', text: cursor, json: true, install: cursorLink && { label: 'Add to Cursor', href: cursorLink, note: 'Opens Cursor to review and install.' } },
      { id: 'goose', label: 'Goose', hint: 'Add to <code>~/.config/goose/config.yaml</code> (or run <code>goose configure</code> → Add Extension → Command-line Extension):', text: goose, json: false },
      { id: 'other', label: 'Other', hint: 'Any MCP client that supports the stdio transport:', text: 'Command:    ' + c.line + '\nTransport:  stdio', json: false }
    ];
  }
  function cursorInstall(key, cfg) {
    return 'cursor://anysphere.cursor-deeplink/mcp/install?name=' + encodeURIComponent(key) +
      '&config=' + encodeURIComponent(btoa(String.fromCharCode.apply(null, new TextEncoder().encode(JSON.stringify(cfg)))));
  }

  function connectSnippets(cat) {
    var d = cat.docs || {};
    var conn = connection(d);
    var key = d.serverKey || 'mcp-server';
    if (conn.stdio) return { tabs: stdioSnippets(conn, key, d.installLinks !== false) };
    var url = conn.url;
    var h = d.authHeader, p = d.authPlaceholder || '<token>';
    var headers = h ? (function () { var o = {}; o[h] = p; return o; })() : undefined;
    function j(o) { return JSON.stringify(o, null, 2); }
    var srv = {};

    var claudeCode = 'claude mcp add --transport http ' + shellArg(key) + ' ' + shellArg(url) + (h ? ' \\\n  --header "' + h + ': ' + p + '"' : '');

    var prompted = h ? promptedAuth(key, h, p) : null, promptedHeaders = {};
    if (h) promptedHeaders[h] = prompted.value;
    srv = {}; srv[key] = { type: 'http', url: url }; if (h) srv[key].headers = promptedHeaders;
    var vscode = j(h ? { inputs: prompted.inputs, servers: srv } : { servers: srv });

    // Visual Studio reads headers from requestInit (docs.github.com, "Setting up the GitHub MCP Server").
    srv = {}; srv[key] = { url: url }; if (headers) srv[key].requestInit = { headers: headers };
    var visualStudio = j({ servers: srv });
    var codex = codexSnippet(key, url, h, p);

    srv = {}; srv[key] = { url: url }; if (headers) srv[key].headers = headers;
    var cursor = j({ mcpServers: srv });

    srv = {}; srv[key] = { command: 'npx', args: ['-y', 'mcp-remote', url].concat(h ? ['--header', h + ': ' + p] : []) };
    var desktop = j({ mcpServers: srv });

    // Goose: config.yaml, `uri` (not `url`) and `streamable_http`. JSON strings are valid YAML scalars.
    var q = JSON.stringify;
    var goose = 'extensions:\n  ' + key + ':\n    name: ' + q(key) + '\n    type: streamable_http\n    uri: ' + q(url) +
      (h ? '\n    headers:\n      ' + q(h) + ': ' + q(p) : '') + '\n    enabled: true\n    timeout: 300';

    // One-click installs. Formats from code.visualstudio.com/api/extension-guides/ai/mcp and cursor.com/docs/mcp/install-links.
    var vscodeLink = null, cursorLink = null;
    if (d.installLinks !== false) {
      var vsCfg = { name: key, type: 'http', url: url }; if (h) { vsCfg.headers = promptedHeaders; vsCfg.inputs = prompted.inputs; }
      vscodeLink = 'vscode:mcp/install?' + encodeURIComponent(JSON.stringify(vsCfg));
      var cuCfg = { url: url }; if (headers) cuCfg.headers = headers;
      cursorLink = cursorInstall(key, cuCfg);
    }
    var tokenNote = h ? ' It installs the <code>' + h.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</code> header with a placeholder value: replace it with your token.' : '';

    return { url: url, tabs: [
      { id: 'claude-code', label: 'Claude Code', hint: 'Run in a terminal:', text: claudeCode, json: false },
      { id: 'claude-desktop', label: 'Claude Desktop', hint: 'Settings → Connectors → Add custom connector with the URL above. Or add to <code>claude_desktop_config.json</code>:', text: desktop, json: true },
      { id: 'codex', label: 'Codex', hint: codex.hint, text: codex.text, json: false },
      { id: 'vscode', label: 'VS Code', hint: 'Add to <code>.vscode/mcp.json</code>' + (h ? '. VS Code asks for the token when the server first starts, and keeps it out of the file' : '') + ':', text: vscode, json: true,
        install: vscodeLink && { label: 'Add to VS Code', href: vscodeLink, note: 'Opens VS Code to review and install.' + (h ? ' It asks for the token when the server first starts.' : '') } },
      { id: 'visual-studio', label: 'Visual Studio', hint: h ? 'Add to <code>%USERPROFILE%\\.mcp.json</code>. A <code>.mcp.json</code> in the solution folder works too, but don\u2019t commit it with a token:' : VS_HINT, text: visualStudio, json: true },
      { id: 'cursor', label: 'Cursor', hint: 'Add to <code>~/.cursor/mcp.json</code>:', text: cursor, json: true, install: cursorLink && { label: 'Add to Cursor', href: cursorLink, note: 'Opens Cursor to review and install.' + tokenNote } },
      { id: 'goose', label: 'Goose', hint: 'Add to <code>~/.config/goose/config.yaml</code> (or run <code>goose configure</code> → Add Extension → Remote Extension):', text: goose, json: false },
      { id: 'other', label: 'Other', hint: 'Any MCP client that supports the Streamable HTTP transport:', text: 'URL:        ' + url + '\nTransport:  Streamable HTTP' + (h ? '\nHeader:     ' + h + ': ' + p : ''), json: false }
    ] };
  }

  function connectPanel(cat) {
    if (!connection(cat.docs || {})) return null;
    var c = connectSnippets(cat);
    var current = c.tabs[0];
    var saved = store('mcp-docs-client');
    c.tabs.forEach(function (t) { if (t.id === saved) current = t; });
    var hint = el('p', { class: 'tab-hint' }), body = el('div', { id: 'connect-panel', role: 'tabpanel' });
    var tabs = el('div', { class: 'tabs', role: 'tablist' });
    function show(t) {
      current = t; store('mcp-docs-client', t.id);
      Array.prototype.forEach.call(tabs.children, function (b) {
        var on = b.dataset.id === t.id;
        b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      });
      body.setAttribute('aria-labelledby', 'connect-tab-' + t.id);
      hint.innerHTML = t.hint; // static strings above
      body.replaceChildren(codeBlock(t.text, t.json));
      if (t.install) {
        var note = el('span', { class: 'install-note' }); note.innerHTML = t.install.note; // static strings, header name escaped above
        body.appendChild(el('p', { class: 'install' }, el('a', { class: 'btn install-btn', href: t.install.href }, t.install.label), note));
      }
    }
    c.tabs.forEach(function (t) { tabs.appendChild(el('button', { class: 'tab', type: 'button', role: 'tab', id: 'connect-tab-' + t.id, 'aria-controls': 'connect-panel', 'data-id': t.id, onclick: function () { show(t); } }, t.label)); });
    tabs.addEventListener('keydown', function (e) {
      var i = c.tabs.indexOf(current), n = c.tabs.length, to = -1;
      if (e.key === 'ArrowRight') to = (i + 1) % n; else if (e.key === 'ArrowLeft') to = (i + n - 1) % n;
      else if (e.key === 'Home') to = 0; else if (e.key === 'End') to = n - 1;
      if (to < 0) return;
      e.preventDefault(); show(c.tabs[to]); tabs.children[to].focus();
    });
    tabs.setAttribute('aria-label', 'Client');
    var wrap = el('div', null,
      el('div', { class: 'panel-title' }, el('span', { text: 'Connect' }), copyButton(function () { return current.text; })),
      tabs, hint, body);
    show(current);
    return wrap;
  }

  // ---------------------------------------------------------------- sections
  function rpc(method, params) { return { jsonrpc: '2.0', id: 1, method: method, params: params }; }

  function tokenBadge(t) {
    var n = toolTokens(t);
    return el('span', { class: 'badge ' + (n >= HEAVY_TOKENS ? 'warn' : 'plain'), title: 'Estimated size of this tool\u2019s definition in the model\u2019s context (name, description, input schema; about 4 characters per token)', text: '~' + fmtTokens(n) + ' tokens' });
  }

  // Element ids and links. Tool and prompt names are unique, but resource names need not be (a resource is
  // identified by its URI), so a repeated name gets a suffix: resource/files, resource/files-2.
  function assignIds(lists) {
    var used = {};
    lists.forEach(function (l) {
      l[1].forEach(function (e) {
        var name = String((e.definition && e.definition.name) || l[0]), key = name, n = 1;
        while (used[l[0] + '/' + key]) key = name + '-' + (++n);
        used[l[0] + '/' + key] = true;
        e._id = l[0] + '/' + key;
      });
    });
  }
  function hrefOf(id) { var i = id.indexOf('/'); return '#' + (i < 0 ? id : id.slice(0, i + 1) + encodeURIComponent(id.slice(i + 1))); }
  function idFromHash(hash) { var s = hash.slice(1); try { return decodeURIComponent(s); } catch (e) { return s; } }

  // "Copy as Markdown": the primitive's own file, tools/{name}.md, as catalog.md has it. A static export has no files.
  var MD_FOLDERS = { tool: 'tools', prompt: 'prompts', resource: 'resources', template: 'resource-templates' };
  function markdownButton(entry) {
    if (STATIC) return null;
    var i = entry._id.indexOf('/'), url = MD_FOLDERS[entry._id.slice(0, i)] + '/' + entry._id.slice(i + 1).split('/').map(encodeURIComponent).join('/') + '.md';
    return el('button', { class: 'btn md-copy', type: 'button', text: 'Copy as Markdown', title: 'For a model or an issue. Also at ' + url, onclick: function (e) {
      copying(e.currentTarget, copyLater(function () {
        return fetch(url, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
      }));
    } });
  }

  // One primitive that fails to render (an unexpected schema) becomes an error row, not a blank page.
  function safeSection(build, entry, what) {
    try { return build(entry); }
    catch (e) {
      if (window.console) console.error(e);
      var name = (entry.definition && entry.definition.name) || what;
      return el('section', { class: 'row', id: entry._id, 'data-nav': entry._id },
        el('div', { class: 'l' }, el('h3', { class: 'op-name', text: name }), el('p', { class: 'error', text: 'Could not show this ' + what + ': ' + e.message })),
        el('div', { class: 'r' }));
    }
  }

  function toolSection(entry) {
    var t = entry.definition;
    var r = risk(t);
    var title = t.title || (t.annotations && t.annotations.title);
    var left = el('div', { class: 'l' },
      el('h3', { class: 'op-name' }, t.name, el('a', { class: 'anchor', href: hrefOf(entry._id), 'aria-label': 'Link to ' + t.name, text: '#' })),
      title ? el('p', { class: 'op-title', text: title }) : null,
      badgeRow(r.badges, [lockBadge(entry.authorization), issueBadge(entry), tokenBadge(t)], markdownButton(entry)),
      mdEl('div', '', t.description),
      el('h4', null, 'Parameters'),
      schemaView(t.inputSchema),
      t.outputSchema ? [el('h4', null, 'Result', el('small', { text: 'structuredContent' })), resultView(t.outputSchema)] : null,
      errorsBlock(entry.errors),
      metaBlock(t, SHOW_META));

    var right = el('div', { class: 'r' }, panelBlock('Request', rpc('tools/call', { name: t.name, arguments: exampleArguments(t.inputSchema) }), tryButton(entry, 'tool')));
    if (t.outputSchema) {
      var out = example(t.outputSchema, t.outputSchema, 0, ['#']);
      append(right, panelBlock('Response', { jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out } }));
    } else {
      append(right, el('p', { class: 'panel-note', html: 'Returns <code>content</code> blocks (usually text). No output schema declared.' }));
    }
    // MCP declares no error shape: a failed call is a normal result with isError and (usually text) content.
    append(right, el('p', { class: 'panel-note', html: 'On failure: <code>isError: true</code> with text <code>content</code>' +
      (entry.errors && entry.errors.length ? ', for one of the errors listed.' : '.') +
      (t.outputSchema ? ' The output schema does not cover errors.' : '') }));
    return el('section', { class: 'row', id: entry._id, 'data-nav': entry._id }, left, right);
  }

  function promptSection(entry) {
    var p = entry.definition;
    var args = p.arguments || [];
    var left = el('div', { class: 'l' },
      el('h3', { class: 'op-name' }, p.name, el('a', { class: 'anchor', href: hrefOf(entry._id), 'aria-label': 'Link to ' + p.name, text: '#' })),
      p.title ? el('p', { class: 'op-title', text: p.title }) : null,
      el('div', { class: 'badges' }, lockBadge(entry.authorization), issueBadge(entry), el('span', { class: 'badge plain', text: 'Prompt' }), markdownButton(entry)),
      mdEl('div', '', p.description),
      el('h4', null, 'Arguments'),
      args.length ? el('div', { class: 'props' }, args.map(function (a) {
        return el('div', { class: 'prop' },
          el('div', { class: 'prop-head' }, el('span', { class: 'prop-name', text: a.name }), el('span', { class: 'prop-type', text: 'string' }),
            a.required ? el('span', { class: 'req', text: 'required' }) : null),
          mdEl('div', 'prop-desc', a.description));
      })) : el('p', { class: 'none', text: 'No arguments.' }),
      metaBlock(p, SHOW_META));
    var ex = {}; args.forEach(function (a) { if (a.required) ex[a.name] = 'string'; });
    var right = el('div', { class: 'r' }, panelBlock('Request', rpc('prompts/get', { name: p.name, arguments: ex }), tryButton(entry, 'prompt')));
    return el('section', { class: 'row', id: entry._id, 'data-nav': entry._id }, left, right);
  }

  // RFC 6570 URI templates: {var}, {+var}, {#var}, {.var}, {/var}, {;var}, {?a,b}, {&a}, with :n and * modifiers.
  // Query variables ({?…}, {&…}) are optional; the others are part of the address and required.
  var URI_OPS = { '': ['', ','], '+': ['', ','], '#': ['#', ','], '.': ['.', '.'], '/': ['/', '/'], ';': [';', ';'], '?': ['?', '&'], '&': ['&', '&'] };
  function uriExpressions(template) {
    return (String(template).match(/\{[^}]*\}/g) || []).map(function (x) {
      var body = x.slice(1, -1), op = URI_OPS.hasOwnProperty(body.charAt(0)) && body.charAt(0) ? body.charAt(0) : '';
      var names = body.slice(op.length).split(',').map(function (v) { return v.replace(/(:\d+|\*)$/, '').trim(); }).filter(Boolean);
      return { text: x, op: op, names: names };
    });
  }
  function uriVariables(template) {
    var out = [], seen = {};
    uriExpressions(template).forEach(function (x) {
      x.names.forEach(function (n) { if (!seen[n]) { seen[n] = true; out.push({ name: n, required: x.op !== '?' && x.op !== '&' }); } });
    });
    return out;
  }
  function uriExample(template) {
    var exprs = uriExpressions(template), i = 0;
    return String(template).replace(/\{[^}]*\}/g, function () {
      var x = exprs[i++], named = x.op === ';' || x.op === '?' || x.op === '&';
      if (!x.names.length) return '';
      return URI_OPS[x.op][0] + x.names.map(function (n) { return named ? n + '=example' : 'example'; }).join(URI_OPS[x.op][1]);
    });
  }

  function resourceSection(entry, templated) {
    var res = entry.definition;
    var addr = templated ? res.uriTemplate : res.uri;
    var vars = templated ? uriVariables(addr) : [];
    var left = el('div', { class: 'l' },
      el('h3', { class: 'op-name' }, res.name, el('a', { class: 'anchor', href: hrefOf(entry._id), 'aria-label': 'Link to ' + res.name, text: '#' })),
      res.title ? el('p', { class: 'op-title', text: res.title }) : null,
      el('div', { class: 'badges' }, lockBadge(entry.authorization), issueBadge(entry), el('span', { class: 'badge plain', text: templated ? 'Resource template' : 'Resource' }),
        res.mimeType ? el('span', { class: 'badge plain', text: res.mimeType }) : null, markdownButton(entry)),
      el('div', { class: 'endpoint' }, el('span', { class: 'tag', text: 'URI' }), el('code', { text: addr })),
      mdEl('div', '', res.description),
      annotationRows(res).length ? el('dl', { class: 'facts' }, annotationRows(res).map(function (r) { return [el('dt', { text: r[0] }), el('dd', { text: r[1] })]; })) : null,
      vars.length ? [el('h4', null, 'Variables'), el('div', { class: 'props' }, vars.map(function (v) {
        return el('div', { class: 'prop' }, el('div', { class: 'prop-head' }, el('span', { class: 'prop-name', text: v.name }), el('span', { class: 'prop-type', text: 'string' }),
          v.required ? el('span', { class: 'req', text: 'required' }) : el('span', { class: 'opt', text: 'optional' })));
      }))] : null,
      metaBlock(res, SHOW_META));
    var right = el('div', { class: 'r' }, panelBlock('Request', rpc('resources/read', { uri: templated ? uriExample(addr) : addr }), tryButton(entry, templated ? 'template' : 'resource')));
    return el('section', { class: 'row', id: entry._id, 'data-nav': entry._id }, left, right);
  }

  // Rough cost of a tool in a model's context: name, description and input schema, ~4 characters per token.
  // An estimate (real tokenizers differ, clients send somewhat different fields), shown as such.
  function toolTokens(t) {
    return Math.ceil(JSON.stringify({ name: t.name, description: t.description, inputSchema: t.inputSchema }).length / 4);
  }
  function fmtTokens(n) { return n >= 10000 ? Math.round(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n); }
  var HEAVY_TOKENS = 1000;

  // The errors key is shown as the Errors block, so it is left out here.
  function metaBlock(def, show) {
    if (!show || !def._meta || typeof def._meta !== 'object') return null;
    var meta = {};
    Object.keys(def._meta).forEach(function (k) { if (k !== ERRORS_META_KEY) meta[k] = def._meta[k]; });
    if (!Object.keys(meta).length) return null;
    return [el('h4', null, 'Metadata', el('small', { text: '_meta' })), jsonView(meta)];
  }

  // A tool's errors (McpDocsToolErrors: _meta["hlibz/errors"], listed by the catalog as entry.errors): the code a
  // client branches on, what it means, and what to do about it. {placeholders} in the guidance are values the
  // error result fills in, shown as code.
  var ERRORS_META_KEY = 'hlibz/errors';
  function errorsBlock(errors) {
    if (!Array.isArray(errors) || !errors.length) return null;
    return [el('h4', null, 'Errors', el('small', { text: 'isError' })), el('div', { class: 'props errors' }, errors.map(function (e) {
      return el('div', { class: 'prop' },
        el('div', { class: 'prop-head' }, el('span', { class: 'prop-name', text: e.code })),
        mdEl('div', 'prop-desc', e.description),
        e.guidance ? mdEl('div', 'prop-desc guidance', '**Guidance:** ' + String(e.guidance).replace(/\{(\w+)\}/g, '`{$1}`')) : null);
    }))];
  }

  function fmtBytes(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1).replace(/\.0$/, '') + ' KB' : (n / 1048576).toFixed(1).replace(/\.0$/, '') + ' MB'; }
  function annotationRows(res) {
    var a = res.annotations || {}, rows = [];
    if (Array.isArray(a.audience) && a.audience.length) rows.push(['Audience', a.audience.join(', ')]);
    if (typeof a.priority === 'number') rows.push(['Priority', String(a.priority)]);
    if (a.lastModified) { var dt = new Date(a.lastModified); rows.push(['Modified', isNaN(dt) ? String(a.lastModified) : dt.toLocaleString()]); }
    if (typeof res.size === 'number') rows.push(['Size', fmtBytes(res.size)]);
    return rows;
  }

  function heading(id, label, count) {
    return el('div', { class: 'row heading', id: id }, el('div', { class: 'l' }, el('h2', { class: 'section', text: label + ' · ' + count })), el('div', { class: 'r' }));
  }

  // ---------------------------------------------------------------- try it
  // A console that sends one request to the MCP endpoint from the viewer's browser and shows the answer. Stateless
  // Streamable HTTP (protocol 2026-07-28): no initialize and no session, so one POST is the whole call. The server
  // answers with SSE (or JSON); three kinds of failure come back: an HTTP status (auth, bad headers), a JSON-RPC
  // error, and a tool result with isError.
  var TRY = null; // the console's settings when it can run on this page, else null
  var PROTOCOL = '2026-07-28';

  function tryItConfig(d) {
    var t = d.tryIt;
    if (!t || typeof t !== 'object' || t.unavailable || d.static || d.stdio) return null;
    var url;
    try { url = new URL(d.mcpEndpoint || '/mcp', location.href); } catch (e) { return null; }
    // The endpoint answers no CORS preflight, and the page's connect-src is 'self'.
    if (url.origin !== location.origin) return null;
    return {
      url: url.href, header: d.authHeader || 'Authorization', placeholder: d.authPlaceholder || '', hint: d.authHint,
      storage: t.credentialStorage, lifetime: typeof t.credentialLifetime === 'number' ? t.credentialLifetime : 0,
      cookies: t.sendCookies !== false, readOnlyOnly: t.readOnlyOnly === true, key: 'mcp-docs-token:' + url.pathname
    };
  }

  // The token: one for the page, kept in memory unless the site chose sessionStorage or localStorage. Stored as
  // { expires, token }, read again on every open, so a change in another tab shows up here.
  var token = '', storageBroken = false;
  function tokenStore() {
    try { return TRY.storage === 'local' ? localStorage : TRY.storage === 'session' ? sessionStorage : null; } catch (e) { return null; }
  }
  function loadToken() {
    var s = tokenStore();
    if (!s || storageBroken) return;
    var saved = null;
    try { saved = JSON.parse(s.getItem(TRY.key) || 'null'); } catch (e) { saved = null; }
    if (!saved || typeof saved.token !== 'string') { token = ''; return; }
    if (typeof saved.expires === 'number' && saved.expires <= Date.now()) { forgetToken(); return; }
    token = saved.token;
  }
  // Every change restarts the lifetime: it runs from when the viewer last typed.
  function saveToken() {
    var s = tokenStore();
    if (!s) return;
    try {
      if (token) s.setItem(TRY.key, JSON.stringify({ expires: TRY.lifetime ? Date.now() + TRY.lifetime * 1000 : null, token: token }));
      else s.removeItem(TRY.key);
    } catch (e) { storageBroken = true; } // full or blocked: memory only from here on
  }
  function forgetToken() {
    token = '';
    var s = tokenStore();
    if (s) try { s.removeItem(TRY.key); } catch (e) { /* nothing to remove */ }
  }
  function describeLifetime(sec) {
    var units = [[86400, 'day'], [3600, 'hour'], [60, 'minute'], [1, 'second']];
    for (var i = 0; i < units.length; i++) {
      if (sec >= units[i][0] && sec % units[i][0] === 0) { var n = sec / units[i][0]; return n + ' ' + units[i][1] + (n === 1 ? '' : 's'); }
    }
    return sec + ' seconds';
  }
  // A bare token in Authorization gets the Bearer scheme; anything with a scheme, or another header, goes as typed.
  function authValue() {
    var v = token.trim();
    if (!v) return null;
    return TRY.header.toLowerCase() === 'authorization' && !/^\S+\s+\S/.test(v) ? 'Bearer ' + v : v;
  }

  // Header values (SEP-2243): printable ASCII as is; anything else, or a value with outer spaces or that looks
  // encoded already, as =?base64?…?= of its UTF-8 bytes.
  function headerValue(v) {
    v = String(v);
    if (/^[\x20-\x7e]*$/.test(v) && v.trim() === v && !/^=\?base64\?.*\?=$/i.test(v)) return v;
    var bytes = new TextEncoder().encode(v), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return '=?base64?' + btoa(bin) + '?=';
  }
  // Parameters marked [McpHeader] carry x-mcp-header in the input schema; their value is mirrored into
  // Mcp-Param-{name}, which the server checks against the arguments.
  function paramHeaders(schema, args) {
    var out = {};
    function walk(raw, value, depth) {
      if (depth > 8 || !value || typeof value !== 'object' || Array.isArray(value)) return;
      var s = resolve(single(raw || {}, schema), schema), props = s.properties || {};
      Object.keys(props).forEach(function (k) {
        var p = resolve(single(props[k], schema), schema), name = props[k]['x-mcp-header'] || p['x-mcp-header'], v = value[k];
        if (typeof name === 'string' && name && v != null && typeof v !== 'object') out['Mcp-Param-' + name] = headerValue(v);
        else walk(props[k], v, depth + 1);
      });
    }
    walk(schema || {}, args, 0);
    return out;
  }

  // RFC 6570 expansion, for resource templates (levels 1-4: operators, :n prefixes; explode is treated as plain).
  function expandUri(template, values) {
    return String(template).replace(/\{([^}]*)\}/g, function (_, body) {
      var op = URI_OPS.hasOwnProperty(body.charAt(0)) && body.charAt(0) ? body.charAt(0) : '';
      var named = op === ';' || op === '?' || op === '&', reserved = op === '+' || op === '#', parts = [];
      body.slice(op.length).split(',').forEach(function (spec) {
        var m = /^([^:*]+)(?::(\d+)|\*)?$/.exec(spec.trim());
        if (!m) return;
        var v = values[m[1].trim()];
        if (v == null || v === '') return;
        v = String(v);
        if (m[2]) v = v.slice(0, +m[2]);
        var enc = reserved ? encodeURI(v).replace(/%25([0-9A-Fa-f]{2})/g, '%$1')
          : encodeURIComponent(v).replace(/[!'()*]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); });
        parts.push(named ? m[1].trim() + '=' + enc : enc);
      });
      return parts.length ? URI_OPS[op][0] + parts.join(URI_OPS[op][1]) : '';
    });
  }

  function buildRequest(method, params, name, extra) {
    var body = { jsonrpc: '2.0', id: 1, method: method, params: Object.assign({}, params, { _meta: {
      'io.modelcontextprotocol/protocolVersion': PROTOCOL,
      'io.modelcontextprotocol/clientCapabilities': {},
      'io.modelcontextprotocol/clientInfo': { name: 'mcp-docs-try-it', version: '1.0.0' }
    } }) };
    var headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': PROTOCOL, 'Mcp-Method': method, 'Mcp-Name': headerValue(name) };
    Object.keys(extra || {}).forEach(function (k) { headers[k] = extra[k]; });
    var auth = authValue();
    if (auth) headers[TRY.header] = auth;
    return { headers: headers, body: body };
  }
  function curlOf(req) {
    return ['curl -N -X POST ' + shellArg(TRY.url)].concat(Object.keys(req.headers).map(function (k) { return '-H ' + shellArg(k + ': ' + req.headers[k]); }))
      .concat(['--data-raw ' + shellArg(JSON.stringify(req.body))]).join(' \\\n  ');
  }
  // What the Request fold shows: the token itself stays hidden on screen (Copy as curl has it).
  function requestText(req) {
    var auth = req.headers[TRY.header];
    return 'POST ' + TRY.url + '\n' + Object.keys(req.headers).map(function (k) {
      var v = req.headers[k];
      if (k === TRY.header && auth) { var sp = v.indexOf(' '); v = (sp > 0 ? v.slice(0, sp + 1) : '') + '••••••'; }
      return k + ': ' + v;
    }).join('\n') + '\n\n' + JSON.stringify(req.body, null, 2);
  }

  // SSE: blocks separated by a blank line, data: lines joined. Notifications (progress, logs) come first, the
  // answer is the message with our id.
  function parseMessages(r, text) {
    var ct = (r.headers.get('content-type') || '').toLowerCase(), out = [];
    if (ct.indexOf('text/event-stream') >= 0) {
      text.replace(/\r\n?/g, '\n').split(/\n\n+/).forEach(function (block) {
        var data = block.split('\n').filter(function (l) { return l.slice(0, 5) === 'data:'; }).map(function (l) { return l.slice(5).replace(/^ /, ''); }).join('\n');
        if (data) try { out.push(JSON.parse(data)); } catch (e) { /* not JSON: shown in the raw response */ }
      });
    } else if (ct.indexOf('json') >= 0) {
      try { var j = JSON.parse(text); out = Array.isArray(j) ? j : [j]; } catch (e) { out = []; }
    }
    return out.filter(function (m) { return m && typeof m === 'object'; });
  }

  function banner(kind, text, extra) { return el('div', { class: 'ti-banner ' + kind, role: kind === 'danger' ? 'alert' : null }, el('span', { text: text }), extra); }
  function subTitle(text) { return el('div', { class: 'ti-sub', text: text }); }
  function base64Size(b64) { var s = String(b64).replace(/=+$/, ''); return Math.floor(s.length * 3 / 4); }
  // Text that is JSON (tools often return it) folds like the samples; anything else stays as written.
  function textBlock(text) {
    var t = String(text == null ? '' : text), v;
    if (/^\s*[{[]/.test(t)) { try { v = JSON.parse(t); return jsonView(v); } catch (e) { /* not JSON */ } }
    return el('pre', { class: 'ti-text', text: t });
  }
  function blobNote(kind, mime, data) {
    return el('p', { class: 'ti-none', text: kind + (mime ? ' · ' + mime : '') + (typeof data === 'string' ? ' · ' + fmtBytes(base64Size(data)) : '') });
  }
  function contentBlock(b) {
    if (!b || typeof b !== 'object') return jsonView(b);
    switch (b.type) {
      case 'text': return textBlock(b.text);
      case 'image':
        return typeof b.data === 'string' && /^image\/(png|jpeg|gif|webp|svg\+xml)$/i.test(b.mimeType || '')
          ? el('img', { class: 'ti-img', alt: 'Image returned by the server', src: 'data:' + b.mimeType + ';base64,' + b.data })
          : blobNote('Image', b.mimeType, b.data);
      case 'audio': return blobNote('Audio', b.mimeType, b.data);
      case 'resource_link':
        return el('div', { class: 'ti-link' }, el('span', { class: 'badge plain', text: 'Resource link' }), el('code', { text: b.uri }),
          b.name ? el('span', { class: 'ti-none', text: b.title || b.name }) : null);
      case 'resource': return resourceContents(b.resource || {});
    }
    return jsonView(b);
  }
  function resourceContents(c) {
    return el('div', { class: 'ti-contents' },
      el('div', { class: 'ti-link' }, el('code', { text: c.uri || '' }), c.mimeType ? el('span', { class: 'badge plain', text: c.mimeType }) : null),
      typeof c.text === 'string' ? textBlock(c.text) : typeof c.blob === 'string' ? blobNote('Binary', c.mimeType, c.blob) : null);
  }
  var RESULT_VIEWS = {
    tool: function (res) {
      var parts = [];
      if (res.isError) parts.push(banner('danger', 'The tool reported an error (isError: true).'));
      (Array.isArray(res.content) ? res.content : []).forEach(function (b) { parts.push(contentBlock(b)); });
      if (res.structuredContent !== undefined) parts.push(subTitle('structuredContent'), jsonView(res.structuredContent));
      return parts.length ? parts : el('p', { class: 'ti-none', text: 'Empty result.' });
    },
    prompt: function (res) {
      var msgs = Array.isArray(res.messages) ? res.messages : [];
      return [res.description ? el('p', { class: 'ti-none', text: res.description }) : null,
        msgs.length ? msgs.map(function (m) { return el('div', { class: 'ti-msg' }, el('div', { class: 'ti-role', text: m.role || 'message' }), contentBlock(m.content)); })
          : el('p', { class: 'ti-none', text: 'No messages.' })];
    },
    resource: function (res) {
      var c = Array.isArray(res.contents) ? res.contents : [];
      return c.length ? c.map(resourceContents) : el('p', { class: 'ti-none', text: 'No contents.' });
    }
  };

  // What a result puts in the model's context, by the same ~4 characters per token as the definitions: text content,
  // embedded resource text, prompt messages. A tool's structuredContent counts only when it has no content: clients
  // pass content on, and servers repeat structured output there as text. Images, audio and blobs aren't text, so
  // they are listed beside the estimate rather than guessed at.
  function resultTokens(kind, res) {
    var chars = 0, other = { image: 0, audio: 0, binary: 0 };
    function contents(c) {
      if (typeof c.text === 'string') chars += c.text.length;
      else if (typeof c.blob === 'string') other.binary++;
    }
    function block(b) {
      if (!b || typeof b !== 'object') return;
      if (b.type === 'text') chars += String(b.text == null ? '' : b.text).length;
      else if (b.type === 'resource') contents(b.resource || {});
      else if (b.type === 'image' || b.type === 'audio') other[b.type]++;
      else chars += JSON.stringify(b).length;
    }
    if (kind === 'tool') {
      var content = Array.isArray(res.content) ? res.content : [];
      content.forEach(block);
      if (!content.length && res.structuredContent !== undefined) chars += JSON.stringify(res.structuredContent).length;
    } else if (kind === 'prompt') {
      (Array.isArray(res.messages) ? res.messages : []).forEach(function (m) { block(m && m.content); });
    } else {
      (Array.isArray(res.contents) ? res.contents : []).forEach(function (c) { if (c && typeof c === 'object') contents(c); });
    }
    return { tokens: Math.ceil(chars / 4), other: other };
  }
  function resultTokensNote(kind, res) {
    var t = resultTokens(kind, res), extra = ['image', 'audio', 'binary'].filter(function (k) { return t.other[k]; }).map(function (k) {
      var n = t.other[k];
      return n + ' ' + (k === 'image' ? (n === 1 ? 'image' : 'images') : k === 'audio' ? 'audio' : (n === 1 ? 'blob' : 'blobs'));
    });
    return el('span', { class: 'ti-tokens',
      title: 'Estimated size of this result in the model\u2019s context: its text, about 4 characters per token' + (extra.length ? '. Images, audio and blobs aren\u2019t counted.' : '.'),
      text: '~' + fmtTokens(t.tokens) + ' tokens' + (extra.length ? ' + ' + extra.join(', ') : '') });
  }

  // r: the fetch Response; ms: round trip. Everything the server sent stays one click away under Raw response.
  function responseView(kind, r, text, ms) {
    var msgs = parseMessages(r, text);
    var answer = msgs.filter(function (m) { return m.id === 1 && (m.result !== undefined || m.error !== undefined); })[0]
      || msgs.filter(function (m) { return m.error !== undefined; })[0];
    var notes = msgs.filter(function (m) { return typeof m.method === 'string'; });
    // Green: the call worked. Amber: HTTP was fine but the call failed (JSON-RPC error, isError). Red: HTTP failed.
    var ok = r.ok && answer && answer.result !== undefined && !(answer.result && answer.result.isError);
    var status = el('div', { class: 'ti-status' }, el('span', { class: 'badge ' + (ok ? 'ok' : r.ok ? 'warn' : 'danger'), text: r.status + (r.statusText ? ' ' + r.statusText : '') }),
      el('span', { text: Math.round(ms) + ' ms' }));
    var out = [status];
    var www = r.headers.get('www-authenticate');
    if (r.status === 401) out.push(banner('danger', 'Unauthorized: the token is missing or invalid.', www ? el('code', { text: 'WWW-Authenticate: ' + www }) : null));
    else if (r.status === 403) out.push(banner('danger', 'Forbidden: the server knows who you are, but this credential may not call it.'));
    if (answer && answer.error) {
      var e = answer.error;
      out.push(banner('danger', 'JSON-RPC error' + (e.code != null ? ' ' + e.code : '') + ': ' + (e.message || 'no message')));
      if (e.data !== undefined) out.push(jsonView(e.data));
    } else if (answer) {
      var res = answer.result;
      if (res && typeof res.resultType === 'string' && res.resultType !== 'complete') {
        out.push(banner('warn', 'The server asked for input the console can’t give (resultType: ' + res.resultType + ').'), jsonView(res));
      } else {
        status.appendChild(resultTokensNote(kind, res || {}));
        out.push(RESULT_VIEWS[kind](res || {}));
      }
    } else if (r.status !== 401 && r.status !== 403) {
      out.push(banner(r.ok ? 'warn' : 'danger', r.ok ? 'The response carried no answer to this request.' : 'The request failed with HTTP ' + r.status + '.'));
    }
    if (notes.length) out.push(el('details', { class: 'ti-fold' }, el('summary', { text: notes.length + (notes.length === 1 ? ' notification' : ' notifications') }), jsonView(notes)));
    var head = r.status + ' ' + (r.statusText || '') + '\n' + ['content-type', 'www-authenticate'].map(function (h) { return r.headers.get(h) ? h + ': ' + r.headers.get(h) : null; }).filter(Boolean).join('\n');
    out.push(el('details', { class: 'ti-fold' }, el('summary', { text: 'Raw response' }), el('pre', { class: 'code', text: head + '\n\n' + text })));
    return out;
  }

  // ---- the dialog. One for the page; reopening a primitive picks up what was typed and the last response.
  var tiDialog = null, tiCurrent = null, tiInflight = null, tiDrafts = {};

  function ensureDialog() {
    if (tiDialog) return tiDialog;
    tiDialog = el('dialog', { class: 'ti', 'aria-labelledby': 'ti-title' });
    tiDialog.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); if (tiCurrent) tiCurrent.send(); }
    });
    tiDialog.addEventListener('close', function () {
      if (tiDialog.open) return; // reopened since: the queued event is stale
      if (tiInflight) { tiInflight.abort(); tiInflight = null; }
      if (tiCurrent) { tiCurrent.save(); if (tiCurrent.opener && document.contains(tiCurrent.opener)) tiCurrent.opener.focus(); }
    });
    // A click on the backdrop lands on the dialog element itself.
    tiDialog.addEventListener('click', function (e) { if (e.target === tiDialog) tiDialog.close(); });
    document.body.appendChild(tiDialog);
    return tiDialog;
  }

  function tiField(label, input, hint, required) {
    return el('label', { class: 'ti-field' }, el('span', { class: 'ti-label' }, label, required ? el('span', { class: 'req', text: 'required' }) : null),
      input, hint ? el('span', { class: 'ti-hint', text: hint }) : null);
  }

  function authSection() {
    var input = el('input', { class: 'ti-input', type: 'password', autocomplete: 'off', spellcheck: 'false', id: 'ti-token',
      placeholder: TRY.header.toLowerCase() === 'authorization' ? 'Token (Bearer is added)' : TRY.placeholder });
    input.value = token;
    var store = tokenStore(), note = null;
    if (store) {
      note = el('div', { class: 'ti-saved' }, el('span', { text: (TRY.storage === 'session' ? 'Saved for this tab' : 'Saved in this browser') +
          (TRY.lifetime ? ' for ' + describeLifetime(TRY.lifetime) + ' after the last change' : '') + '.' }),
        el('button', { type: 'button', class: 'btn', text: 'Forget', onclick: function () { forgetToken(); input.value = ''; input.dispatchEvent(new Event('input')); input.focus(); } }));
    }
    var show = el('button', { type: 'button', class: 'btn', 'aria-pressed': 'false', 'aria-controls': 'ti-token', text: 'Show', onclick: function () {
      var on = input.type === 'password'; input.type = on ? 'text' : 'password'; show.textContent = on ? 'Hide' : 'Show'; show.setAttribute('aria-pressed', String(on));
    } });
    input.addEventListener('input', function () { token = input.value; saveToken(); if (tiCurrent) tiCurrent.preview(); });
    return el('div', { class: 'ti-auth' },
      tiField(TRY.header, el('div', { class: 'ti-row' }, input, show), null),
      note,
      FILTERS_GATED ? el('p', { class: 'ti-hint', text: 'The page lists what your browser session may see; the call goes out with this token (and your cookies), which decides what it may do.' }) : null,
      TRY.hint ? mdEl('div', 'ti-hint', TRY.hint) : null);
  }

  // kind: tool | prompt | resource | template. Each builds its inputs and returns { focus, request() } where
  // request() gives { method, params, name, headers } or throws an Error naming what to fix.
  function toolForm(def, draft) {
    var schema = def.inputSchema || {};
    var given = exampleArguments(schema), initial = JSON.stringify(given, null, 2);
    var optional = paramNames(schema).filter(function (k) { return given[k] === undefined; });
    var area = el('textarea', { class: 'ti-input ti-json', spellcheck: 'false', rows: Math.min(18, Math.max(4, initial.split('\n').length + 1)), 'aria-label': 'Arguments (JSON)' });
    area.value = draft ? draft.args : initial;
    var reset = el('button', { type: 'button', class: 'btn', text: 'Reset', onclick: function () { area.value = initial; area.dispatchEvent(new Event('input')); } });
    return {
      nodes: [el('div', { class: 'ti-label' }, el('span', { text: 'Arguments' }), el('small', { text: 'JSON' }), reset), area,
        optional.length ? el('p', { class: 'ti-hint ti-optional', text: 'Optional, left out: ' + optional.join(', ') + '.' }) : null],
      focus: area,
      draft: function () { return { args: area.value }; },
      request: function () {
        var args;
        try { args = area.value.trim() ? JSON.parse(area.value) : {}; } catch (e) { throw new Error('Arguments are not valid JSON: ' + e.message); }
        if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Arguments must be a JSON object.');
        return { method: 'tools/call', params: { name: def.name, arguments: args }, name: def.name, headers: paramHeaders(schema, args) };
      }
    };
  }
  function fieldsForm(list, draft) { // list: [{ name, required, description }]
    var inputs = {};
    var nodes = list.map(function (a) {
      var input = el('input', { class: 'ti-input', type: 'text', spellcheck: 'false', 'data-name': a.name });
      input.value = draft && draft[a.name] != null ? draft[a.name] : '';
      inputs[a.name] = input;
      return tiField(a.name, input, a.description, a.required);
    });
    return {
      nodes: nodes, inputs: inputs, first: list.length ? inputs[list[0].name] : null,
      values: function () { var o = {}; list.forEach(function (a) { o[a.name] = inputs[a.name].value; }); return o; },
      missing: function () { return list.filter(function (a) { return a.required && !inputs[a.name].value; }).map(function (a) { return a.name; }); }
    };
  }
  function promptForm(def, draft) {
    var f = fieldsForm((def.arguments || []).map(function (a) { return { name: a.name, required: a.required === true, description: a.description }; }), draft);
    return {
      nodes: f.nodes.length ? [el('div', { class: 'ti-label' }, 'Arguments')].concat(f.nodes) : el('p', { class: 'ti-none', text: 'No arguments.' }),
      focus: f.first, draft: f.values,
      request: function () {
        var miss = f.missing();
        if (miss.length) throw new Error('Fill in ' + miss.join(', ') + '.');
        var v = f.values(), args = {};
        Object.keys(v).forEach(function (k) { if (v[k] !== '') args[k] = v[k]; });
        return { method: 'prompts/get', params: { name: def.name, arguments: args }, name: def.name };
      }
    };
  }
  function resourceForm(def, templated, draft) {
    if (!templated) {
      return { nodes: el('div', { class: 'ti-uri' }, el('span', { class: 'ti-label', text: 'URI' }), el('code', { text: def.uri })), focus: null, draft: function () { return {}; },
        request: function () { return { method: 'resources/read', params: { uri: def.uri }, name: def.uri }; } };
    }
    var f = fieldsForm(uriVariables(def.uriTemplate), draft);
    var uri = el('code');
    function paint() { uri.textContent = expandUri(def.uriTemplate, f.values()); }
    Object.keys(f.inputs).forEach(function (k) { f.inputs[k].addEventListener('input', paint); });
    paint();
    return {
      nodes: [el('div', { class: 'ti-label' }, 'Variables')].concat(f.nodes, [el('div', { class: 'ti-uri' }, el('span', { class: 'ti-label', text: 'URI' }), uri)]),
      focus: f.first, draft: f.values,
      request: function () {
        var miss = f.missing();
        if (miss.length) throw new Error('Fill in ' + miss.join(', ') + '.');
        var u = expandUri(def.uriTemplate, f.values());
        return { method: 'resources/read', params: { uri: u }, name: u };
      }
    };
  }

  // Tools get a Send coloured by what they may do; prompts and resources are reads.
  function sendLevel(kind, def) {
    if (kind !== 'tool') return 'ok';
    var l = risk(def).level;
    return l === 'ok' ? 'ok' : l === 'warn' ? 'warn' : 'danger';
  }
  var SEND_NOTES = { warn: 'This tool may change data: Send calls it for real.', danger: 'This tool may make destructive changes (or doesn’t say it won’t): Send calls it for real.' };

  function openTryIt(entry, kind, opener) {
    loadToken();
    var def = entry.definition, d = ensureDialog(), draft = tiDrafts[entry._id];
    if (tiInflight) { tiInflight.abort(); tiInflight = null; }
    var form = kind === 'tool' ? toolForm(def, draft && draft.form) : kind === 'prompt' ? promptForm(def, draft && draft.form)
      : resourceForm(def, kind === 'template', draft && draft.form);
    var level = sendLevel(kind, def);
    var error = el('p', { class: 'ti-error', role: 'alert', hidden: true });
    var response = el('div', { class: 'ti-response', 'aria-live': 'polite' });
    if (draft && draft.response) append(response, draft.response);
    var pre = el('pre', { class: 'code ti-request' });
    // A tool call is what the model writes: its arguments, at the same ~4 characters per token.
    var argTokens = kind === 'tool' ? el('span', { class: 'ti-tokens', title: 'Estimated size of the arguments the model writes to call this tool, about 4 characters per token.' }) : null;
    var sendBtn = el('button', { type: 'button', class: 'ti-send ' + level, text: 'Send' });
    var cancelBtn = el('button', { type: 'button', class: 'btn', text: 'Cancel', hidden: true, onclick: function () { if (tiInflight) tiInflight.abort(); } });
    var state = {
      opener: opener,
      build: function () {
        var q = form.request();
        return buildRequest(q.method, q.params, q.name, q.headers);
      },
      preview: function () {
        var req = null;
        try { req = state.build(); pre.textContent = requestText(req); error.hidden = true; }
        catch (e) { pre.textContent = ''; }
        if (argTokens) {
          argTokens.hidden = !req;
          if (req) argTokens.textContent = 'arguments ~' + fmtTokens(Math.ceil(JSON.stringify(req.body.params.arguments || {}).length / 4)) + ' tokens';
        }
      },
      save: function () {
        tiDrafts[entry._id] = { form: form.draft(), response: response.childNodes.length && !response.querySelector('.ti-pending') ? [].slice.call(response.childNodes) : null };
      },
      send: function () {
        var req;
        try { req = state.build(); } catch (e) { error.textContent = e.message; error.hidden = false; return; }
        error.hidden = true;
        if (tiInflight) tiInflight.abort();
        var ctl = new AbortController(), started = performance.now();
        tiInflight = ctl;
        sendBtn.disabled = true;
        cancelBtn.hidden = false;
        response.replaceChildren(el('p', { class: 'ti-none ti-pending', text: 'Sending…' }));
        fetch(TRY.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body), credentials: TRY.cookies ? 'same-origin' : 'omit', cache: 'no-store', signal: ctl.signal })
          .then(function (r) { return r.text().then(function (text) { return [r, text]; }); })
          .then(function (x) {
            if (tiInflight !== ctl) return;
            response.replaceChildren.apply(response, flat(responseView(kind === 'template' ? 'resource' : kind, x[0], x[1], performance.now() - started)));
          }, function (e) {
            if (tiInflight !== ctl) return;
            response.replaceChildren(banner('danger', e && e.name === 'AbortError' ? 'Cancelled.' + (level === 'ok' ? '' : ' The server may have made the change already.') : 'The request didn’t complete: ' + (e && e.message ? e.message : e) + '. The server may be down, or a proxy refused it.'));
          })
          .then(function () {
            if (tiInflight !== ctl) return; // sent again since: that request has the buttons
            tiInflight = null;
            var lost = document.activeElement === cancelBtn || document.activeElement === document.body || document.activeElement === tiDialog;
            sendBtn.disabled = false;
            cancelBtn.hidden = true;
            if (lost && tiCurrent === state && tiDialog.open) sendBtn.focus(); // it dropped focus when it was disabled
          });
      }
    };
    sendBtn.addEventListener('click', state.send);
    var body = el('div', { class: 'ti-body' });
    body.addEventListener('input', state.preview);
    append(body, [
      authSection(),
      el('div', { class: 'ti-form' }, form.nodes),
      error,
      el('div', { class: 'ti-actions' }, sendBtn, cancelBtn, el('span', { class: 'ti-keys', text: (/Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘' : 'Ctrl') + '+Enter' }),
        el('span', { class: 'ti-spacer' }),
        el('button', { type: 'button', class: 'btn', text: 'Copy as curl', onclick: function (e) {
          var req;
          try { req = state.build(); } catch (err) { error.textContent = err.message; error.hidden = false; return; }
          copying(e.currentTarget, copyText(curlOf(req)));
        } })),
      SEND_NOTES[level] ? el('p', { class: 'ti-note ' + level, text: SEND_NOTES[level] }) : null,
      el('details', { class: 'ti-fold' }, el('summary', null, 'Request', argTokens), pre),
      el('h3', { class: 'ti-h', text: 'Response' }),
      response
    ]);
    var KIND_LABELS = { tool: 'Tool', prompt: 'Prompt', resource: 'Resource', template: 'Resource template' };
    d.replaceChildren(
      el('div', { class: 'ti-head' },
        el('span', { class: 'badge plain', text: KIND_LABELS[kind] }),
        el('h2', { id: 'ti-title', text: def.name }),
        el('button', { type: 'button', class: 'ti-close', 'aria-label': 'Close', text: '×', onclick: function () { d.close(); } })),
      body);
    tiCurrent = state;
    state.preview();
    if (!d.open) d.showModal();
    var focus = form.focus || (token ? sendBtn : d.querySelector('#ti-token'));
    if (focus) focus.focus();
  }
  function flat(x) { var out = []; (function f(v) { if (Array.isArray(v)) v.forEach(f); else if (v != null && v !== false) out.push(v); })(x); return out; }

  // The button beside a primitive's Request sample, or null when the console is off or the tool is left out.
  function tryButton(entry, kind) {
    if (!TRY) return null;
    if (kind === 'tool' && TRY.readOnlyOnly && !(entry.definition.annotations && entry.definition.annotations.readOnlyHint === true)) return null;
    return el('button', { class: 'btn try', type: 'button', text: 'Try it', 'aria-haspopup': 'dialog', 'aria-label': 'Try ' + entry.definition.name,
      onclick: function (e) { openTryIt(entry, kind, e.currentTarget); } });
  }

  // ---------------------------------------------------------------- page
  function groupTools(tools) {
    var groups = {}, order = [];
    tools.forEach(function (e) { var g = e.group || ''; if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(e); });
    order.sort(function (a, b) { return a === '' ? 1 : b === '' ? -1 : a.localeCompare(b); });
    var named = order.some(function (g) { return g !== ''; });
    return order.map(function (g) { return { name: g || (named ? 'Other' : ''), items: groups[g] }; });
  }

  // MCP icons: { src, mimeType?, sizes?, theme? }. Only https: and data:image URLs are used (the CSP allows no more),
  // and an <img> never runs script, svg included.
  function iconUrl(icons) {
    if (!Array.isArray(icons)) return null;
    var dark = isDark();
    var ok = icons.filter(function (i) { return i && typeof i.src === 'string' && /^(https:\/\/|data:image\/(png|jpeg|gif|webp|svg\+xml)[;,])/i.test(i.src); });
    var pick = ok.filter(function (i) { return i.theme === (dark ? 'dark' : 'light'); })[0]
      || ok.filter(function (i) { return !i.theme; })[0] || ok[0];
    return pick ? pick.src : null;
  }
  function iconEl(icons, cls) {
    var src = iconUrl(icons);
    return src ? el('img', { class: 'mcp-icon ' + (cls || ''), src: src, alt: '', width: 16, height: 16, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' }) : null;
  }

  var SHOW_META = false, FILTERS_GATED = false;
  // entry.issues: description checks from the server (missing descriptions, missing annotations).
  function issueBadge(entry) {
    var n = entry.issues && entry.issues.length;
    return n ? el('span', { class: 'badge warn', title: entry.issues.join('\n'), text: n + (n === 1 ? ' issue' : ' issues') }) : null;
  }
  function qualityPanel(cat) {
    var rows = [];
    ['tools', 'prompts', 'resources', 'resourceTemplates'].forEach(function (k) {
      (cat[k] || []).forEach(function (e) {
        if (e.issues && e.issues.length) rows.push(el('li', null, el('a', { href: hrefOf(e._id), text: e.definition.name }), ' ' + e.issues.join(' ')));
      });
    });
    if (!rows.length) return null;
    return el('details', { class: 'quality' }, el('summary', { text: 'Description check: ' + rows.length + (rows.length === 1 ? ' item needs' : ' items need') + ' attention' }),
      el('p', { class: 'none', text: 'The description is what a model reads to decide how to use a tool, so a missing one is a bug.' }), el('ul', null, rows));
  }
  function capChips(c) {
    if (!c) return null;
    var chips = [];
    if (c.completions) chips.push(['Completions', 'completion/complete for prompt arguments and resource templates']);
    if (c.subscribe) chips.push(['Subscriptions', 'Clients can subscribe to resource updates']);
    return chips.length ? el('div', { class: 'badges caps' }, chips.map(function (x) { return el('span', { class: 'badge plain', title: x[1], text: x[0] }); })) : null;
  }
  // Links from AddToolbarItem, plus the server's website. Only http(s) or same-site paths become links.
  function toolbar(server, d) {
    var links = (d.links || []).slice();
    if (typeof server.websiteUrl === 'string' && /^https?:\/\//i.test(server.websiteUrl)) links.unshift({ label: 'Website', url: server.websiteUrl, newTab: true });
    links = links.filter(function (l) { return l && typeof l.url === 'string' && /^(https?:\/\/|\/(?!\/))/i.test(l.url); });
    if (!links.length) return null;
    return el('nav', { class: 'toolbar', 'aria-label': 'Links' }, links.map(function (l) {
      return el('a', l.newTab ? { href: l.url, target: '_blank', rel: 'noopener noreferrer', text: l.label } : { href: l.url, text: l.label });
    }));
  }
  function render(app, cat) {
    var server = cat.server || {};
    var d = cat.docs || {};
    var tools = cat.tools || [], prompts = cat.prompts || [], resources = cat.resources || [], templates = cat.resourceTemplates || [];
    assignIds([['tool', tools], ['prompt', prompts], ['resource', resources], ['template', templates]]);
    var groups = groupTools(tools);
    SHOW_META = d.showMeta === true;
    FILTERS_GATED = d.filtersGated === true;
    TRY = tryItConfig(d);
    var title = d.title || server.title || server.name || 'MCP server';
    document.title = title;
    var fav = (typeof d.favicon === 'string' && d.favicon) || iconUrl(server.icons);
    if (fav) {
      var link = document.querySelector('link[rel~="icon"]') || document.head.appendChild(el('link', { rel: 'icon' }));
      link.setAttribute('href', fav);
    }

    // --- sidebar
    var navItems = [];
    function navItem(id, name, kind, dot, searchText, auth, icons) {
      var a = el('a', { class: 'nav-item', href: hrefOf(id), 'data-target': id, 'data-search': (name + ' ' + (searchText || '') + ' ' + authSearch(auth)).toLowerCase() },
        dot !== null ? el('span', { class: 'dot ' + (dot || ''), role: 'img', 'aria-label': DOT_LABELS[dot || ''], title: DOT_LABELS[dot || ''] }) : null,
        iconEl(icons),
        el('span', { class: 'nm', text: name, title: name }),
        auth ? el('span', { class: 'lock', title: 'Restricted: ' + authLabel(auth), html: ICON_LOCK }) : null,
        kind ? el('span', { class: 'kind', text: kind }) : null);
      a._name = searchKey(name);
      navItems.push(a);
      return a;
    }
    var nav = el('nav', { class: 'nav', 'aria-label': 'Contents' });
    append(nav, el('div', { class: 'nav-section' }, navItem('overview', 'Overview & connect', null, null, 'connect setup install')));
    if (tools.length) append(nav, el('div', { class: 'nav-section', 'data-section': '' },
      el('div', { class: 'nav-label' }, el('span', { text: 'Tools' }), el('span', { text: String(tools.length) })),
      groups.map(function (g) {
        return el('div', { 'data-group': '' }, g.name ? el('div', { class: 'nav-group', text: g.name }) : null,
          g.items.map(function (e) { var t = e.definition; return navItem(e._id, t.name, null, risk(t).level, [t.title, t.description, g.name].concat(paramNames(t.inputSchema)).join(' '), e.authorization, t.icons); }));
      })));
    if (prompts.length) append(nav, el('div', { class: 'nav-section', 'data-section': '' },
      el('div', { class: 'nav-label' }, el('span', { text: 'Prompts' }), el('span', { text: String(prompts.length) })),
      el('div', { 'data-group': '' }, prompts.map(function (e) { var p = e.definition; return navItem(e._id, p.name, null, null, [p.title, p.description].concat((p.arguments || []).map(function (a) { return a.name; })).join(' '), e.authorization, p.icons); }))));
    if (resources.length + templates.length) append(nav, el('div', { class: 'nav-section', 'data-section': '' },
      el('div', { class: 'nav-label' }, el('span', { text: 'Resources' }), el('span', { text: String(resources.length + templates.length) })),
      el('div', { 'data-group': '' },
        resources.map(function (e) { var r = e.definition; return navItem(e._id, r.name, null, null, [r.title, r.description, r.uri].join(' '), e.authorization, r.icons); }),
        templates.map(function (e) { var r = e.definition; return navItem(e._id, r.name, '{ }', null, [r.title, r.description, r.uriTemplate].join(' '), e.authorization, r.icons); }))));
    var empty = el('div', { class: 'nav-empty', role: 'status', text: 'No matches.', hidden: true });
    append(nav, empty);

    var search = el('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search tools, prompts and resources', autocomplete: 'off' });
    search.addEventListener('input', function () {
      // Every word has to be there, in any order: "create order" finds create_order.
      var words = search.value.toLowerCase().split(/\s+/).filter(Boolean), any = false;
      navItems.forEach(function (a) {
        var hit = words.every(function (w) { return a.dataset.search.indexOf(w) >= 0; });
        a.hidden = !hit; any = any || hit;
      });
      nav.querySelectorAll('[data-group]').forEach(function (g) { g.hidden = !g.querySelector('.nav-item:not([hidden])'); });
      nav.querySelectorAll('[data-section]').forEach(function (s) { s.hidden = !s.querySelector('.nav-item:not([hidden])'); });
      empty.hidden = any;
    });
    function visibleItems() { return navItems.filter(function (a) { return !a.hidden; }); }
    // Where Enter goes: the match whose name is what was typed, else starts with it, else has it, else the first.
    function bestMatch() {
      var q = searchKey(search.value), best = null, bestRank = 9;
      visibleItems().forEach(function (a) {
        var at = a._name.indexOf(q), rank = a._name === q ? 0 : at === 0 ? 1 : at > 0 ? 2 : 3;
        if (rank < bestRank) { best = a; bestRank = rank; }
      });
      return best;
    }
    nav.addEventListener('keydown', function (e) {
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].indexOf(e.key) < 0) return;
      var items = visibleItems(), i = items.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      if (e.key === 'ArrowUp' && i === 0) { search.focus(); return; }
      var to = e.key === 'ArrowDown' ? Math.min(i + 1, items.length - 1) : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : items.length - 1;
      items[to].focus();
    });
    search.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { var f = visibleItems()[0]; if (f) { e.preventDefault(); f.focus(); } }
      if (e.key === 'Escape') { search.value = ''; search.dispatchEvent(new Event('input')); search.blur(); }
      if (e.key === 'Enter') { var best = bestMatch(); if (best) { best.click(); search.blur(); } }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && document.activeElement !== search && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); search.focus(); }
    });

    // Three modes, the icon showing the current one: follow the system (monitor), light (sun), dark (moon). The first
    // click always changes the look (to the opposite of the system's); the third goes back to following the system.
    var osDark = window.matchMedia('(prefers-color-scheme: dark)');
    var themeBtn = el('button', { class: 'icon-btn', type: 'button' });
    function themeMode() { var t = root.getAttribute('data-theme'); return t === 'dark' || t === 'light' ? t : 'system'; }
    function nextMode(m) {
      var os = osDark.matches ? 'dark' : 'light', other = os === 'dark' ? 'light' : 'dark';
      return m === 'system' ? other : m === other ? os : 'system';
    }
    function modeName(m) { return m === 'system' ? 'follow system' : m; }
    function paintThemeBtn() {
      var m = themeMode();
      themeBtn.innerHTML = m === 'system' ? ICON_SYSTEM : m === 'dark' ? ICON_MOON : ICON_SUN;
      var label = 'Theme: ' + modeName(m) + (m === 'system' ? ' (' + (isDark() ? 'dark' : 'light') + ')' : '') + '. Switch to ' + modeName(nextMode(m));
      themeBtn.setAttribute('aria-label', label);
      themeBtn.title = label;
    }
    themeBtn.addEventListener('click', function () {
      var next = nextMode(themeMode());
      if (next === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', next);
      if (!STATIC) store(THEME_KEY, next);
      paintThemeBtn();
    });
    if (osDark.addEventListener) osDark.addEventListener('change', paintThemeBtn); else if (osDark.addListener) osDark.addListener(paintThemeBtn);
    paintThemeBtn();

    // The served page offers itself as one file when HtmlExport is on; a static export has nothing to offer.
    var download = app.getAttribute('data-download');
    // The file opens in the viewer's mode here: light, dark, or following the system.
    var downloadBtn = download ? el('a', { class: 'icon-btn', href: download, download: true, html: ICON_DOWNLOAD,
      'aria-label': 'Download as HTML', title: 'Download this page as one HTML file that works offline',
      onclick: function () {
        downloadBtn.setAttribute('href', download + '?theme=' + themeMode());
      } }) : null;

    var sidebar = el('aside', { class: 'sidebar', id: 'sidebar', 'aria-label': 'Navigation' },
      el('div', { class: 'side-head' },
        el('div', { class: 'side-title' }, el('strong', { text: title }), server.version ? el('span', { text: 'v' + server.version }) : null),
        el('div', { class: 'side-actions' }, downloadBtn, themeBtn)),
      toolbar(server, d),
      el('div', { class: 'search' }, search, el('kbd', { text: '/' })),
      nav,
      el('div', { class: 'side-foot' }, d.static ? 'Read-only docs' : [el('a', { href: 'catalog.json', text: 'catalog.json' }), TRY ? null : ' · read-only docs']));

    // --- content
    var counts = [
      tools.length ? tools.length + ' tools' : null,
      prompts.length ? prompts.length + ' prompts' : null,
      resources.length + templates.length ? (resources.length + templates.length) + ' resources' : null
    ].filter(Boolean);
    var conn = connection(d);
    var endpointText = conn ? (conn.stdio ? conn.line : conn.url) : null;
    var overviewLeft = el('div', { class: 'l' },
      el('h1', null, iconEl(server.icons, 'lg'), title),
      el('div', { class: 'meta' },
        server.version ? el('span', null, 'Version ', el('b', { text: server.version })) : null,
        server.name && server.name !== title ? el('span', null, 'Server ', el('b', { text: server.name })) : null,
        cat.protocolVersion ? el('span', { title: 'MCP protocol version the server is configured for' }, 'Protocol ', el('b', { text: cat.protocolVersion })) : null,
        counts.length ? el('span', { text: counts.join(' · ') }) : null),
      capChips(cat.capabilities),
      tools.length ? el('p', { class: 'cost', title: 'Name, description and input schema of every tool, about 4 characters per token. An estimate.' },
        'Context cost: all tools together are about ', el('b', { text: '~' + fmtTokens(tools.reduce(function (n, e) { return n + toolTokens(e.definition); }, 0)) + ' tokens' }),
        ' in every conversation that enables them.') : null,
      qualityPanel(cat),
      Array.isArray(d.unlisted) && d.unlisted.length ? el('div', { class: 'callout unlisted' }, el('span', { class: 'lbl', text: 'May be incomplete' }),
        el('div', { text: 'This server also lists ' + d.unlisted.join(', ') + ' while it runs, which this page can\u2019t show. Connect a client to see all of them.' })) : null,
      mdEl('div', '', d.description || server.description),
      d.description && cat.instructions ? el('div', { class: 'callout' }, el('span', { class: 'lbl', text: 'Instructions for the model' }), mdEl('div', '', cat.instructions)) : null,
      !d.description && !server.description ? mdEl('div', '', cat.instructions) : null,
      conn ? el('div', { class: 'endpoint' }, el('span', { class: 'tag', text: conn.stdio ? 'STDIO' : 'HTTP' }), el('code', { text: endpointText }), copyButton(function () { return endpointText; })) : null,
      !conn ? null
        : conn.stdio ? el('p', { class: 'none' }, 'Transport: stdio. The client starts the server as a local process with this command.')
        : el('p', { class: 'none' }, 'Transport: Streamable HTTP.' + (d.authHeader ? ' Requires the ' : ''), d.authHeader ? el('code', { text: d.authHeader }) : null, d.authHeader ? ' header.' : ''),
      d.authHint ? el('div', { class: 'callout' }, el('span', { class: 'lbl', text: 'Authentication' }), mdEl('div', '', d.authHint)) : null);
    var overview = el('section', { class: 'row', id: 'overview', 'data-nav': 'overview' }, overviewLeft, el('div', { class: 'r' }, connectPanel(cat)));

    var main = el('main', { class: 'content', id: 'main', tabindex: '-1' }, overview);
    if (tools.length) {
      append(main, heading('tools', 'Tools', tools.length));
      groups.forEach(function (g) {
        if (g.name) append(main, el('div', { class: 'row heading' }, el('div', { class: 'l' }, el('h3', { class: 'group', text: g.name })), el('div', { class: 'r' })));
        g.items.forEach(function (e) { append(main, safeSection(toolSection, e, 'tool')); });
      });
    }
    if (prompts.length) { append(main, heading('prompts', 'Prompts', prompts.length)); prompts.forEach(function (p) { append(main, safeSection(promptSection, p, 'prompt')); }); }
    if (resources.length + templates.length) {
      append(main, heading('resources', 'Resources', resources.length + templates.length));
      resources.forEach(function (r) { append(main, safeSection(function (e) { return resourceSection(e, false); }, r, 'resource')); });
      templates.forEach(function (r) { append(main, safeSection(function (e) { return resourceSection(e, true); }, r, 'resource template')); });
    }

    var layout = el('div', { class: 'layout' }, sidebar, el('div', { class: 'content-wrap', style: null }));
    var menuBtn = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Menu', 'aria-expanded': 'false', 'aria-controls': 'sidebar', html: ICON_MENU, onclick: function () { menuBtn.setAttribute('aria-expanded', String(layout.classList.toggle('nav-open'))); } });
    var topbar = el('div', { class: 'topbar' }, menuBtn, el('strong', { text: title }));
    layout.replaceChild(el('div', { class: 'content' }, topbar, main), layout.lastChild);
    nav.addEventListener('click', function (e) {
      if (!e.target.closest('.nav-item')) return;
      layout.classList.remove('nav-open');
      menuBtn.setAttribute('aria-expanded', 'false');
    });
    app.replaceChildren(el('a', { class: 'skip', href: '#main', onclick: function (e) { e.preventDefault(); main.focus(); main.scrollIntoView(); } , text: 'Skip to content' }), layout);

    // --- scroll spy + deep links
    var byTarget = {};
    navItems.forEach(function (a) { byTarget[a.dataset.target] = a; });
    var active = null;
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var a = byTarget[en.target.dataset.nav];
        if (!a || a === active) return;
        if (active) { active.classList.remove('active'); active.removeAttribute('aria-current'); }
        active = a; a.classList.add('active'); a.setAttribute('aria-current', 'location');
        var nr = nav.getBoundingClientRect(), ar = a.getBoundingClientRect();
        if (ar.top < nr.top || ar.bottom > nr.bottom) a.scrollIntoView({ block: 'nearest' });
      });
    }, { rootMargin: '0px 0px -75% 0px' });
    main.querySelectorAll('[data-nav]').forEach(function (s) { observer.observe(s); });

    if (location.hash.length > 1) {
      var target = document.getElementById(idFromHash(location.hash));
      if (target) target.scrollIntoView();
    }
  }

  // Names compared the way people type them: "Create Order" is create_order.
  function searchKey(s) { return String(s).toLowerCase().replace(/[\s_.\/-]+/g, ' ').trim(); }

  function paramNames(schema) {
    return schema && schema.properties && typeof schema.properties === 'object' ? Object.keys(schema.properties) : [];
  }

  function init() {
    var app = document.getElementById('app');
    function fail(text) { app.replaceChildren(el('div', { class: 'error', text: text })); }
    function show(cat) {
      try { render(app, cat); }
      catch (e) { if (window.console) console.error(e); fail('Could not show the server catalog: ' + e.message); }
    }
    // A static export carries its catalog inline; the served page fetches it.
    var inline = document.getElementById('mcp-catalog');
    if (inline) {
      var cat;
      try { cat = JSON.parse(inline.textContent); } catch (e) { fail('Could not load the server catalog: ' + e.message); return; }
      show(cat);
      return;
    }
    fetch(app.getAttribute('data-catalog'), { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error(r.status + ' ' + r.statusText); return r.json(); })
      .then(show, function (e) { fail('Could not load the server catalog: ' + e.message); });
  }
})();

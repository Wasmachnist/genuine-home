/* Play Genuine in the dark mode of Samsung Internet.

   That browser recolours every page when the phone is in dark mode, also a page that is dark already, and there is
   no way for a page to refuse. What it does, measured on a real phone:
     backgrounds and gradients   become almost black, whatever colour they were
     buttons                     become dark grey
     text                        very light text stays; everything else is turned around, so black becomes white
     drawings (svg)              all colours move to the middle, so black becomes grey
     canvas, and small pictures that repeat as a background: left alone
     filters                     are applied after all this, on the changed colours

   So this file hands the colours over in a form that survives. It only runs in Samsung Internet, and it can't see
   whether dark mode is on: the page has to look the same with and without it. It goes through the styles once:
     a dark colour               also comes as a small picture of that colour
     a light colour, dark text   is written as its opposite and turned around by a filter
     light grey text             gets just light enough to be left alone
     pixel drawings              are drawn on a canvas, and so are the page's background and the chess and checkers boards
   Pages need nothing for this but the script itself, at the end of <head>, after the styles. */
(() => {
  const UA = navigator.userAgent;
  if (!/SamsungBrowser/.test(UA) || +(UA.match(/Chrome\/(\d+)/) || [])[1] < 111) return;
  const root = document.documentElement;
  root.classList.add('sam');

  const DRAWN = 'svg[shape-rendering],svg[data-canvas]';   // drawings that go on a canvas; icons in the colour of the text stay as they are

  /* ---------- colours ---------- */
  const pen = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d');
  const TOKEN = /var\((--[\w-]+)|#[\da-f]{3,8}\b|(?:rgb|hsl)a?\([^()]*\)|\b(?:white|black)\b/gi;
  const read = t => {                               // '#fff' -> [255, 255, 255, 1]
    const mix = (t = t.trim()).match(/^color\(srgb ([^)]*)\)$/); if (mix) { const v = mix[1].split(/[ /]+/).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; }
    if (!/^(#[\da-f]{3,8}|(?:rgb|hsl)a?\([^()]*\)|white|black)$/i.test(t)) return null;
    pen.fillStyle = '#000'; pen.fillStyle = t; const s = pen.fillStyle;
    return s[0] === '#' ? [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)).concat(1) : s.match(/[\d.]+/g).map(Number);
  };
  const lum = c => (.299 * c[0] + .587 * c[1] + .114 * c[2]) / 255;
  const css = c => `rgba(${c.slice(0, 3).map(Math.round)},${c[3]})`;
  const flip = c => [255 - c[0], 255 - c[1], 255 - c[2], c[3]];
  const tiles = new Map();
  const tile = c => {
    const k = css(c);
    if (!tiles.has(k)) { pen.clearRect(0, 0, 8, 8); pen.fillStyle = k; pen.fillRect(0, 0, 8, 8); tiles.set(k, `url(${pen.canvas.toDataURL()})`); }
    return tiles.get(k);
  };
  // light grey and pale tints: up to the brightness where the browser leaves text alone
  const lift = (c, from = .755) => { const y = lum(c); if (c[3] < 1 || y < from || y >= .853) return c; const t = (.854 - y) / (1 - y); return [0, 1, 2].map(i => c[i] + (255 - c[i]) * t).concat(1); };

  /* ---------- the variables: is it always a light colour, or (also) a dark one? ---------- */
  const values = new Map(), known = new Map(), mixed = new Set();
  const RAW = { '--light': 1, '--dark': 1 };        // the squares of the boards have pieces on them: never turn those around
  const note = (n, v) => { if (!values.has(n)) values.set(n, new Set()); values.get(n).add(v.trim()); };
  const join = (r, x) => !x ? r : !r ? x : { lo: Math.min(r.lo, x.lo), hi: Math.max(r.hi, x.hi), clear: r.clear || x.clear };
  function look(name, back) {                       // {lo, hi, clear}: the darkest and the lightest it gets, and whether you can see through it. Null when it is no colour
    if (known.has(name)) return known.get(name);
    known.set(name, null); let r = null;
    for (const v of values.get(name) || (back ? [back] : [])) r = join(r, span(v));
    known.set(name, r); return r;
  }
  function span(v) {
    let r = null;
    for (const m of v.matchAll(TOKEN)) {
      let x;
      if (m[1]) x = look(m[1], (v.slice(m.index).match(/^var\(--[\w-]+,\s*(#[\da-f]+)/i) || [])[1]);
      else { const c = read(m[0]), y = c && (c[3] < .6 ? 0 : lum(c)); x = c && { lo: y, hi: y, clear: c[3] < 1 }; }
      r = join(r, x);
    }
    return r;
  }
  const isLight = v => { const x = span(v); return !!x && x.lo >= .5 && ![...v.matchAll(TOKEN)].some(m => RAW[m[1]]); };
  const opposite = v => v.replace(TOKEN, (m, n) => n ? (look(n) || values.has(n) === false ? `var(${n}-i` : m) : css(flip(read(m))));
  const single = v => /^var\(--[\w-]+(,\s*#[\da-f]+)?\)$/i.test(v) || !!read(v);
  const picture = (v, light) => {                   // the same colour as a small picture, when it is one colour
    const c = read(v); if (c) return tile(light ? flip(c) : c);
    const m = v.match(/^var\((--[\w-]+)(?:,\s*(#[\da-f]+))?\)$/i); return m ? `var(${m[1]}-t${m[2] ? ',' + tile(light ? flip(read(m[2])) : read(m[2])) : ''})` : 'none';
  };

  /* ---------- one block of declarations ---------- */
  function variables(get, names, set) {
    for (const n of names) {
      if (!/^--/.test(n) || /-(i|t)$|^--(nf|inv|in)$/.test(n) || mixed.has(n)) continue;
      const v = get(n).trim(), c = read(v), light = (look(n) || {}).lo >= .5 && !RAW[n];
      if (c) { const l = RAW[n] ? c : lift(c); if (l !== c) set(n, css(l)); set(n + '-i', css(flip(l))); set(n + '-t', tile(light ? flip(l) : l)); }
      else if (look(n)) { set(n + '-i', opposite(v)); set(n + '-t', single(v) ? picture(v, light) : 'none'); }
    }
  }
  // of the shadows on something light only the ones inside it survive: turned around, a dark shadow would glow
  const inner = v => v.split(/,(?![^()]*\))/).filter(x => /inset/.test(x) || (span(x) || {}).lo >= .5).join(',') || 'none';
  function box(get, set, inside) {                  // returns true when it was a background; inside: it stands on something that is turned around already
    const bg = (get('background') || get('background-color')).trim(), f = get('filter');
    if (f && f !== 'none' && !inside) set('filter', 'var(--inv,) ' + f, 'filter');
    if (!bg || /url\(|text/.test(bg) || /text/.test(get('background-clip') + get('-webkit-background-clip'))) return !!bg;
    const light = isLight(bg), one = single(bg), x = span(bg);
    if (!inside) { set('--inv', light ? 'invert(1)' : ' ', 'background'); set('--in', light ? '1' : 'inherit', 'background'); }
    if (light || (inside && x)) {
      if (one) { set('background-color', opposite(bg), 'background'); set('background-image', light ? picture(bg, true) : read(bg) ? tile(flip(read(bg))) : 'none', 'background'); }
      else set('background', opposite(bg), 'background');
      for (const p of ['color', 'box-shadow', 'border', 'border-color', 'text-shadow']) { const v = get(p); if (v && span(v)) set(p, opposite(p === 'box-shadow' && light ? inner(v) : v), p); }
    } else if (one && x && !(x.clear && read(bg) && lum(read(bg)) < .25)) {   // a dark veil comes through well enough by itself
      set('background-image', picture(bg, false), 'background'); if (x.clear) set('background-color', 'transparent', 'background');
    }
    return true;
  }

  /* ---------- all the styles of the page ---------- */
  const walk = (list, f) => { for (const r of list) { if (r.style && r.selectorText) f(r); if (r.cssRules && !r.selectorText && !/^@(-webkit-)?keyframes/.test(r.cssText.slice(0, 20))) walk(r.cssRules, f); } };
  const sheets = [...document.styleSheets].map(s => { try { return s.cssRules; } catch { return []; } });
  for (const s of sheets) walk(s, r => { for (const n of r.style) if (n.startsWith('--')) note(n, r.style.getPropertyValue(n)); });
  // mixed colours are only known on the page itself: the browser works them out for every element that has its own background colour
  for (const [n, v] of values) if ([...v].some(x => /^color-mix/.test(x))) { mixed.add(n); known.set(n, { lo: 0, hi: 0 }); try { CSS.registerProperty({ name: n, syntax: '<color>', inherits: true, initialValue: 'transparent' }); } catch {} }
  const mixes = el => { const s = getComputedStyle(el); for (const n of mixed) { const c = read(s.getPropertyValue(n)); if (c) { el.style.setProperty(n + '-t', tile(c)); el.style.setProperty(n + '-i', css(flip(c))); } } };
  const later = [];
  for (const s of sheets) walk(s, r => {
    const st = r.style, get = p => st.getPropertyValue(p), set = (p, v, like) => st.setProperty(p, v, like ? st.getPropertyPriority(like) || st.getPropertyPriority(like + '-color') : '');
    const inside = [], also = (p, v, like) => inside.push(`${p}:${v}${like && st.getPropertyPriority(like) ? '!important' : ''}`), c = get('color'), x = c && span(c);
    variables(get, [...st], set);
    if (!isLight(get('background') || get('background-color'))) box(get, also, true);
    if (!inside.length && x) also('color', read(c) ? css(lift(flip(read(c)), .55)) : opposite(c), 'color');
    if (inside.length) later.push([r, `@container style(--in:1){${r.selectorText}{${inside.join(';')}}}`]);
    if (!box(get, set) && x && read(c)) { const l = lift(read(c)); if (lum(l) > lum(read(c)) + .001) set('color', css(l), 'color'); }
  });
  for (const [r, text] of later.reverse()) { const p = r.parentRule || r.parentStyleSheet, i = [...p.cssRules].indexOf(r); try { p.insertRule(text, i + 1); } catch {} }

  try { CSS.registerProperty({ name: '--inv', syntax: '*', inherits: false }); } catch {}
  const own = document.createElement('style');
  own.textContent = `
    *,*::before,*::after{filter:var(--inv,none)}
    @container style(--in:1){*,*::before,*::after{--inv: !important}img,video,canvas,${DRAWN},.emoji{filter:invert(1)}svg canvas{filter:none}}
    .sam body{isolation:isolate}
    .sam body>canvas.ground{position:fixed;left:0;top:0;width:100%;height:100lvh;z-index:-1;pointer-events:none}
    .sam .board{position:relative;isolation:isolate}
    .sam .board>canvas{position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;image-rendering:pixelated}
    .sam .board>.cell{background:none}`;
  document.head.append(own);

  /* ---------- what appears on the page later ---------- */
  const done = new WeakMap();
  function inline(el) {
    const st = el.style, names = [...st].filter(n => n.startsWith('--') && !/-(i|t)$|^--(nf|inv|in)$/.test(n));
    if (names.length) {
      const now = names.map(n => n + st.getPropertyValue(n)).join(); if (done.get(el) !== now) {
        done.set(el, now); for (const n of names) if (!values.has(n)) note(n, st.getPropertyValue(n));
        variables(p => st.getPropertyValue(p), names, (p, v) => st.setProperty(p, v));
      }
    }
    if (st.getPropertyValue('--nf') || !/background|color/.test(el.getAttribute('style'))) return;
    const more = [], text = el.getAttribute('style'), set = (p, v) => more.push(`${p}:${v}`);
    box(p => st.getPropertyValue(p), set);
    if (more.length) el.setAttribute('style', `${text};--nf:1;${more.join(';')}`);   // added at the end: some styles look at the text itself
  }

  const num = (e, a) => +e.getAttribute(a) || 0;
  const SHAPES = { path: e => new Path2D(e.getAttribute('d')), rect: e => { const p = new Path2D(); p.roundRect(num(e, 'x'), num(e, 'y'), num(e, 'width'), num(e, 'height'), num(e, 'rx')); return p; } };
  function drawing(svg) {
    const vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    if (vb.length !== 4 || svg.querySelector('foreignObject')) return;
    const all = [...svg.querySelectorAll('*')]; if (!all.length || all.some(e => !SHAPES[e.tagName] && e.tagName !== 'g' && e.tagName !== 'text')) return;
    const [x, y, w, h] = vb, k = Math.max(1, Math.min(8, Math.ceil((svg.clientWidth || +svg.getAttribute('width') || w) * devicePixelRatio / w)));
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = Math.round(w * k); c.height = Math.round(h * k); g.scale(k, k); g.translate(-x, -y);
    const paint = (e, alpha) => {
      const s = getComputedStyle(e); alpha *= +s.opacity; g.save();
      const t = e.transform.baseVal.consolidate(); if (t) { const m = t.matrix; g.transform(m.a, m.b, m.c, m.d, m.e, m.f); }
      if (e.tagName === 'g') for (const n of e.children) paint(n, alpha);
      else if (s.fill !== 'none') { g.globalAlpha = alpha * +s.fillOpacity; g.fillStyle = s.fill; 
        if (e.tagName === 'text') { g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; g.textAlign = { middle: 'center', end: 'right' }[s.textAnchor] || 'left'; g.fillText(e.textContent, num(e, 'x'), num(e, 'y')); }
        else g.fill(SHAPES[e.tagName](e), s.fillRule);
      }
      g.restore();
    };
    for (const e of svg.children) paint(e, 1);
    const f = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    for (const [n, v] of Object.entries({ x, y, width: w, height: h })) f.setAttribute(n, v);
    c.style.cssText = 'display:block;position:static;width:100%;height:100%;image-rendering:pixelated'; f.append(c); svg.replaceChildren(f);
  }

  function board(b) {
    const cells = b.querySelectorAll(':scope>.cell'), n = Math.sqrt(cells.length); if (n !== 8 && n !== 10) return;
    const s = getComputedStyle(b), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = n;
    cells.forEach((e, i) => { g.fillStyle = s.getPropertyValue(e.classList.contains('light') ? '--light' : '--dark'); g.fillRect(i % n, Math.floor(i / n), 1, 1); });
    b.append(c);
  }

  const ground = Object.assign(document.createElement('canvas'), { className: 'ground', width: 1, height: 1 });
  ground.setAttribute('aria-hidden', 'true');
  let was = '';
  function floor() {
    const c = getComputedStyle(document.body).backgroundColor; if (!ground.isConnected) document.body.append(ground);
    if (c !== was) { was = c; const g = ground.getContext('2d'); g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); }
  }

  const fresh = el => {
    if (el.nodeType !== 1) return;
    for (const e of [el, ...el.querySelectorAll(`[style],[data-ground],${DRAWN}`)]) {
      if (mixed.size && (e.dataset.ground || e === document.body)) mixes(e);
      if (e.hasAttribute('style') && !(e instanceof SVGElement)) inline(e);
      if (e.matches(DRAWN)) drawing(e);
    }
  };
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'attributes') { if (m.target === document.body || m.target === root) floor(); if (m.attributeName === 'data-ground' && mixed.size) mixes(m.target); if (m.attributeName === 'style' && m.target.hasAttribute('style') && !(m.target instanceof SVGElement)) inline(m.target); continue; }
      m.addedNodes.forEach(fresh);
      if (m.target.classList?.contains('board') && !m.target.querySelector(':scope>canvas')) board(m.target);
    }
    if (document.body && !ground.isConnected) floor();
  }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'data-ground', 'class'] });
})();

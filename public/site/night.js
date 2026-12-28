/* Play Genuine in the dark mode of Samsung Internet.

   That browser recolours every page when the phone is in dark mode, also a page that is dark already, and there is
   no way for a page to refuse. What it does, measured on a real phone:
     backgrounds and gradients   become almost black, whatever colour they were
     buttons                     become dark grey
     text                        very light text stays; everything else is turned around, so black becomes white
     drawings (svg)              all colours move to the middle, so black becomes grey
     canvas                      left alone
     small pictures that repeat as a background: about half as bright, but the colour stays right
     filters                     are skipped, so turning a colour around does not work

   So this file hands the colours over in a form that survives. It only runs in Samsung Internet, and it can't see
   whether dark mode is on: the page has to look the same with and without it. It goes through the styles once:
     a background                also comes as a small picture of the same colour
     a light button              is drawn on a canvas on top of itself, with its words, so it stays light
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
  const single = v => /^var\(--[\w-]+(,\s*#[\da-f]+)?\)$/i.test(v) || !!read(v);
  const picture = v => {                            // the same colour as a small picture, when it is one colour
    const c = read(v); if (c) return tile(c);
    const m = v.match(/^var\((--[\w-]+)(?:,\s*(#[\da-f]+))?\)$/i); return m ? `var(${m[1]}-t${m[2] ? ',' + tile(read(m[2])) : ''})` : 'none';
  };

  /* ---------- one block of declarations ---------- */
  function variables(get, names, set) {
    for (const n of names) {
      if (!/^--/.test(n) || /-t$|^--(nf|skin)$/.test(n) || mixed.has(n)) continue;
      const v = get(n).trim(), c = read(v);
      if (c) { const l = RAW[n] ? c : lift(c); if (l !== c) set(n, css(l)); set(n + '-t', tile(l)); }
      else if (look(n)) set(n + '-t', single(v) ? picture(v) : 'none');
    }
  }
  function box(get, set) {                          // returns true when it was a background
    const bg = (get('background') || get('background-color')).trim(); if (!bg) return false;
    const one = single(bg), x = span(bg);
    set('--skin', one && isLight(bg) ? bg : 'none', 'background');           // light: is it a button, then faces() below draws it
    if (/url\(|text/.test(bg) || /text/.test(get('background-clip') + get('-webkit-background-clip'))) return true;
    if (one && x && !(x.clear && read(bg) && lum(read(bg)) < .25)) {         // a dark veil comes through well enough by itself
      set('background-image', picture(bg), 'background'); if (x.clear) set('background-color', 'transparent', 'background');
    }
    return true;
  }

  /* ---------- all the styles of the page ---------- */
  const walk = (list, f) => { for (const r of list) { if (r.style && r.selectorText) f(r); if (r.cssRules && !r.selectorText && !/^@(-webkit-)?keyframes/.test(r.cssText.slice(0, 20))) walk(r.cssRules, f); } };
  const sheets = [...document.styleSheets].map(s => { try { return s.cssRules; } catch { return []; } });
  for (const s of sheets) walk(s, r => { for (const n of r.style) if (n.startsWith('--')) note(n, r.style.getPropertyValue(n)); });
  // mixed colours are only known on the page itself: the browser works them out for every element that has its own background colour
  for (const [n, v] of values) if ([...v].some(x => /^color-mix/.test(x))) { mixed.add(n); known.set(n, { lo: 0, hi: 0 }); try { CSS.registerProperty({ name: n, syntax: '<color>', inherits: true, initialValue: 'transparent' }); } catch {} }
  const mixes = el => { const s = getComputedStyle(el); for (const n of mixed) { const c = read(s.getPropertyValue(n)); if (c) el.style.setProperty(n + '-t', tile(c)); } };
  for (const s of sheets) walk(s, r => {
    const st = r.style, get = p => st.getPropertyValue(p), set = (p, v, like) => st.setProperty(p, v, like ? st.getPropertyPriority(like) || st.getPropertyPriority(like + '-color') : '');
    const c = get('color'), x = c && span(c);
    variables(get, [...st], set);
    if (!box(get, set) && x && read(c)) { const l = lift(read(c)); if (lum(l) > lum(read(c)) + .001) set('color', css(l), 'color'); }
  });
  try { CSS.registerProperty({ name: '--skin', syntax: '*', inherits: false }); } catch {}
  const own = document.createElement('style');
  own.textContent = `
    .sam .skin-at{position:relative}.sam .skinned>.skin{position:absolute;left:0;top:0;width:100%;height:100%;max-width:none;margin:0;pointer-events:none;image-rendering:auto}
    .sam body{isolation:isolate}
    .sam body>canvas.ground{position:fixed;left:0;top:0;width:100%;height:100lvh;z-index:-1;pointer-events:none}
    .sam .board{position:relative;isolation:isolate}
    .sam .board>canvas{position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;image-rendering:pixelated}
    .sam .board>.cell{background:none}.sam .piece.w{filter:none}.sam .piece.king::after{content:none}
    .sam .disc{position:absolute;left:-14%;top:-14%;width:128%;height:128%;pointer-events:none}`;
  document.head.append(own);

  /* ---------- what appears on the page later ---------- */
  const done = new WeakMap();
  function inline(el) {
    const st = el.style, names = [...st].filter(n => n.startsWith('--') && !/-t$|^--(nf|skin)$/.test(n));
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

  /* A draught is a gradient, and that turns black, the white ones too. So the draughts are drawn, and so are the dots
     that show where you can go. */
  function disc(el) {
    const cell = el.parentElement.classList, s = getComputedStyle(el), v = n => s.getPropertyValue(n).trim(), c = document.createElement('canvas'), g = c.getContext('2d'); c.className = 'disc'; c.width = c.height = 128;
    const ring = (r, w, colour) => { g.beginPath(); g.arc(64, 64, r, 0, 7); g.lineWidth = w; g.strokeStyle = colour; g.stroke(); };
    if (el.classList.contains('target')) {
      const cap = el.classList.contains('cap'), colour = cap ? '#ff4d8d' : '#ffd21f'; if (parseFloat(s.borderTopWidth)) ring(46, 8, colour); else { g.fillStyle = colour; g.beginPath(); g.arc(64, 64, 50, 0, 7); g.fill(); }
    } else {
      const white = el.classList.contains('w'), mark = cell.contains('selected') ? v('--green') : cell.contains('mustcap') ? v('--pink') : '', f = g.createRadialGradient(48, 44, 2, 64, 64, 54);
      for (const [at, colour] of white ? [[0, '#fff'], [.6, '#f3efe4'], [1, '#b9ad92']] : [[0, '#6a6a6a'], [.58, '#2a2a2a'], [1, '#0c0c0c']]) f.addColorStop(at, colour);
      if (mark) ring(55, 9, mark); g.fillStyle = f; g.beginPath(); g.arc(64, 64, 50, 0, 7); g.fill(); ring(48, 4, white ? '#cbbf9f' : '#8a8a8a');
      if (el.classList.contains('king')) { g.fillStyle = white ? '#6f6038' : '#ffdf00'; g.font = '64px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('♛', 64, 66); }
    }
    el.append(c);
  }
  function board(b) {
    const cells = b.querySelectorAll(':scope>.cell'), n = Math.sqrt(cells.length); if (n !== 8 && n !== 10) return;
    const s = getComputedStyle(b), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = n;
    cells.forEach((e, i) => { g.fillStyle = s.getPropertyValue(e.classList.contains('light') ? '--light' : '--dark'); g.fillRect(i % n, Math.floor(i / n), 1, 1); });
    b.querySelectorAll('.piece,.target').forEach(disc); b.append(c);
  }

  /* ---------- light buttons ----------
     In dark mode a white button turns grey or black, and a filter doesn't help (seen on a real phone, 28 December 2026).
     A canvas is left alone. So every light button gets one on top, with the same colour, the same shadow and the same words.
     The button itself stays underneath, for whoever clicks it or has it read out. */
  const shadows = v => v === 'none' ? [] : v.split(/,(?![^()]*\))/).map(x => ({ c: read(x.match(/(?:rgba?|color)\([^)]*\)/)[0]), n: x.replace(/(?:rgba?|color)\([^)]*\)/, '').match(/-?[\d.]+(?=px)/g).map(Number), inside: /inset/.test(x) }));
  // the browser may hand us its own version of the colour of the words: on a light button they are always dark
  const dark = c => lum(c) > .55 ? flip(c) : c;
  function face(el, s, bg) {
    const box = el.getBoundingClientRect(), k = devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
    const scale = box.width / el.offsetWidth || 1, bl = parseFloat(s.borderLeftWidth) || 0, bt = parseFloat(s.borderTopWidth) || 0;
    let c = el.querySelector(':scope>canvas.skin'); if (!c) { c = document.createElement('canvas'); c.className = 'skin'; c.setAttribute('aria-hidden', 'true'); el.append(c); }
    el.classList.toggle('skinned', true); if (s.position === 'static') el.classList.add('skin-at');
    c.width = Math.round(W * k); c.height = Math.round(H * k); const g = c.getContext('2d'); g.scale(k, k);
    g.fillStyle = css(bg); g.fillRect(0, 0, W, H);
    for (const { c: colour, n: [x, y, , spread = 0], inside } of shadows(s.boxShadow).reverse()) {
      if (!inside || !colour) continue; const p = new Path2D(); p.rect(0, 0, W, H); p.rect(spread + x, spread + y, Math.max(0, W - 2 * spread), Math.max(0, H - 2 * spread)); g.fillStyle = css(colour); g.fill(p, 'evenodd');
    }
    const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (let t; (t = words.nextNode());) {
      if (!t.data.trim()) continue; const f = getComputedStyle(t.parentElement), colour = read(f.color); if (!colour || f.visibility === 'hidden') continue;
      g.font = `${f.fontStyle} ${f.fontWeight} ${f.fontSize} ${f.fontFamily}`; g.letterSpacing = f.letterSpacing === 'normal' ? '0px' : f.letterSpacing; g.fillStyle = css(dark(colour)); g.globalAlpha = +f.opacity;
      const up = g.measureText('x').fontBoundingBoxAscent, lines = [];
      for (let i = 0; i < t.length; i++) { r.setStart(t, i); r.setEnd(t, i + 1); const b = r.getClientRects()[0]; if (!b || !b.width) continue; const l = lines[lines.length - 1]; if (l && Math.abs(l.top - b.top) < 3) l.text += t.data[i]; else lines.push({ top: b.top, left: b.left, text: t.data[i] }); }
      for (const l of lines) g.fillText(f.textTransform === 'uppercase' ? l.text.toUpperCase() : l.text, (l.left - box.left) / scale - bl, (l.top - box.top) / scale - bt + up);
      g.globalAlpha = 1;
    }
  }
  // only words: no pictures, and nothing that the styles put in front of or behind them
  const extra = e => ['::before', '::after'].some(p => !/^(none|normal)$/.test(getComputedStyle(e, p).content));
  const plain = el => !extra(el) && ![...el.querySelectorAll('*')].some(e => e.className !== 'skin' && (/^(img|svg|canvas|gu-face|input|video)$/i.test(e.tagName) || extra(e)));
  function faces() {
    asked = 0; if (!document.body) return;
    for (const el of document.querySelectorAll('a,button,[role=button]')) {
      const s = getComputedStyle(el), skin = s.getPropertyValue('--skin').trim(), bg = skin && skin !== 'none' && read(skin);
      if (bg && bg[3] === 1 && plain(el)) face(el, s, bg);
      else if (el.classList.contains('skinned')) { el.classList.remove('skinned', 'skin-at'); el.querySelector(':scope>canvas.skin')?.remove(); }
    }
  }
  let asked = 0; const ask = () => { asked ||= requestAnimationFrame(() => requestAnimationFrame(faces)); };
  for (const n of ['pointerover', 'pointerout', 'pointerdown', 'pointerup', 'focusin', 'focusout', 'resize', 'load', 'transitionend']) addEventListener(n, ask, true);
  document.fonts.addEventListener('loadingdone', ask);

  const ground = Object.assign(document.createElement('canvas'), { className: 'ground', width: 1, height: 1 });
  ground.setAttribute('aria-hidden', 'true');
  let was = '';
  function floor() {
    const c = getComputedStyle(document.body).backgroundColor; if (!ground.isConnected) document.body.append(ground);
    if (c !== was) { was = c; const g = ground.getContext('2d'); g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); }
  }

  addEventListener('transitionend', e => { if (e.target === document.body || e.target === root) floor(); });   // the colour of the page can fade to another one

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
      if (m.type === 'characterData') continue;
      m.addedNodes.forEach(fresh);
      if (m.target.classList?.contains('board') && !m.target.querySelector(':scope>canvas')) board(m.target);
    }
    if (document.body && !ground.isConnected) floor();
    if (list.some(m => m.type !== 'childList' || [...m.addedNodes, ...m.removedNodes].some(n => n.className !== 'skin'))) ask();
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'data-ground', 'class', 'hidden', 'disabled', 'aria-selected', 'aria-checked', 'aria-pressed', 'aria-disabled'] });
})();

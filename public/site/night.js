/* Play Genuine in the dark mode of Samsung Internet.

   That browser recolours every page when the phone is in dark mode, also a page that is dark already, and there is
   no way for a page to refuse. What it does, measured on a real phone:
     backgrounds and gradients   become almost black, whatever colour they were
     buttons                     become dark grey
     borders, outlines, shadows  white becomes dark grey
     text                        very light text stays, but in a link it turns grey; everything else is turned around, so black becomes white
     drawings and icons (svg)    all colours move to the middle, so black and white both become grey, also when you put them on a canvas
     canvas                      left alone
     small pictures that repeat as a background: about half as bright, but the colour stays right
     filters                     are skipped, so turning a colour around does not work

   So this file hands the colours over in a form that survives. It only runs in Samsung Internet, and it can't see
   whether dark mode is on: the page has to look the same with and without it. It goes through the styles once:
     a background                also comes as a small picture of the same colour
     everything light            is drawn on a canvas on top of itself, with its words, so it stays light and you can read it
     words in a link             are drawn again in their own colour
     light grey text             gets just light enough to be left alone
     pixel drawings, icons       are drawn on a canvas, and so are the skull in the bar, the page's background and the chess and checkers boards
   Pages need nothing for this but the script itself, at the end of <head>, after the styles. */
(() => {
  const UA = navigator.userAgent;
  if (!/SamsungBrowser/.test(UA) || +(UA.match(/Chrome\/(\d+)/) || [])[1] < 111) return;
  const root = document.documentElement;
  root.classList.add('sam');

  const LOGO = 'img[src$="/skull.svg"]';
  const DRAWN = 'svg[shape-rendering],svg[data-canvas]';   // drawings that go on a canvas once; icons in the colour of the text: see icons()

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
  const maybeLight = v => { const x = span(v); return /color-mix/.test(v) || !!x && x.hi >= .5 && ![...v.matchAll(TOKEN)].some(m => RAW[m[1]]) || [...v.matchAll(TOKEN)].some(m => mixed.has(m[1])); };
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
    set('--skin', one ? bg : 'none', 'background');                          // for faces() below, which draws the light ones
    if (/url\(|text/.test(bg) || /text/.test(get('background-clip') + get('-webkit-background-clip'))) return true;
    if (one && x && !(x.clear && read(bg) && lum(read(bg)) < .25)) {         // a dark veil comes through well enough by itself
      set('background-image', picture(bg), 'background'); if (x.clear) set('background-color', 'transparent', 'background');
    }
    return true;
  }

  /* ---------- all the styles of the page ---------- */
  const light = new Set(['[style*="--skin"]']);     // everything that is light, or can be when you point at it
  const STATE = '(?:hover|active|focus-visible|focus-within|focus|disabled|enabled|checked)', STATES = new RegExp(`:not\\(:${STATE}\\)|:${STATE}(?![\\w-])`, 'g');
  function always(list) {
    let deep = 0, one = ''; const all = [];
    for (const x of list + ',') { if (x === ',' && !deep) { all.push(one.trim()); one = ''; continue; } deep += x === '(' ? 1 : x === ')' ? -1 : 0; one += x; }
    for (const x of all) {
      const base = x.replace(/::before$/, ''); if (/::/.test(base)) continue; const q = base.replace(STATES, '').replace(/([\s>+~]|^)$/, '$1*');
      for (const one of [q, q.replace(/:(?:not|is|where|has)\(\s*\)/g, ''), base]) try { document.createDocumentFragment().querySelector(one); light.add(one); break; } catch {}
    }
  }
  const walk = (list, f) => { for (const r of list) { if (r.style && r.selectorText) f(r); if (r.cssRules && !r.selectorText && !/^@(-webkit-)?keyframes/.test(r.cssText.slice(0, 20))) walk(r.cssRules, f); } };
  const sheets = [...document.styleSheets].map(s => { try { return s.cssRules; } catch { return []; } });
  for (const s of sheets) walk(s, r => { for (const n of r.style) if (n.startsWith('--')) note(n, r.style.getPropertyValue(n)); });
  // mixed colours are only known on the page itself: the browser works them out for every element that has its own background colour
  for (const [n, v] of values) if ([...v].some(x => /^color-mix/.test(x))) { mixed.add(n); known.set(n, { lo: 0, hi: 0 }); try { CSS.registerProperty({ name: n, syntax: '<color>', inherits: true, initialValue: 'transparent' }); } catch {} }
  const mixes = el => { const s = getComputedStyle(el); for (const n of mixed) { const c = read(s.getPropertyValue(n)); if (c) el.style.setProperty(n + '-t', tile(c)); } };
  for (const s of sheets) walk(s, r => {
    const st = r.style, get = p => st.getPropertyValue(p), set = (p, v, like) => st.setProperty(p, v, like ? st.getPropertyPriority(like) || st.getPropertyPriority(like + '-color') : '');
    const c = get('color'), x = c && span(c);
    variables(get, [...st], set); const bg = (get('background') || get('background-color')).trim(); if (bg && maybeLight(bg)) always(r.selectorText);
    box(get, set); const y = bg && span(bg); if (!(y && y.lo >= .5) && x && read(c)) { const l = lift(read(c), .7); if (lum(l) > lum(read(c)) + .001) set('color', css(l), 'color'); }
  });
  try { CSS.registerProperty({ name: '--skin', syntax: '*', inherits: false }); } catch {}
  const own = document.createElement('style');
  own.textContent = `
    .sam .skin-at{position:relative}.sam .skinned{isolation:isolate}.sam .skinned>.skin{position:absolute;left:0;top:0;width:100%;height:100%;max-width:none;margin:0;z-index:1;border-radius:inherit;pointer-events:none;image-rendering:auto}.sam .skin-up{z-index:2}
    .sam .skin-words{-webkit-text-fill-color:transparent}.sam .skin-own:not(.skin-words){-webkit-text-fill-color:currentcolor}
    .sam svg.inked>:not(foreignObject){visibility:hidden}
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
  const SHAPES = { circle: e => { const p = new Path2D(); p.arc(num(e, 'cx'), num(e, 'cy'), num(e, 'r'), 0, 7); return p; }, line: e => { const p = new Path2D(); p.moveTo(num(e, 'x1'), num(e, 'y1')); p.lineTo(num(e, 'x2'), num(e, 'y2')); return p; }, path: e => new Path2D(e.getAttribute('d')), rect: e => { const p = new Path2D(); p.roundRect(num(e, 'x'), num(e, 'y'), num(e, 'width'), num(e, 'height'), num(e, 'rx')); return p; } };
  function drawing(svg, tint) {                     // tint: an icon in the colour of the text, that can change
    const vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    if (vb.length !== 4 || !svg.isConnected) return; const old = svg.querySelector('foreignObject'); if (old && !tint) return; old?.remove();
    const all = [...svg.querySelectorAll('*')]; if (!all.length || all.some(e => !SHAPES[e.tagName] && e.tagName !== 'g' && e.tagName !== 'text')) return;
    const [x, y, w, h] = vb, k = Math.max(1, Math.min(8, Math.ceil((svg.clientWidth || +svg.getAttribute('width') || w) * devicePixelRatio / w)));
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = Math.round(w * k); c.height = Math.round(h * k); g.scale(k, k); g.translate(-x, -y);
    const paint = (e, alpha) => {
      const s = getComputedStyle(e); alpha *= +s.opacity; g.save();
      const t = e.transform.baseVal.consolidate(); if (t) { const m = t.matrix; g.transform(m.a, m.b, m.c, m.d, m.e, m.f); }
      if (e.tagName === 'g') for (const n of e.children) paint(n, alpha);
      else { const paper = SHAPES[e.tagName]?.(e); if (s.fill !== 'none') { g.globalAlpha = alpha * +s.fillOpacity; g.fillStyle = tint ? tint(s.fill) : s.fill;
        if (e.tagName === 'text') { g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; g.textAlign = { middle: 'center', end: 'right' }[s.textAnchor] || 'left'; g.fillText(e.textContent, num(e, 'x'), num(e, 'y')); }
        else g.fill(paper, s.fillRule); }
        if (paper && s.stroke !== 'none') { g.globalAlpha = alpha * +s.strokeOpacity; g.strokeStyle = tint ? tint(s.stroke) : s.stroke; g.lineWidth = parseFloat(s.strokeWidth); g.lineCap = s.strokeLinecap; g.lineJoin = s.strokeLinejoin; g.stroke(paper); }
      }
      g.restore();
    };
    for (const e of svg.children) paint(e, 1);
    const f = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    for (const [n, v] of Object.entries({ x, y, width: w, height: h })) f.setAttribute(n, v);
    c.style.cssText = 'display:block;position:static;width:100%;height:100%;image-rendering:pixelated'; f.append(c); if (tint) { svg.append(f); svg.classList.add('inked'); } else svg.replaceChildren(f);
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

  /* ---------- letters ----------
     Dark letters are turned light, also when what is behind them stays white (seen on a real phone, 28 December 2026:
     prices in a white box you couldn't read). A canvas is left alone. So everything light gets a canvas on top, with the
     same colour, the same shadow and the same words; pictures and icons in it are lifted over that canvas.
     Words in a link come out grey, so those are written again too, on a canvas you can see through.
     What was there stays underneath, for whoever clicks it, selects it or has it read out. */
  const PICTURE = /^(img|svg|canvas|gu-face|input|textarea|select|video|iframe)$/i;
  const shadows = v => v === 'none' ? [] : v.split(/,(?![^()]*\))/).map(x => ({ c: read(x.match(/(?:rgba?|color)\([^)]*\)/)[0]), n: x.replace(/(?:rgba?|color)\([^)]*\)/, '').match(/-?[\d.]+(?=px)/g).map(Number), inside: /inset/.test(x) }));
  const px = v => parseFloat(v) || 0;
  const coat = s => { const v = s.getPropertyValue('--skin').trim(), c = v && v !== 'none' && read(v); return c || (v === 'none' ? null : read(s.backgroundColor)); };
  const over = (c, u) => !u || c[3] === 1 ? c : [0, 1, 2].map(i => c[i] * c[3] + u[i] * (1 - c[3])).concat(1);
  // the browser may hand us its own version of the colour of the words: too close to what is behind them, then it is the other way around
  const fit = (c, under) => under && Math.abs(lum(c) - lum(under)) < .42 ? flip(c) : c;
  const drawn = new WeakMap();                      // what is on each canvas, so nothing is drawn twice
  const put = (el, name) => { if (!el.classList.contains(name)) el.classList.add(name); };
  const under = s => s.textDecorationLine.includes('underline') ? { by: px(s.textUnderlineOffset), w: px(s.textDecorationThickness) || Math.max(1, Math.round(px(s.fontSize) / 14)), c: read(s.textDecorationColor) } : null;

  // the light colour of an element: its own, or that of a plate behind it (::before)
  const lightOf = (el, s) => {
    const ok = c => c && c[3] === 1 && lum(c) >= .5, c = coat(s); if (ok(c)) return [c, s];
    const b = getComputedStyle(el, '::before'); if (b.position !== 'absolute' || b.content === 'none' || px(b.left) || px(b.top) || Math.abs(px(b.width) - el.clientWidth) > 1 || Math.abs(px(b.height) - el.clientHeight) > 1) return [null, s];
    const d = coat(b); return ok(d) ? [d, b] : [null, s];
  };
  // how far the line under the letters is below the top of their box: measured on the page, because the canvas rounds it differently
  const rises = new Map();
  function rise(f, g) {
    const key = `${f.fontStyle} ${f.fontWeight} ${f.fontSize} ${f.fontFamily}`; if (rises.has(key)) return rises.get(key);
    const box = document.createElement('span'), foot = document.createElement('span'), r = document.createRange(); box.className = 'skin'; box.setAttribute('aria-hidden', 'true');
    box.style.cssText = 'all:initial;position:fixed;left:0;top:0;visibility:hidden;white-space:nowrap;line-height:normal'; box.style.font = key; box.style.lineHeight = 'normal'; foot.style.cssText = 'display:inline-block;width:0;height:0'; box.append('x', foot);
    document.body.append(box); r.selectNodeContents(box.firstChild); const up = foot.getBoundingClientRect().bottom - r.getBoundingClientRect().top; box.remove();
    const v = up > 0 ? up : g.measureText('x').fontBoundingBoxAscent; if (document.fonts.status === 'loaded') rises.set(key, v); return v;
  }
  function face(el, s, bg, plate = s) {             // bg: the colour of a light area; null: only the words
    const box = el.getBoundingClientRect(), k = devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
    const scale = box.width / el.offsetWidth || 1, bl = px(s.borderLeftWidth), bt = px(s.borderTopWidth), r = document.createRange();
    // as many pixels as the element really covers on the screen, so nothing gets stretched and the letters stay sharp
    const flat = Math.abs(scale - 1) < .01, x0 = box.left + bl, y0 = box.top + bt, x1 = box.right - px(s.borderRightWidth), y1 = box.bottom - px(s.borderBottomWidth), bars = el.offsetWidth - bl - px(s.borderRightWidth) - W > 1 || el.offsetHeight - bt - px(s.borderBottomWidth) - H > 1;
    const sharp = flat && !bars, w = sharp ? Math.round(x1 * k) - Math.round(x0 * k) : Math.round(W * k), h = sharp ? Math.round(y1 * k) - Math.round(y0 * k) : Math.round(H * k), dx = sharp ? x0 - Math.round(x0 * k) / k : 0; if (!w || !h) return;
    const at = b => [(b.left - box.left) / scale - bl, (b.top - box.top) / scale - bt, b.width / scale, b.height / scale];
    const marks = [], up = [];
    (function go(e, f, back, alpha, line) {
      line = under(f) || line;
      for (const n of e.childNodes) {
        if (n.nodeType === 3) { if (n.data.trim() && f.visibility !== 'hidden') { r.selectNodeContents(n); const b = [...r.getClientRects()].filter(x => x.width); if (b.length) marks.push({ n, f, back, alpha, line, b: b.map(at), clip: f.overflowX !== 'visible' && e !== el ? at(e.getBoundingClientRect()) : null }); } continue; }
        if (n.nodeType !== 1 || n.classList.contains('skin')) continue;
        const g = getComputedStyle(n); if (g.display === 'none') continue;
        if (!bg) { if (/^inline$|^contents$/.test(g.display)) go(n, g, back, alpha * g.opacity, line); else put(n, 'skin-own'); continue; }
        if (PICTURE.test(n.tagName) || /gradient|url\((?!"data:image\/png)/.test(g.backgroundImage)) { up.push([n, g.position === 'static']); continue; }
        const c = coat(g), own = c && c[3] ? over(c, back) : back;
        if (own !== back || ['Top', 'Right', 'Bottom', 'Left'].some(x => px(g[`border${x}Width`]))) marks.push({ e: n, f: g, c, alpha: alpha * g.opacity, b: [at(n.getBoundingClientRect())] });
        go(n, g, own, alpha * g.opacity, line);
      }
    })(el, s, bg, 1, null);
    for (const [n, still] of up) { put(n, 'skin-up'); if (still) put(n, 'skin-at'); }
    const sum = [w, h, k, bg, plate.boxShadow, plate.clipPath, s.color, document.fonts.status, ...marks.map(m => [m.n?.data, m.f.color, m.f.font, m.f.boxShadow, m.c, m.alpha, m.b.flat().map(v => Math.round(v * 4)), !!m.line])].join('|');
    let c = el.querySelector(':scope>canvas.skin'); if (c && drawn.get(c) === sum) return;
    if (!c) { c = document.createElement('canvas'); c.className = 'skin'; c.setAttribute('aria-hidden', 'true'); el.append(c); }
    put(el, 'skinned'); if (bg) el.classList.remove('skin-words'); else put(el, 'skin-words'); if (s.position === 'static') put(el, 'skin-at'); drawn.set(c, sum);
    c.width = w; c.height = h; const g = c.getContext('2d'); g.scale(k, k);
    const inner = (list, x0, y0, w, h) => { for (const { c: colour, n: [x, y, , spread = 0], inside } of shadows(list).reverse()) {
      if (!inside || !colour) continue; const p = new Path2D(); p.rect(x0, y0, w, h); p.rect(x0 + spread + x, y0 + spread + y, Math.max(0, w - 2 * spread), Math.max(0, h - 2 * spread)); g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip(); g.fillStyle = css(colour); g.fill(p, 'evenodd'); g.restore();
    } };
    if (bg) { g.fillStyle = css(bg); g.fillRect(0, 0, w / k, h / k); } inner(plate.boxShadow, 0, 0, w / k, h / k); g.translate(dx, 0); c.style.clipPath = plate === s || plate.clipPath === 'none' ? '' : plate.clipPath;
    for (const m of marks) {
      g.globalAlpha = m.alpha; const f = m.f;
      if (m.e) {
        const [x, y, w, h] = m.b[0]; if (m.c && m.c[3]) { g.fillStyle = css(m.c); g.beginPath(); g.roundRect(x, y, w, h, Math.min(px(f.borderTopLeftRadius), w / 2, h / 2)); g.fill(); } inner(f.boxShadow, x, y, w, h);
        for (const [side, q] of [['Top', [x, y, w, 0]], ['Bottom', [x, y + h, w, 0]], ['Left', [x, y, 0, h]], ['Right', [x + w, y, 0, h]]]) { const t = px(f[`border${side}Width`]), l = read(f[`border${side}Color`]); if (!t || !l) continue; g.fillStyle = css(l); g.fillRect(q[0] - (side === 'Right' ? t : 0), q[1] - (side === 'Bottom' ? t : 0), q[2] || t, q[3] || t); }
        continue;
      }
      const colour = read(f.color); if (!colour) continue; const ink = css(fit(colour, m.back)), t = m.n, lines = [];
      g.font = `${f.fontStyle} ${f.fontWeight} ${f.fontSize} ${f.fontFamily}`; g.letterSpacing = f.letterSpacing === 'normal' ? '0px' : f.letterSpacing; g.fillStyle = ink;
      const down = rise(f, g);
      for (let i = 0; i < t.length; i++) { r.setStart(t, i); r.setEnd(t, i + 1); const b = r.getClientRects()[0]; if (!b || !b.width) continue; const l = lines[lines.length - 1]; if (l && Math.abs(l.top - b.top) < 3) { l.text += t.data[i]; l.right = b.right; } else lines.push({ top: b.top, left: b.left, right: b.right, text: t.data[i] }); }
      g.save(); if (m.clip) { g.beginPath(); g.rect(...m.clip); g.clip(); }
      for (const l of lines) {
        const x = (l.left - box.left) / scale - bl, y = (l.top - box.top) / scale - bt + down; let words = l.text.replace(/\s/g, ' '); if (f.textTransform === 'uppercase') words = words.toUpperCase();
        if (m.clip && f.textOverflow === 'ellipsis' && x + g.measureText(words).width > m.clip[0] + m.clip[2] + 1) { while (words && x + g.measureText(words + '…').width > m.clip[0] + m.clip[2]) words = words.slice(0, -1); words += '…'; }
        const base = f.letterSpacing === 'normal' ? 0 : px(f.letterSpacing), wide = (l.right - l.left) / scale; g.letterSpacing = `${base}px`; const off = wide - g.measureText(words).width;
        if (words.length === l.text.length && Math.abs(off) < wide * .1) g.letterSpacing = `${base + off / words.length}px`;   // the canvas makes some letters a little narrower
        g.fillText(words, x, Math.round(y * k) / k); if (m.line) g.fillRect(x, Math.round(y) + Math.ceil(m.line.by || 2), wide, m.line.w);
      }
      g.restore();
    }
    g.globalAlpha = 1;
  }

  // icons in the colour of the text: white on dark came out grey, and dark on white disappeared
  const inked = new WeakMap();
  function icons() {
    for (const v of document.querySelectorAll('svg:not([shape-rendering],[data-canvas])')) {
      if (!v.clientWidth || v.querySelector('[id],use,defs,animate')) continue;
      const white = v.closest('.skinned'), all = [...v.querySelectorAll('*')].filter(e => !e.closest('foreignObject')), sum = [v.clientWidth, !!white, ...all.map(e => { const s = getComputedStyle(e); return s.fill + s.stroke + s.opacity; })].join('|');
      if (inked.get(v) === sum) continue; inked.set(v, sum);
      const back = white && coat(getComputedStyle(white)); drawing(v, c => { const x = read(c); return x ? css(fit(x, back && lum(back) >= .5 ? back : null)) : c; });
    }
  }
  /* The skull in the bar. A drawing (svg) that you put on a canvas is grey before it gets there, so its pixels are written
     down here: # is the outline, o is white, * is an eye. Did skull.svg change? Then change this too. */
  const SKULL = '..##########.. .##oooooooo##. ##o#oooooooo## #o##ooooooooo# #o###oooooooo# #o###oooooooo# #o############ #o####*####*## #o##o####o##o# #o##oooo##ooo# #o####oo##oo## ##o###ooooo### .#o####oooo##. .#o##o#####o#. .##o##oooooo#. ..##ooooooo##. ...#########..'.split(' ');
  function logo(img) {
    if (img.dataset.drawn) return; img.dataset.drawn = 1;
    const c = document.createElement('canvas'), g = c.getContext('2d'), k = 16; c.className = 'drawn'; c.setAttribute('aria-hidden', 'true'); c.width = 14 * k; c.height = 17 * k;
    SKULL.forEach((row, y) => [...row].forEach((p, x) => { const colour = { '#': '#191917', o: '#ffffff', '*': '#ff5277' }[p]; if (colour) { g.fillStyle = colour; g.fillRect(x * k, y * k, k, k); } }));
    img.after(c); img.style.display = 'none';
  }

  const clear = el => { el.classList.remove('skinned', 'skin-at', 'skin-words'); el.querySelector(':scope>canvas.skin')?.remove(); for (const n of el.querySelectorAll('.skin-up,.skin-own')) n.classList.remove('skin-up', 'skin-own', ...(n.classList.contains('skinned') ? [] : ['skin-at'])); };
  const LIGHT = [...light].join() || 'no-one';
  function faces() {
    asked = 0; if (!document.body) return; const now = new Set();
    const paint = (el, s, bg, plate) => { now.add(el); face(el, s, bg, plate); };
    for (const el of document.querySelectorAll(LIGHT)) {
      if (PICTURE.test(el.tagName) || el === document.body || el === root || (el.parentElement?.closest('.skinned') && now.has(el.parentElement.closest('.skinned')))) continue;
      const s = getComputedStyle(el), [bg, plate] = lightOf(el, s); if (bg) paint(el, s, bg, plate);
    }
    for (const a of document.querySelectorAll('a')) {
      if (now.has(a.closest('.skinned')) || !a.offsetWidth) continue;
      const words = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
      for (let t; (t = words.nextNode());) {
        if (!t.data.trim()) continue; let e = t.parentElement, s = getComputedStyle(e); while (e !== a && /^(inline|contents)$/.test(s.display)) { e = e.parentElement; s = getComputedStyle(e); }
        if (now.has(e) || s.display === 'inline' || now.has(e.closest('.skinned'))) continue;
        if (s.position === 'static' && (['::before', '::after'].some(p => getComputedStyle(e, p).position === 'absolute') || [...e.querySelectorAll('*')].some(x => x.className !== 'skin' && getComputedStyle(x).position === 'absolute'))) continue;   // those hang on something further up
        paint(e, s, null);
      }
    }
    for (const el of document.querySelectorAll('.skinned')) if (!now.has(el)) clear(el);
    icons();
  }
  let asked = 0; const ask = () => { asked ||= requestAnimationFrame(faces); };
  // a clock writes its new time over the canvas too: draw that one again at once, or it blinks
  const again = el => { if (!el.isConnected) return; const s = getComputedStyle(el); face(el, s, ...lightOf(el, s)); };
  for (const n of ['pointerover', 'pointerout', 'pointerdown', 'pointerup', 'focusin', 'focusout', 'resize', 'load', 'transitionend', 'toggle']) addEventListener(n, ask, true);
  document.fonts.addEventListener('loadingdone', () => { rises.clear(); ask(); });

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
    for (const e of [el, ...el.querySelectorAll(`[style],[data-ground],${DRAWN},${LOGO}`)]) {
      if (mixed.size && (e.dataset.ground || e === document.body)) mixes(e);
      if (e.hasAttribute('style') && !(e instanceof SVGElement)) inline(e);
      if (e.matches(DRAWN)) drawing(e);
      if (e.matches(LOGO)) logo(e);
    }
  };
  new MutationObserver(list => {
    for (const m of list) {
      if (m.target.className === 'skin') continue;
      if (m.type === 'attributes') { if (m.target === document.body || m.target === root) floor(); if (m.attributeName === 'data-ground' && mixed.size) mixes(m.target); if (m.attributeName === 'style' && m.target.hasAttribute('style') && !(m.target instanceof SVGElement)) inline(m.target); continue; }
      if (m.type === 'characterData') continue;
      m.addedNodes.forEach(fresh);
      if (m.target.classList?.contains('board') && !m.target.querySelector(':scope>canvas')) board(m.target);
    }
    if (document.body && !ground.isConnected) floor();
    for (const el of new Set(list.filter(m => [...m.removedNodes].some(n => n.className === 'skin') && m.target.classList.contains('skinned')).map(m => m.target))) if (!el.querySelector(':scope>canvas.skin')) again(el);
    if (list.some(m => m.type !== 'childList' && m.target.className !== 'skin' || m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].some(n => n.className !== 'skin' && n.nodeName !== 'foreignObject'))) ask();
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'data-ground', 'class', 'hidden', 'disabled', 'aria-selected', 'aria-checked', 'aria-pressed', 'aria-disabled', 'aria-current', 'open'] });
})();

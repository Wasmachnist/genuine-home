/* Play Genuine: draws the Undead. Three elements that every page can use:
     <gu-face host="chess">          one portrait on its own background; add "asleep" to close the eyes
     <gu-scene host="chess">         a portrait that fills a whole area, with its background running on to the sides
     <gu-crowd>                      everybody else, wide awake; now and then one of them blinks
   Who the hosts are is set in undead.js. */
(() => {
  const U = window.UNDEAD, HERE = document.currentScript.src;
  const INK = [25, 25, 23], CALM = matchMedia('(prefers-reduced-motion:reduce)');
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const RINGS = Object.fromEntries(Object.entries(U.grounds).map(([k, v]) => [k, v.map(rgb)]));
  const EYES = [[11, 12], [16, 12]];

  let sheet = null;
  const loaded = new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      sheet = g.getImageData(0, 0, c.width, c.height); ok();
    };
    img.onerror = no; img.crossOrigin = 'anonymous'; img.src = new URL('undead.png', HERE).href;
  });
  loaded.catch(() => {});

  // the rings of a background; d counts pixels inwards from the edge of the picture, below 0 is outside it
  function ring(name, d) {
    const r = RINGS[name];
    if (d < 0) { const k = Math.max(.5, 1 + d * .034); return r[0].map(v => v * k); }
    const i = Math.min(r.length - 1, Math.floor(d)), j = Math.min(r.length - 1, i + 1), f = Math.min(1, d - i);
    return r[i].map((v, k) => v + (r[j][k] - v) * f);
  }
  const depth = (x, y) => 12 - 12 * Math.cbrt(Math.abs(x / 12) ** 3 + Math.abs(y / 12) ** 3);

  // put portrait number n into an image, with its top left corner at ox, oy
  function stamp(out, w, h, n, ox, oy, eyes, awake, shade = 1) {
    const sx = (n % U.cols) * 24, sy = Math.floor(n / U.cols) * 24, s = sheet.data;
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const X = ox + x, Y = oy + y; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const i = ((sy + y) * sheet.width + sx + x) * 4, a = s[i + 3] / 255; if (!a) continue;
      const o = (Y * w + X) * 4, shut = eyes && !awake && EYES.some(e => e[0] === x && e[1] === y);
      for (let k = 0; k < 3; k++) { const v = (shut ? INK[k] : s[i + k]) * shade; out[o + k] = out[o + k] * (1 - a) + v * a; }
      out[o + 3] = Math.max(out[o + 3], s[i + 3]);
    }
  }
  function fill(out, w, h, name, ox, oy) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = ring(name, depth(x - ox - 11.5, y - oy - 11.5)), o = (y * w + x) * 4;
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
    }
  }

  class Face extends HTMLElement {
    static observedAttributes = ['host', 'asleep'];
    connectedCallback() { if (!this.c) { this.c = document.createElement('canvas'); this.c.width = this.c.height = 24; this.append(this.c); this.setAttribute('aria-hidden', 'true'); } loaded.then(() => this.draw(), () => {}); }
    attributeChangedCallback() { if (this.c && sheet) this.draw(); }
    draw() {
      const h = U.hosts[this.getAttribute('host')]; if (!h) return;
      this.dataset.ground = h.ground;
      const g = this.c.getContext('2d'), im = g.createImageData(24, 24);
      fill(im.data, 24, 24, h.ground, 0, 0); stamp(im.data, 24, 24, h.at, 0, 0, h.eyes, !this.hasAttribute('asleep')); g.putImageData(im, 0, 0);
    }
  }

  /* CSS decides where the portrait stands: --rows = how many pixels fit in the height, --at = its middle, from 0 to 1.
     ground="ocean" gives it another background than the host's own */
  class Scene extends HTMLElement {
    static observedAttributes = ['host', 'ground'];
    connectedCallback() {
      if (!this.c) { this.c = document.createElement('canvas'); this.append(this.c); this.setAttribute('aria-hidden', 'true'); this.awake = false; }
      this.ro = new ResizeObserver(() => this.fit()); loaded.then(() => { this.ro.observe(this); this.blink(); }, () => {});
    }
    disconnectedCallback() { this.ro.disconnect(); clearTimeout(this.t); cancelAnimationFrame(this.f); }
    attributeChangedCallback(_, was, is) { if (this.w && was !== is) this.change(); }
    get host() { const h = U.hosts[this.getAttribute('host')], ground = this.getAttribute('ground'); return ground ? { ...h, ground } : h; }
    fit() {
      const css = getComputedStyle(this), W = this.clientWidth, H = this.clientHeight; if (!W || !H) return;
      const cell = Math.max(2, Math.ceil(H / (parseFloat(css.getPropertyValue('--rows')) || 25)));
      this.h = Math.ceil(H / cell); this.w = Math.ceil(W / cell);
      this.ox = Math.round((parseFloat(css.getPropertyValue('--at')) || .5) * W / cell - 12);
      this.oy = this.h - 24;
      Object.assign(this.c, { width: this.w, height: this.h });
      this.c.style.width = this.w * cell + 'px'; this.c.style.height = this.h * cell + 'px';
      cancelAnimationFrame(this.f); this.awake = true; this.old = this.frame(true); this.put(this.old);
    }
    frame(awake) {
      const d = new Uint8ClampedArray(this.w * this.h * 4), h = this.host;
      fill(d, this.w, this.h, h.ground, this.ox, this.oy); stamp(d, this.w, this.h, h.at, this.ox, this.oy, h.eyes, awake); return d;
    }
    put(d) { this.c.getContext('2d').putImageData(new ImageData(d, this.w, this.h), 0, 0); }
    // the new one comes in pixel by pixel from the middle of the face, and then opens its eyes
    change() {
      cancelAnimationFrame(this.f); clearTimeout(this.t);
      const from = this.old, to = this.frame(false), lit = this.frame(true), { w, h } = this;
      this.old = lit;
      if (CALM.matches) { this.put(lit); return; }
      const when = new Float32Array(w * h), cx = this.ox + 13, cy = this.oy + 12, far = Math.max(cx, w - cx, 1);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) when[y * w + x] = Math.hypot(x - cx, (y - cy) * 1.2) / far * .62 + Math.random() * .38;
      const mix = new Uint8ClampedArray(from), start = performance.now(), LONG = 460;
      const step = now => {
        const p = (now - start) / LONG;
        for (let i = 0; i < when.length; i++) if (when[i] <= p) { const o = i * 4; mix[o] = to[o]; mix[o + 1] = to[o + 1]; mix[o + 2] = to[o + 2]; mix[o + 3] = 255; }
        this.put(mix);
        if (p < 1) this.f = requestAnimationFrame(step);
        else { this.put(to); this.t = setTimeout(() => { this.put(lit); this.blink(); }, 190); }
      };
      this.f = requestAnimationFrame(step);
    }
    blink() {
      clearTimeout(this.t); if (CALM.matches) return;
      this.t = setTimeout(() => { if (document.hidden || !this.w) return this.blink(); this.put(this.frame(false)); this.t = setTimeout(() => { this.put(this.old); this.blink(); }, 130); }, 2600 + Math.random() * 4200);
    }
  }

  class Crowd extends HTMLElement {
    connectedCallback() {
      if (this.c) return;
      this.c = document.createElement('canvas'); this.append(this.c);
      this.who = [...U.crowd].sort(() => Math.random() - .5); this.shut = new Set();
      loaded.then(() => {
        this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(this);
        this.addEventListener('pointermove', e => this.meet(e)); this.addEventListener('pointerdown', e => this.meet(e));
        if (!CALM.matches) setInterval(() => { if (document.hidden || !this.spots) return; this.blink(this.spots[Math.floor(Math.random() * this.spots.length)]); }, 700);
      }, () => {});
    }
    fit() {
      const W = this.clientWidth, H = this.clientHeight, cell = Math.max(2, Math.round(H / 40)); if (!W || !H) return;    // not on the screen right now
      this.cell = cell; this.w = Math.ceil(W / cell); this.h = Math.ceil(H / cell);
      Object.assign(this.c, { width: this.w, height: this.h }); this.c.style.width = this.w * cell + 'px'; this.c.style.height = this.h * cell + 'px';
      const row = (y, shift, shade, from) => { const l = []; for (let x = shift; x < this.w + 4; x += 17) l.push({ x, y, shade, u: this.who[(from + l.length) % this.who.length] }); return l; };
      const back = row(this.h - 38, -12, .6, 0), front = row(this.h - 24, -4, 1, back.length);
      this.spots = [...back, ...front]; this.draw();
    }
    draw() {
      const g = this.c.getContext('2d'), im = g.createImageData(this.w, this.h);
      for (const s of this.spots) stamp(im.data, this.w, this.h, s.u[0], s.x, s.y, s.u[2], !this.shut.has(s.u[1]), s.shade);
      g.putImageData(im, 0, 0);
    }
    blink(s) {
      const id = s.u[1]; if (this.shut.has(id)) return;
      this.shut.add(id); this.draw(); setTimeout(() => { this.shut.delete(id); this.draw(); }, 140);
    }
    // point at one and it blinks back; the page hears its number
    meet(e) {
      const r = this.getBoundingClientRect(), x = (e.clientX - r.left) / this.cell, y = (e.clientY - r.top) / this.cell;
      const s = [...this.spots].reverse().find(s => x > s.x + 5 && x < s.x + 20 && y > s.y + 3); if (!s) return;
      if (this.last === s) return; this.last = s; if (!CALM.matches) this.blink(s); this.dispatchEvent(new CustomEvent('meet', { detail: s.u[1] }));
    }
  }

  customElements.define('gu-face', Face); customElements.define('gu-scene', Scene); customElements.define('gu-crowd', Crowd);
})();

/* Play Genuine: who you are, at the end of the bar on top of every page.
   <gu-me></gu-me>          asks /api/me by itself
   <gu-me by-page></gu-me>  waits until the page says who it is: document.querySelector('gu-me').user = { username, avatar, isGuest } or null
   <gu-me src="/auth/me" signin="/#sign-in"></gu-me>  for the raffle, which has its own accounts
   What stands inside the element (an Admin button) moves into the menu. How it looks is in genuine.css, at .me
   A page that has to save something first sets  me.leaving = async () => {}  : false stops the sign out. */
{
  const here = (end = location.hash) => (location.pathname === '/login' ? '/rise-and-bid' : location.pathname) + location.search + end;
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
  const link = (text, href, cls) => { const a = el('a', cls, text); a.href = href; return a; };

  class Me extends HTMLElement {
    #user; #done; #extra = [];
    ready = new Promise(ok => { this.#done = ok; });
    back = () => here();               // where you come back to after signing in
    leaving = async () => true;
    connectedCallback() {
      if (this.set) return; this.set = true; this.classList.add('me'); this.#extra = [...this.children]; this.hold();
      addEventListener('click', e => { if (!this.contains(e.target)) this.shut(); });
      this.addEventListener('keydown', e => { if (e.key === 'Escape' && this.box?.open) { this.shut(); this.box.firstChild.focus(); } });
      if (!this.hasAttribute('by-page')) fetch(this.getAttribute('src') || '/api/me').then(r => r.ok ? r.json() : null).then(u => { this.user = u && u.username ? u : null; }).catch(() => { this.#done(null); });
    }
    // the page's own buttons stay in the document, also while we wait
    hold() { this.replaceChildren(el('div', 'me-more', ...this.#extra)); this.firstChild.hidden = true; }
    shut() { if (this.box) this.box.open = false; }
    get user() { return this.#user; }
    set user(u) {
      this.#user = u; this.#done(u); this.box = null;
      const enter = this.getAttribute('signin');
      if (!u) {
        const a = link('Sign in', enter || '/auth/discord', 'me-in'); this.hold(); this.append(a);
        if (!enter) a.addEventListener('click', () => { a.href = '/auth/discord?returnTo=' + encodeURIComponent(this.back()); });
        return;
      }
      const letter = () => el('i', '', ([...String(u.username)][0] || '?').toUpperCase()), face = u.avatar ? el('img') : letter();
      if (u.avatar) { face.src = /^https?:/.test(u.avatar) ? u.avatar : `https://cdn.discordapp.com/avatars/${u.id || u.userId}/${u.avatar}.png?size=64`; face.alt = ''; face.onerror = () => face.replaceWith(letter()); }
      const out = link('Sign out', '/auth/logout'), menu = el('div', '', el('p', '', u.isGuest ? 'Playing as a guest: ' : 'Signed in as ', el('b', '', u.username)));
      if (u.isGuest) { const a = link('Sign in with Discord', '/auth/discord'); a.addEventListener('click', () => { a.href = '/auth/discord?returnTo=' + encodeURIComponent(this.back()); }); menu.append(a); }
      menu.append(...this.#extra, out);
      out.addEventListener('click', async e => {
        e.preventDefault(); if (out.busy) return; out.busy = true;
        if (await this.leaving() !== false) location.href = '/auth/logout?returnTo=' + encodeURIComponent(here('')); out.busy = false;
      });
      const name = el('span', '', u.username), sum = el('summary', '', face, name); sum.setAttribute('aria-label', 'Your account: ' + u.username);
      this.box = el('details', '', sum, menu); this.replaceChildren(this.box);
    }
  }
  customElements.define('gu-me', Me);

  // the big button brings you back to where you were as well, also when a friend invited you to a table
  addEventListener('click', e => { const a = e.target.closest?.('a.discord-btn[href^="/auth/discord"]:not([data-own])'); if (a) a.href = '/auth/discord?returnTo=' + encodeURIComponent(here()); }, true);
}

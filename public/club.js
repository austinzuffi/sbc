// Shared by the backstage pages (the door, the folio, the dispatch desk): asking the Worker,
// and forms that say what went wrong. Loaded before each page's own script.
window.club = (function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // GET, or POST when there's a body. Throws with the Worker's own words when it says no.
  async function api(path, body) {
    let res;
    try {
      res = await fetch('/api/' + path, body === undefined ? {} : {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
    } catch {
      // noReply: it may have arrived all the same
      throw Object.assign(new Error("Can't reach the club. Check your connection and try again."), { noReply: true });
    }
    const out = await res.json().catch(() => ({ error: 'Something went wrong. Try again in a minute.' }));
    if (out.devCode) console.log('[local test] code:', out.devCode);
    // passwordNeeded: it wants the current password, which the page may not have asked for
    if (!res.ok) throw Object.assign(new Error(out.error || 'Something went wrong.'), { passwordNeeded: !!out.passwordNeeded });
    return out;
  }

  // The form's own error line; no message clears it.
  function error(form, message) {
    const p = $('.error', form);
    p.textContent = message || '';
    p.hidden = !message;
  }

  // The form's main button waits while a request is out; what goes wrong is said in the form.
  async function busy(form, fn) {
    const button = $('button[type="submit"]', form);
    const label = button.textContent;
    button.disabled = true;
    button.textContent = '…';
    error(form, '');
    try { await fn(); } catch (e) { error(form, e.message); } finally {
      button.disabled = false;
      if (button.textContent === '…') button.textContent = label;
    }
  }

  // Runs fn when the form is sent.
  const onSend = (form, fn) => form.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(form, () => fn(new FormData(form)));
  });

  // The bot check (Cloudflare Turnstile): show(id) puts it in that element, token(id) takes its
  // answer. Answers are single-use: take one, then reset for the next try.
  const botCheck = (() => {
    const widgets = {};      // Turnstile widget ids by element id
    let loaded;
    const load = () => (loaded ||= new Promise((resolve) => {
      window.onTurnstileLoad = resolve;
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad';
      s.async = true;
      document.head.appendChild(s);
    }));
    return {
      async show(id, sitekey) {
        const el = $('#' + id);
        el.hidden = false;
        await load();
        if (widgets[id] === undefined) widgets[id] = window.turnstile.render(el, { sitekey, theme: 'dark' });
      },
      token(id) {
        const t = widgets[id] !== undefined ? window.turnstile.getResponse(widgets[id]) : '';
        if (!t) throw new Error('Wait for the bot check to finish, then try again.');
        window.turnstile.reset(widgets[id]);
        return t;
      },
    };
  })();

  const live = location.hostname.endsWith('softboys.club');
  return { $, $$, api, error, busy, onSend, live, botCheck, plural: (n, one, many) => `${n} ${n === 1 ? one : many}` };
})();

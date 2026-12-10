// The door: sign-up, login and texted codes against the Worker's /api/* (worker/index.js).
// Closed door (status.open false): the page stays as the HTML has it, nothing is sent.
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const SECTIONS = ['in', 'login', 'join', 'code', 'welcome', 'new-password'];

  let status = null;
  let pending = null;            // { kind: 'join' | 'login', id, phone, consent, username }
  const widgets = {};            // Turnstile widget ids by element id

  function show(...ids) {
    for (const s of SECTIONS) $('#' + s).hidden = !ids.includes(s);
    $('#member-closed').hidden = true;
  }

  function fill(name, value) {
    $$(`[data-${name}]`).forEach((el) => { el.textContent = value; });
  }

  function error(form, message) {
    const p = $('.error', form);
    p.textContent = message || '';
    p.hidden = !message;
  }

  async function api(path, body) {
    const res = await fetch('/api/' + path, body === undefined ? {} : {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const out = await res.json().catch(() => ({ error: 'Something went wrong. Try again in a minute.' }));
    if (out.devCode) console.log('[local test] code:', out.devCode);
    if (!res.ok) throw new Error(out.error || 'Something went wrong.');
    return out;
  }

  // Busy state on a form's main button while a request is out.
  async function busy(form, fn) {
    const button = $('button[type="submit"]', form);
    const label = button.textContent;
    button.disabled = true;
    button.textContent = '…';
    error(form, '');
    try { await fn(); } catch (e) { error(form, e.message); } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  // ---- Turnstile (the bot check) ----

  function loadTurnstile() {
    return new Promise((resolve) => {
      window.onTurnstileLoad = resolve;
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad';
      s.async = true;
      document.head.appendChild(s);
    });
  }

  function renderWidget(id) {
    const el = $('#' + id);
    el.hidden = false;
    if (widgets[id] === undefined) {
      widgets[id] = window.turnstile.render(el, { sitekey: status.turnstileSiteKey, theme: 'dark' });
    }
  }

  // Tokens are single-use: take it, then reset for the next try.
  function token(id) {
    const t = widgets[id] !== undefined ? window.turnstile.getResponse(widgets[id]) : '';
    if (!t) throw new Error('Wait for the bot check to finish, then try again.');
    window.turnstile.reset(widgets[id]);
    return t;
  }

  // ---- what to say about texts ----

  // phone: given at sign-up; coded: it got a texted code (texts live).
  function textsLine(consent, phone = true, coded = true) {
    if (!phone) return 'Add your mobile number in your folio anytime, for texted login codes and club texts.';
    if (consent && coded) return "You're on the club texts too: news, events and when the radio goes live, a few a month. Reply STOP anytime to stop them.";
    if (consent) return "You're signed up for the club texts: news, events and when the radio goes live, a few a month. They start once the club's texting is up, after a code to confirm your number.";
    return coded
      ? "You won't get club texts: we only text you codes like this one. Want them later? Turn them on in your folio."
      : "You won't get club texts. Want them later? Turn them on in your folio.";
  }

  const prettyPhone = (p) => {
    const d = String(p).replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
    return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p;
  };

  // ---- forms ----

  function wire(open) {
    if (open) wireJoin();
    // Texted codes wait for the door and for the club's texting (Twilio) to be up.
    if (!open || !status.textsLive) $('#want-code').parentElement.hidden = true;
    wireLogin();
  }

  function wireJoin() {
    const door = $('#door');
    const joinButton = $('button[type="submit"]', door);
    joinButton.disabled = false;
    joinButton.textContent = 'Join';
    $('.closed', door).hidden = true;

    door.addEventListener('submit', (e) => {
      e.preventDefault();
      busy(door, async () => {
        const f = new FormData(door);
        const body = {
          username: f.get('username'),
          password: f.get('password'),
          phone: f.get('phone'),
          smsConsent: f.get('sms_consent') === 'yes',
        };
        const phone = String(body.phone || '').trim();
        if (body.smsConsent && !phone) throw new Error('Add your mobile number for the texts, or untick the box.');
        if (status.turnstileSiteKey) body.turnstile = token('join-turnstile');
        const out = await api('join', body);
        if (out.joined) {
          // No code needed: the account is made and logged in.
          fill('username', out.username);
          fill('texts', textsLine(body.smsConsent, !!phone, false));
          show('welcome');
          return;
        }
        pending = { kind: 'join', id: out.id, phone: body.phone, consent: body.smsConsent, username: body.username };
        codeScreen();
      });
    });
  }

  function wireLogin() {
    const login = $('#login-form');
    login.addEventListener('submit', (e) => {
      e.preventDefault();
      busy(login, async () => {
        const f = new FormData(login);
        const out = await api('login', { username: f.get('username'), password: f.get('password') });
        if (!goNext()) location.href = BACKSTAGE;
      });
    });

    // Needs the username first (the code goes to that account's phone). First press
    // shows the bot check; the next one sends the code.
    $('#want-code').addEventListener('click', () => {
      const name = $('input[name="username"]', login);
      if (!name.value.trim()) {
        error(login, 'Type your username first. The code goes to the phone on that account.');
        name.focus();
        return;
      }
      error(login, '');
      if ($('#login-turnstile').hidden) {
        renderWidget('login-turnstile');
        $('#want-code').textContent = 'Text me the code';
        return;
      }
      busy(login, async () => {
        const username = new FormData(login).get('username');
        if (!username) throw new Error('Type your username first.');
        const out = await api('login/code', { username, turnstile: token('login-turnstile') });
        pending = { kind: 'login', id: out.id, phone: out.phone, username };
        codeScreen();
      });
    });

    const codeForm = $('#code-form');
    codeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      busy(codeForm, async () => {
        const code = new FormData(codeForm).get('code');
        const out = await api(pending.kind === 'join' ? 'join/confirm' : 'login/code/confirm', { id: pending.id, code });
        fill('username', out.username);
        if (pending.kind === 'join') {
          fill('texts', textsLine(pending.consent));
          show('welcome');
        } else {
          fill('pw-title', `You're in, ${out.username}`);
          fill('pw-lead', 'Forgot your password? Set a new one here, or skip it.');
          show('new-password');
        }
        pending = null;
      });
    });

    $('#start-over').addEventListener('click', (e) => {
      e.preventDefault();
      pending = null;
      codeForm.reset();
      error(codeForm, '');
      show('login', 'join');
    });
  }

  function codeScreen() {
    fill('phone', prettyPhone(pending.phone));
    fill('title', 'Check your phone');
    fill('texts', pending.kind === 'join' ? textsLine(pending.consent) : '');
    show('code');
    $('#code-form input[name="code"]').focus();
  }

  // ---- start ----

  // After logging in, back to the pioneer page that sent you here (?next=), if any.
  const BACKSTAGE = location.hostname.endsWith('softboys.club') ? 'https://pioneer.softboys.club/' : '/vip/';

  function goNext(replace) {
    const next = new URLSearchParams(location.search).get('next') || '';
    const ok = ['https://pioneer.softboys.club/', 'https://vip.softboys.club/'];
    if (!ok.some((home) => next.startsWith(home))) return false;
    if (replace) location.replace(next); else location.href = next;
    return true;
  }

  const pw = $('#password-form');
  pw.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(pw, async () => {
      await api('password', { password: new FormData(pw).get('password') });
      if (!goNext()) location.href = 'https://pioneer.softboys.club';
    });
  });

  $('#change-password').addEventListener('click', (e) => {
    e.preventDefault();
    fill('pw-title', 'Change your password');
    fill('pw-lead', 'Your other devices will be logged out.');
    show('new-password');
  });

  // Logged-in view: works whether or not the door is open.
  $('#logout').addEventListener('click', async (e) => {
    e.preventDefault();
    await api('logout', {}).catch(() => {});
    location.reload();
  });

  // The loading screen (index.html): only the mic shows until we know who you are. A member
  // keeps it until backstage opens; anyone else gets the door. If the answer never comes,
  // the door shows anyway after 8 s.
  const ready = () => document.documentElement.classList.remove('checking');
  setTimeout(ready, 8000);
  // coming Back to this page from backstage restores it from memory, mid-redirect: show it
  addEventListener('pageshow', (e) => { if (e.persisted) ready(); });

  api('status').then(async (s) => {
    status = s;
    if (s.user) {
      // Already a member: no need for the door, straight backstage (or to ?next=).
      if (!goNext(true)) location.replace(BACKSTAGE);
      return;
    }
    ready();
    if (!s.open) {
      // Closed: the page stays as it is, except /join/?login shows the login box
      // (accounts made before the door opens, like the admin's).
      $('#door .closed').textContent = "Sign-up isn't open yet. Check back soon.";
      $('#door button[type="submit"]').textContent = 'Opening soon';
      if (new URLSearchParams(location.search).has('login')) {
        show('login', 'join');
        wire(false);
      }
      return;
    }
    show('login', 'join');
    wire(true);
    if (s.turnstileSiteKey) {
      await loadTurnstile();
      renderWidget('join-turnstile');
    }
  }).catch(() => {
    ready();
    // API unreachable: show the door as closed, on purpose (it reads better than an error).
    // Every page load asks /api/status again, so a reload brings the sign-up form back.
    // Members can still try backstage.
    $('#door .closed').textContent = 'Signups are closed. Try again in a moment.';
  });
})();

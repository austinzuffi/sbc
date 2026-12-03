// The member's folio (vip.softboys.club): reads GET /api/status, switches texts,
// changes the password, checks out (logs out).
(function () {
  const $ = (s) => document.querySelector(s);
  const set = (name, value) => document.querySelectorAll(`[data-f="${name}"]`).forEach((el) => { el.textContent = value; });

  async function api(path, body) {
    const res = await fetch('/api/' + path, body === undefined ? {} : {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const out = await res.json().catch(() => ({ error: 'Something went wrong. Try again in a minute.' }));
    if (!res.ok) throw new Error(out.error || 'Something went wrong.');
    return out;
  }

  function error(form, msg) {
    const p = form.querySelector('.error');
    p.textContent = msg || '';
    p.hidden = !msg;
  }

  const date = (secs) => new Date(secs * 1000)
    .toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }).toUpperCase();

  function showTexts(on) {
    set('texts', on ? 'on' : 'off');
    document.querySelector('[data-texts-on]').hidden = !on;
    document.querySelector('[data-texts-off]').hidden = on;
    $('#texts-form').hidden = true;
  }

  // A barcode of the member number: bars from its bits, just for the look.
  function barcode(n) {
    const el = $('.barcode');
    const bits = (String(n).padStart(4, '0') + 'SBC').split('')
      .map((c) => c.charCodeAt(0).toString(2).padStart(8, '0')).join('');
    el.innerHTML = '';
    for (let i = 0; i < bits.length; i++) {
      const bar = document.createElement('span');
      bar.style.width = (bits[i] === '1' ? 3 : 1) + 'px';
      bar.style.marginRight = (i % 3 === 0 ? 2 : 1) + 'px';
      el.appendChild(bar);
    }
  }

  api('status').then((s) => {
    $('#loading').hidden = true;
    const u = s.user;
    if (!u) { $('#out').hidden = false; return; }

    set('username', u.username);
    set('number', String(u.number).padStart(4, '0'));
    set('joined', date(u.joined));
    set('phone', `(•••) •••-${u.phoneEnds}`);
    set('printed', `Printed ${date(Date.now() / 1000)} · Room ${u.username}`);
    document.querySelector('[data-admin]').hidden = u.role !== 'admin';
    showTexts(u.texts);
    barcode(u.number);
    $('#folio').hidden = false;
  }).catch(() => {
    $('#loading').textContent = "Couldn't print your folio. Try again in a minute.";
  });

  // ---- texts ----
  $('#texts-off').addEventListener('click', async () => {
    try { showTexts((await api('texts', { on: false })).texts); } catch (e) { alertInline(e); }
  });
  $('#texts-want').addEventListener('click', () => {
    $('#texts-form').hidden = false;
  });
  $('#texts-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    if (!form.sms_consent.checked) return error(form, 'Tick the box to agree to the texts first.');
    try { showTexts((await api('texts', { on: true })).texts); form.reset(); error(form, ''); } catch (err) { error(form, err.message); }
  });

  function alertInline(e) {
    const p = document.querySelector('[data-texts-on]');
    p.textContent = e.message;
  }

  // ---- password ----
  $('#pw-want').addEventListener('click', () => { $('#pw-form').hidden = false; $('#pw-form input').focus(); });
  $('#pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    try {
      await api('password', { password: form.password.value });
      form.hidden = true;
      form.reset();
      $('#pw-want').textContent = 'Changed. Change it again';
    } catch (err) { error(form, err.message); }
  });

  // ---- check out ----
  $('#checkout').addEventListener('click', async () => {
    await api('logout', {}).catch(() => {});
    location.href = location.hostname.endsWith('softboys.club') ? 'https://softboys.club/' : '/';
  });
})();

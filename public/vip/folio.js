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
    textsLive = s.textsLive;
    showPhone(u);
    set('printed', `Printed ${date(Date.now() / 1000)} · Room ${u.username}`);
    document.querySelector('[data-admin]').hidden = u.role !== 'admin';
    $('#desk-link').hidden = !u.dispatcher;
    document.querySelector('[data-dispatch]').hidden = !u.dispatcher;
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
    if (!me.phoneEnds) {
      openPhone();
      error($('#phone-form'), 'Add your mobile number first, then turn on texts.');
      return;
    }
    $('#texts-form').hidden = false;
  });

  // ---- mobile number ----
  let me = {};
  let textsLive = false;
  let pendingCode = null;     // id of a texted code waiting to be typed in

  function showPhone(u) {
    me = u;
    const ends = u.phoneEnds ? `(•••) •••-${u.phoneEnds}` : 'none';
    set('phone', ends);
    set('phone-amt', u.phoneEnds ? `•••-${u.phoneEnds}` : 'none');
    set('phone-note', !u.phoneEnds
      ? 'For texted login codes and club texts.'
      : u.phoneConfirmed ? 'Confirmed.'
        : textsLive ? 'Not confirmed yet.' : "We'll text a code to confirm it once the club's texting is up.");
    $('#phone-want').textContent = !u.phoneEnds ? 'Add one'
      : (!u.phoneConfirmed && textsLive) ? 'Confirm or change it' : 'Change it';
  }

  function openPhone() {
    const form = $('#phone-form');
    form.hidden = false;
    form.phone.focus();
  }

  $('#phone-want').addEventListener('click', openPhone);
  $('#phone-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    error(form, '');
    try {
      const out = pendingCode
        ? await api('phone/confirm', { id: pendingCode, code: form.code.value })
        : await api('phone', { phone: form.phone.value });
      if (out.id) {
        // Texts are live: a code went to the number.
        pendingCode = out.id;
        form.querySelector('[data-phone-code]').hidden = false;
        form.phone.disabled = true;
        button.textContent = 'Confirm';
        form.code.focus();
        return;
      }
      pendingCode = null;
      form.reset();
      form.hidden = true;
      form.phone.disabled = false;
      form.querySelector('[data-phone-code]').hidden = true;
      button.textContent = 'Save number';
      showPhone(out.user);
      showTexts(out.user.texts);
    } catch (err) { error(form, err.message); } finally { button.disabled = false; }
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

// The member's folio (vip.softboys.club): who you are (GET /api/status), the songs you've
// liked, and the switches: texts, mobile number, password, checking out, closing the account.
(function () {
  const { $, $$, api, error, onSend, live, botCheck } = window.club;
  const set = (name, value) => $$(`[data-f="${name}"]`).forEach((el) => { el.textContent = value; });
  const date = (secs) => new Date(secs * 1000)
    .toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }).toUpperCase();

  let me = {};
  let textsLive = false;
  let siteKey = null;    // the bot check's, when a code will be texted

  api('status').then((s) => {
    $('#loading').hidden = true;
    if (!s.user) { $('#out').hidden = false; return; }
    textsLive = s.textsLive;
    siteKey = s.textsLive && s.turnstileSiteKey;
    askCurrent(s.user.passwordNeeded);
    const u = s.user;
    set('username', u.username);
    set('number', String(u.number).padStart(4, '0'));
    set('joined', date(u.joined));
    set('printed', `Printed ${date(Date.now() / 1000)} · Room ${u.username}`);
    $('[data-admin]').hidden = u.role !== 'admin';
    $('#leave').hidden = u.role === 'admin';
    $('#desk-link').hidden = !u.dispatcher;
    $('[data-dispatch]').hidden = !u.dispatcher;
    show(u);
    barcode(u.number);
    $('#folio').hidden = false;
    loadLikes();
  }).catch(() => {
    $('#loading').textContent = "Couldn't print your folio. Try again in a minute.";
  });

  // A barcode of the member number: bars from its bits, just for the look.
  function barcode(n) {
    const bits = [...`${String(n).padStart(4, '0')}SBC`]
      .map((c) => c.charCodeAt(0).toString(2).padStart(8, '0')).join('');
    $('.barcode').replaceChildren(...[...bits].map((bit, i) => {
      const bar = document.createElement('span');
      bar.style.width = bit === '1' ? '3px' : '1px';
      bar.style.marginRight = i % 3 === 0 ? '2px' : '1px';
      return bar;
    }));
  }

  // The current password, asked with a new password or number (not right after a texted code).
  function askCurrent(needed) {
    $$('[data-current]').forEach((label) => {
      label.hidden = !needed;
      $('input', label).disabled = !needed;
    });
  }

  // With a texted code it isn't asked, but that runs out while the page is open: then it's asked
  // after all.
  const orAskCurrent = (e) => { if (e.passwordNeeded) askCurrent(true); throw e; };

  // The parts that change with the switches: the number and the texts.
  function show(u) {
    me = u;
    set('phone', u.phoneEnds ? `(•••) •••-${u.phoneEnds}` : 'none');
    set('phone-amt', u.phoneEnds ? `•••-${u.phoneEnds}` : 'none');
    set('phone-note', !u.phoneEnds ? 'For texted login codes and club texts.'
      : u.phoneConfirmed ? 'Confirmed.'
        : textsLive ? 'Not confirmed yet.' : "We'll text a code to confirm it once the club's texting is up.");
    $('#phone-want').textContent = !u.phoneEnds ? 'Add one'
      : (!u.phoneConfirmed && textsLive) ? 'Confirm or change it' : 'Change it';
    const wanted = u.texts || u.textsWaiting;
    set('texts', u.texts ? 'on' : wanted ? 'waiting' : 'off');
    set('texts-note', wanted && !u.texts ? 'They start once your number is confirmed.' : '');
    $('[data-texts-on]').hidden = !wanted;
    $('[data-texts-off]').hidden = wanted;
    $('#texts-form').hidden = true;
  }

  // ---- liked songs ----
  // Saved with the + on the radio's screen or [like] in the archive. One the archive has plays
  // there; the rest go to a Spotify search.

  const hrefOf = (song) => (song.path
    ? `https://pioneer.softboys.club/${song.path.split('/').map(encodeURIComponent).join('/')}`
    : `https://open.spotify.com/search/${encodeURIComponent(song.title.replace(/\[[^\]]*\]/g, ' ').trim())}`);

  function likedRow(song) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = hrefOf(song);
    a.textContent = song.title;
    a.target = '_blank';
    a.rel = 'noopener';
    const from = document.createElement('span');
    from.className = 'from';
    from.textContent = [song.station, song.path ? 'in the archive' : 'Spotify'].filter(Boolean).join(' · ');
    const off = document.createElement('button');
    off.type = 'button';
    off.className = 'link';
    off.textContent = 'Remove';
    off.setAttribute('aria-label', `Remove ${song.title}`);
    off.addEventListener('click', async () => {
      off.disabled = true;
      try {
        await api('likes/remove', { id: song.id });
        li.remove();
        countLikes();
      } catch (e) {
        off.disabled = false;
        from.textContent = e.message;
      }
    });
    li.append(a, from, off);
    return li;
  }

  function countLikes() {
    const n = $('#liked-list').children.length;
    set('liked', n);
    set('liked-note', n ? '' : "None yet. Press the + on the radio's screen, or [like] in the archive, to keep a song here.");
  }

  async function loadLikes() {
    try {
      const { likes } = await api('likes');
      $('#liked-list').replaceChildren(...likes.map(likedRow));
      countLikes();
      if (location.hash === '#liked') $('#liked').scrollIntoView();
    } catch (e) {
      set('liked-note', `Couldn't get your songs. ${e.message}`);
    }
  }

  // ---- texts ----
  async function switchTexts(on) {
    const { texts, textsWaiting } = await api('texts', { on });
    show({ ...me, texts, textsWaiting });
  }
  $('#texts-off').addEventListener('click', async () => {
    set('texts-error', '');
    try { await switchTexts(false); } catch (e) { set('texts-error', ` ${e.message}`); }
  });
  $('#texts-want').addEventListener('click', () => {
    if (me.phoneEnds) { $('#texts-form').hidden = false; return; }
    openPhone();
    error($('#phone-form'), 'Add your mobile number first, then turn on texts.');
  });
  onSend($('#texts-form'), async (f) => {
    if (!f.get('sms_consent')) throw new Error('Tick the box to agree to the texts first.');
    await switchTexts(true);
    $('#texts-form').reset();
  });

  // ---- mobile number: the number, then (with texts live) the code sent to it ----
  const phoneForm = $('#phone-form');
  const phoneButton = $('button[type="submit"]', phoneForm);
  let codeId = null;     // a texted code waiting to be typed in

  function phoneStep(id) {
    codeId = id;
    $('[data-phone-code]').hidden = !id;
    $('#phone-again').hidden = !id;
    $('[data-phone-first]').hidden = !!id;
    phoneForm.phone.disabled = !!id;
    phoneForm.code.value = '';
    phoneButton.textContent = id ? 'Confirm' : 'Save number';
    (id ? phoneForm.code : phoneForm.phone).focus();
  }
  function openPhone() {
    phoneForm.hidden = false;
    phoneForm.phone.focus();
    if (siteKey) botCheck.show('phone-turnstile', siteKey);
  }
  $('#phone-want').addEventListener('click', openPhone);
  $('#phone-again').addEventListener('click', () => { error(phoneForm, ''); phoneStep(null); });
  onSend(phoneForm, async () => {
    const out = codeId
      ? await api('phone/confirm', { id: codeId, code: phoneForm.code.value })
      : await api('phone', {
        phone: phoneForm.phone.value,
        current: phoneForm.current.value,
        ...(siteKey && { turnstile: botCheck.token('phone-turnstile') }),
      }).catch(orAskCurrent);
    phoneStep(out.id || null);
    if (out.id) return;
    phoneForm.reset();
    phoneForm.hidden = true;
    show(out.user);
  });

  // ---- password ----
  $('#pw-want').addEventListener('click', () => { $('#pw-form').hidden = false; $('#pw-form input:enabled').focus(); });
  onSend($('#pw-form'), async (f) => {
    await api('password', { password: f.get('password'), current: f.get('current') }).catch(orAskCurrent);
    askCurrent(true);
    $('#pw-form').hidden = true;
    $('#pw-form').reset();
    $('#pw-want').textContent = 'Changed. Change it again';
  });

  // ---- check out, or for good ----
  const goHome = () => { location.href = live ? 'https://softboys.club/' : '/'; };
  $('#checkout').addEventListener('click', async () => {
    await api('logout', {}).catch(() => {});
    goHome();
  });
  $('#leave-want').addEventListener('click', () => { $('#leave-form').hidden = false; $('#leave-form').password.focus(); });
  onSend($('#leave-form'), async (f) => {
    await api('leave', { password: f.get('password') });
    goHome();
  });
})();

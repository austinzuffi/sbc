// The dispatch desk (vip.softboys.club/dispatch/): write a club text, see exactly what goes
// out and to how many, press twice to send. Reads and posts /api/dispatch (worker/dispatch.js).
(function () {
  const { $, $$, api, error: say, plural } = window.club;
  const set = (name, value) => $$(`[data-f="${name}"]`).forEach((el) => { el.textContent = value; });

  // About what one text segment costs to one phone: Twilio's price plus carrier fees.
  const CENTS_PER_SEGMENT = 1.1;

  const error = (msg) => say($('#send-form'), msg);

  // Same as fullText() in worker/dispatch.js: the club's name first, the way out last.
  function fullText(body) {
    let text = body.trim().replace(/\r\n?/g, '\n');
    if (!/^soft boys club\b/i.test(text)) text = `Soft Boys Club: ${text}`;
    return `${text}\nReply STOP to stop.`;
  }

  // Texts are billed in segments: 160 plain characters (153 each when split), or 70 (67)
  // once there's an emoji or any character outside the GSM alphabet.
  const GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ ÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
  const GSM_EXT = '^{}\\[~]|€';
  function segments(text) {
    let units = 0;
    let gsm = true;
    for (const ch of text) {
      if (GSM.includes(ch)) units += 1;
      else if (GSM_EXT.includes(ch)) units += 2;
      else { gsm = false; break; }
    }
    if (!gsm) {
      const n = [...text].reduce((a, ch) => a + (ch.codePointAt(0) > 0xffff ? 2 : 1), 0);
      return { n: n <= 70 ? 1 : Math.ceil(n / 67), plain: false };
    }
    return { n: units <= 160 ? 1 : Math.ceil(units / 153), plain: true };
  }

  const when = (secs) => new Date(secs * 1000).toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }).toUpperCase();

  let desk = null;      // the last GET /api/dispatch
  let armed = false;    // first press arms, second sends

  const people = (n) => plural(n, 'person', 'people');

  function render() {
    // Members who opted in, plus people who texted JOIN (no account).
    const members = desk.reach - desk.textOnly;
    set('reach', people(desk.reach));
    set('reach-split', desk.reach ? `${plural(members, 'member', 'members')} · ${desk.textOnly} by text` : '');
    const body = $('#send-form').body.value;
    const text = fullText(body || '…');
    set('preview', text);
    const seg = segments(text);
    const cents = seg.n * desk.reach * CENTS_PER_SEGMENT;
    set('count', `${[...text].length} chars · ${plural(seg.n, 'segment', 'segments')}`
      + `${seg.plain ? '' : ' (emoji or special characters: 70 per segment)'}`
      + ` · about ${cents < 100 ? `${cents.toFixed(1)}¢` : `$${(cents / 100).toFixed(2)}`}`);

    const why = !desk.textsLive ? "Texting isn't set up."
      : !desk.reach ? 'Nobody is signed up for the texts yet.'
        : desk.quiet ? 'Quiet hours: texts go out 8 am to 9 pm Pacific.' : '';
    $('#why-not').textContent = why;
    $('#why-not').hidden = !why;
    $('#send').disabled = !!why || !body.trim();
    $('#send').textContent = armed ? `Really text ${people(desk.reach)}?` : `Send to ${people(desk.reach)}`;
    $('#cancel').hidden = !armed;
  }

  function renderLog() {
    const log = $('#log');
    log.innerHTML = '';
    for (const d of desk.recent) {
      const li = document.createElement('li');
      const what = document.createElement('span');
      what.className = 'what';
      what.textContent = when(d.sent_at);
      const dots = document.createElement('span');
      dots.className = 'dots';
      const amt = document.createElement('span');
      amt.className = 'amt';
      amt.textContent = d.failed ? `${d.recipients - d.failed}/${d.recipients} sent` : `${d.recipients} sent`;
      const note = document.createElement('p');
      note.className = 'note pre';
      note.textContent = d.body;
      li.append(what, dots, amt, note);
      log.appendChild(li);
    }
    $('#log-empty').hidden = desk.recent.length > 0;
  }

  function disarm() { armed = false; render(); }

  async function load() {
    desk = await api('dispatch');
    render();
    renderLog();
  }

  load().then(() => {
    $('#loading').hidden = true;
    $('#desk').hidden = false;
    $('#send-form').body.focus();
  }).catch((e) => {
    $('#loading').textContent = e.message;
  });

  $('#send-form').body.addEventListener('input', () => { armed = false; error(''); $('#sent').hidden = true; render(); });
  $('#cancel').addEventListener('click', disarm);

  $('#send-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    if (!armed) { armed = true; render(); return; }
    const button = $('#send');
    button.disabled = true;
    button.textContent = 'Sending…';
    $('#cancel').hidden = true;
    error('');
    try {
      const out = await api('dispatch', { body: form.body.value, expect: desk.reach });
      form.reset();
      const sent = $('#sent');
      sent.textContent = `Sent to ${people(out.sent)}.`
        + (out.failed ? ` ${out.failed} didn't go through${out.stopped ? ` (${out.stopped} had texted STOP, now taken off the list)` : ''}.` : '');
      sent.hidden = false;
      armed = false;
      await load();
    } catch (err) {
      armed = false;
      error(err.message);
      await load().catch(() => render());
    }
  });
})();

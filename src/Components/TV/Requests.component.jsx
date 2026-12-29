import React, { useEffect, useMemo, useState } from 'react';
import { dayOf, requestMenu, split } from '../../menu';

// The request channel: the menu of songs runs up the screen all day, each with a number to press on the
// jukebox (or right here). Above it what's on, below it how it works and who's in line. The words are
// sized by the glass (themes/requests.css), so full screen is the same picture, bigger.
const ROWS = 7;       // one more than fits, on its way in
const STEP = 1900;    // ms a row

const Requests = ({ state, crate, wantCrate, picks, theme }) => {
  useEffect(wantCrate, [wantCrate]);
  const [day] = useState(() => dayOf());
  const menu = useMemo(() => crate && requestMenu(crate, day), [crate, day]);
  const [top, setTop] = useState(0);
  const [held, setHeld] = useState(false);
  const { note, press, where } = picks;
  const many = menu?.length || 0;
  // start somewhere else every time, like tuning in
  useEffect(() => { if (many) setTop(Math.floor(Math.random() * many)); }, [many]);
  useEffect(() => {
    if (!many || held) return undefined;
    const t = setInterval(() => { if (!document.hidden) setTop((n) => (n + 1) % many); }, STEP);
    return () => clearInterval(t);
  }, [many, held]);

  const now = state?.now;
  const { artist, title } = split(now?.title);
  const cover = now && crate?.song.get(now.code)?.record.cover;
  const rows = menu ? Array.from({ length: Math.min(ROWS, many) }, (_, i) => menu[(top + i) % many]) : [];
  const line = state?.next || [];
  const say = note ? note.text
    : line.length && Math.floor(top / 4) % 2 ? `next: ${line.slice(0, 3).map((p) => `${split(p.title).title} (${p.by})`).join(', ')}`
      : rows[2] ? `to pick, press ${rows[2].number} on the ${{ ansi: 'aux', pirate: 'radio' }[theme] || 'jukebox'}` : 'one moment';

  return (
    <div className="sbc-req">
      <div className="sbc-req-now">
        {cover ? <img src={cover} alt="" /> : <span className="sbc-req-none" />}
        <div><small>{now ? 'now playing' : state === null ? 'off the air' : 'tuning in'}</small><b>{title || 'the request channel'}</b><i>{artist}{now?.by ? ` · for ${now.by}` : ''}</i></div>
      </div>
      <div
        className="sbc-req-menu"
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onWheel={(e) => { if (many) setTop((top + (e.deltaY > 0 ? 1 : many - 1)) % many); }}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <ul key={held ? 'held' : top} data-run={held ? 'no' : 'yes'}>
          {rows.map(({ number, song }) => {
            const at = where(song.code);
            return (
              <li key={number}>
                <button type="button" tabIndex={-1} data-in={at.mine || at.on || at.waiting ? 'yes' : undefined} title={`Put ${song.title} in line`} onClick={() => press(song)}>
                  <b>{number}</b><span>{song.title}</span><i>{song.artist || song.record.artist}</i>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="sbc-req-say" role={note ? 'status' : undefined}><span key={say}>{say}</span></p>
    </div>
  );
};

export default Requests;

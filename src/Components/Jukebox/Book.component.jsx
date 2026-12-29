import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { numberOf, rackOf } from '../../menu';
import Cover from './Cover.component';

// The records, in pages of covers that turn, like the ones behind the glass of a CD jukebox. Two leaves
// side by side, or one on a phone. first: the record the open page starts at (kept by Crate, so the
// book is still open there after looking at a record). nav: says which pages are open and turns them,
// for the machine's red buttons. The edges of the other pages stand on both sides, as many as there are.
const TURN = 650;   // ms, as in jukebox.css
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const Leaf = ({ records, rack, onOpen, side, hidden }) => (
  <ul className="sbc-leaf" data-side={side} style={{ '--cols': rack.cols, '--rows': rack.rows, '--cover': `${rack.cover}px` }} aria-hidden={hidden || undefined} inert={hidden || undefined}>
    {records.map((r) => (
      <li key={r.id}>
        <button type="button" onClick={() => onOpen(r)} title={`${r.artist} - ${r.title}`}>
          <span className="sbc-pocket"><Cover record={r} eager /><u>{numberOf(r)}</u></span>
          <b>{r.title}</b><i>{r.artist}</i>
        </button>
      </li>
    ))}
  </ul>
);

const EDGES = 7;
const Edges = ({ many, side }) => <span className="sbc-edges" data-side={side} aria-hidden="true">{Array.from({ length: Math.min(EDGES, many) }, (_, i) => <i key={i} />)}</span>;

const Book = ({ records, first, setFirst, onOpen, stacked, setNav }) => {
  const box = useRef(null);
  const [rack, setRack] = useState(null);
  useLayoutEffect(() => {
    const el = box.current;
    const measure = () => {
      const next = rackOf(el.clientWidth, el.clientHeight, stacked);
      setRack((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [stacked]);

  const per = rack ? rack.cols * rack.rows : 1;
  const open = per * (rack?.leaves || 1);          // records on an open book
  const count = Math.max(1, Math.ceil(records.length / open));
  const at = Math.min(Math.floor(first / open), count - 1);
  const [turn, setTurn] = useState(null);          // { from, to } while a leaf is in the air
  const go = useCallback((to) => {
    if (to < 0 || to >= count || to === at) return;
    if (!still()) setTurn({ from: at, to });
    setFirst(to * open);
  }, [at, count, open, setFirst]);
  useEffect(() => {
    if (!turn) return undefined;
    const t = setTimeout(() => setTurn(null), TURN);
    return () => clearTimeout(t);
  }, [turn]);
  // another kind of music, or another size of window: nothing is in the air any more
  useEffect(() => setTurn(null), [records, rack]);

  // the covers on the next pages, ready before they turn
  useEffect(() => {
    if (!rack) return;
    for (const r of [...records.slice((at + 1) * open, (at + 2) * open), ...records.slice(Math.max(0, at - 1) * open, at * open)]) if (r.cover) new Image().src = r.cover;
  }, [records, rack, at, open]);

  useEffect(() => {
    const onKey = (e) => {
      if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(at + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(at - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [at, go]);

  // the wheel turns pages too, one at a time (a phone's page scrolls instead)
  const wheeled = useRef(0);
  const onWheel = (e) => {
    if (stacked || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 8 || performance.now() - wheeled.current < TURN) return;
    wheeled.current = performance.now();
    go(at + (e.deltaY + e.deltaX > 0 ? 1 : -1));
  };
  const touch = useRef(null);
  const onTouchEnd = (e) => {
    const { clientX, clientY } = e.changedTouches[0];
    const dx = clientX - touch.current.x, dy = clientY - touch.current.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) { e.preventDefault(); go(at + (dx < 0 ? 1 : -1)); }
  };

  const two = rack?.leaves === 2;
  const leaf = (spread, right) => records.slice(spread * open + (right ? per : 0), spread * open + (right ? per * 2 : per));
  const draw = (spread, right, hidden) => <Leaf records={leaf(spread, right)} rack={rack} onOpen={onOpen} side={right ? 'right' : 'left'} hidden={hidden} />;
  const low = turn ? Math.min(turn.from, turn.to) : at, high = turn ? Math.max(turn.from, turn.to) : at;
  const way = turn && (turn.to > turn.from ? 'on' : 'back');
  useEffect(() => {
    const from = at * (rack?.leaves || 1) + 1, all = Math.ceil(records.length / per);
    setNav({ words: two && from < all ? `pages ${from}-${from + 1} of ${all}` : `page ${from} of ${all}`, back: at > 0 ? () => go(at - 1) : null, on: at < count - 1 ? () => go(at + 1) : null });
  }, [at, count, go, per, rack, records.length, setNav, two]);
  useEffect(() => () => setNav(null), [setNav]);

  return (
    <>
      {two && <Edges side="left" many={at} />}
      <div className="sbc-book" ref={box} data-leaves={rack?.leaves} data-stacked={stacked ? 'yes' : 'no'} onWheel={onWheel} onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }} onTouchEnd={onTouchEnd}>
        {rack && (two ? (
          <>
            {draw(low, false, !!turn)}
            {draw(high, true, !!turn)}
            {turn && <div className="sbc-turning" key={`${turn.from}-${turn.to}`} data-way={way}>{draw(low, true, true)}{draw(high, false, true)}</div>}
            <span className="sbc-spine-rod" />
          </>
        ) : (
          <>
            {draw(high, false, !!turn)}
            {turn && <div className="sbc-turning" key={`${turn.from}-${turn.to}`} data-way={way}>{draw(low, false, true)}</div>}
          </>
        ))}
      </div>
      {two && <Edges side="right" many={count - 1 - at} />}
    </>
  );
};

export default Book;

// The spine of each station's tape: what you see in the pile before you pull a tape out.
// A station's look is chosen by its mount. Each station has a few designs; PICKS says which
// one the site uses. Any other station (a live DJ, a new mount) gets the plain spine.
// Styles are in spines.css; sizes there are in cqw of the spine, so a spine scales with its width.
import React from 'react';

export const PICKS = {
  '/avalon': 'starburst',
  '/jungle': 'whitelabel',
  '/ozric': 'dayglo',
  '/blackberry': 'crayon',
  '/perfectbeat': 'sampler',
  '/lofi': 'sleeve',
  '/folk': 'linocut',
};

const Star = () => (
  <svg viewBox="0 0 40 40" aria-hidden="true">
    <path d="M20 0 L22.6 17.4 L40 20 L22.6 22.6 L20 40 L17.4 22.6 L0 20 L17.4 17.4Z" fill="#e6f5ff" />
  </svg>
);

const Diamond = () => (
  <svg viewBox="0 0 40 30" aria-hidden="true">
    <g fill="none" stroke="#f6dc0b" strokeWidth="2" strokeLinejoin="round">
      <path d="M9 2h22l8 8-19 18L1 10z" />
      <path d="M1 10h38M15 2l-4 8 9 18 9-18-4-8" />
    </g>
  </svg>
);

const BERRIES = [[16, 18], [24, 18], [12, 25], [20, 25], [28, 25], [16, 32], [24, 32]];
const Berry = () => (
  <svg viewBox="0 0 40 40" aria-hidden="true">
    <path d="M20 10 C 26 2, 34 4, 36 8 C 30 8, 25 9, 20 12Z" fill="#6f8f4e" />
    {BERRIES.map(([x, y]) => (
      <g key={`${x}-${y}`}>
        <circle cx={x} cy={y} r="4.6" fill="#120514" />
        <circle cx={x - 1.5} cy={y - 1.6} r="1.3" fill="#c78ad8" opacity=".8" />
      </g>
    ))}
  </svg>
);

// a blackberry: a cluster of drupelets in one colour, with a little shine
const DRUPES = [[0, -5], [-4, -2], [4, -2], [-4, 3], [0, 0], [4, 3], [0, 5], [-2, 8], [2, 8]];
const BerryAt = ({ x, color }) => (
  <g transform={`translate(${x} 12)`}>
    {DRUPES.map(([dx, dy]) => <circle key={`${dx},${dy}`} cx={dx} cy={dy} r="2.9" fill={color} />)}
    <circle cx="-1.5" cy="-4" r="1.1" fill="#fff" opacity=".45" />
  </g>
);
// green to red to black, as they ripen on the bramble
const RIPE = [['#a9cf63', 7], ['#c9a24a', 22], ['#d23c4a', 37], ['#7a1f35', 52], ['#1d1826', 67]];
const Ripening = () => (
  <svg className="ripening" viewBox="0 0 76 26" aria-hidden="true">
    <path d="M0 3 C 20 0, 50 1, 76 3" stroke="#c9b98a" strokeWidth="1" fill="none" />
    {RIPE.map(([c, x]) => <BerryAt key={x} x={x} color={c} />)}
  </svg>
);
const Flower = () => (
  <svg className="flower" viewBox="0 0 20 20" aria-hidden="true">
    {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="10" cy="5" rx="3.2" ry="4.4" fill="#f7f4ee" transform={`rotate(${a} 10 10)`} />)}
    <circle cx="10" cy="10" r="2.4" fill="#d9c96a" />
  </svg>
);

const DESIGNS = {
  '/avalon': {
    starburst: { cls: 's-avalon', body: () => (<>
      <div className="flare" /><Star />
      <div className="grow"><span className="nm">Avalon Emerson</span></div>
      <span className="vtag">C90</span>
    </>) },
  },
  '/jungle': {
    acid: { cls: 's-j1 wear', body: () => (<>
      <Diamond />
      <div className="grow"><div className="nm">JUNGLE</div><div className="sub">diamonds in the ruff</div></div>
      <div className="dot">DnB</div>
      <span className="vtag">C90 · STEREO</span>
    </>) },
    whitelabel: { cls: 's-j2', body: () => (<>
      <div className="side">SIDE A</div>
      <div className="grow"><div className="nm">JUNGLE</div><div className="sub">diamonds in the ruff · RUFF 001</div></div>
      <div className="stamp">PROMO</div>
    </>) },
    hazard: { cls: 's-j3', body: () => (<>
      <div className="haz" />
      <div className="grow"><span className="nm">JUNGLE</span><div className="sub">'92 – '96</div></div>
      <div className="haz" />
    </>) },
  },
  '/ozric': {
    // day-glo op art: blacklight-poster rings at both ends (ozric-dayglo.svg, a background)
    dayglo: { cls: 's-o5', body: () => (<>
      <div className="grow"><div className="nm">OZRIC</div><div className="sub">TENTACLES</div></div>
    </>) },
    dimension: { cls: 's-o4', body: () => (<>
      <div className="emblem" />
      <div className="grow"><span className="nm">OZRIC TENTACLES</span></div>
      <div className="stk" /><span className="vtag">HI-FI</span>
    </>) },
    cosmic: { cls: 's-o1', body: () => (<>
      <div className="swirl" />
      <div className="grow"><span className="nm">OZRIC TENTACLES</span></div>
      <span className="vtag">HI-FI</span>
    </>) },
    stripes: { cls: 's-o2 wear', body: () => (<>
      <div className="hifi">HI-FI<br />STEREO</div>
      <div className="grow"><span className="nm">Ozric Tentacles</span></div>
      <div className="stripes"><i /><i /><i /><i /></div>
    </>) },
    neon: { cls: 's-o3', body: () => (<>
      <div className="grow"><div className="nm">OZRIC</div><div className="sub">tentacles · rare &amp; unreleased</div></div>
      <span className="vtag">STEREO</span>
    </>) },
  },
  '/perfectbeat': {
    // drum-machine plastic: pads (one lit), the name on a red LED display, a knob
    sampler: { cls: 's-pb2', body: () => (<>
      <div className="pads">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <i key={i} />)}</div>
      <div className="lcd"><span className="nm">SEARCHING FOR THE PERFECT BEAT</span></div>
      <div className="knob" />
      <span className="vtag">12-BIT</span>
    </>) },
  },
  '/lofi': {
    // a '60s jazz record sleeve: the genres stacked in a black block, tall condensed name, printed rules, two dots
    sleeve: { cls: 's-lf3', body: () => (<>
      <div className="blk"><span>JAZZ HOP</span><b>CHILL HOP</b><span>JAZZY HIP-HOP</span></div>
      <div className="grow"><span className="nm">LOFI</span><span className="rules" /></div>
      <div className="dot" />
    </>) },
  },
  '/blackberry': {
    picking: { cls: 's-b4', body: () => (<>
      <Ripening />
      <div className="grow"><span className="nm">blackberry's bramble</span></div>
      <Flower />
    </>) },
    homedub: { cls: 's-b1', body: () => (<>
      <div className="screw" />
      <div className="lbl"><span className="nm">blackberry's bramble</span><span className="side">side a</span></div>
      <div className="screw" />
    </>) },
    bramble: { cls: 's-b2', body: () => (<>
      <Berry />
      <div className="grow"><span className="nm">blackberry's bramble</span></div>
      <div className="thorn" />
    </>) },
    // crayon on the smoke shell: hand-drawn strokes in blackberry-crayon.svg (a background, see spines.css)
    crayon: { cls: 's-b5', body: () => (<>
      <div className="grow"><span className="nm">blackberry's bramble</span></div>
    </>) },
    masking: { cls: 's-b3', body: () => (<>
      <span className="vtag">C60</span>
      <div className="grow"><span className="tape-l"><span className="nm">blackberry's bramble</span></span></div>
      <span className="vtag">NR</span>
    </>) },
  },
};

DESIGNS['/folk'] = {
  // linocut: carved hills, sun and birds in folk-linocut.svg (a background, see spines.css)
  linocut: { cls: 's-fk1', body: () => (<>
    <div className="grow"><span className="nm">contemporary folk</span></div>
  </>) },
};

// the plain spine, with the station's own name
const plain = (name, live) => ({ cls: 's-fb wear', body: () => (<>
  {live && <span className="air">ON AIR</span>}
  <div className="grow"><span className="nm">{name}</span></div>
  <span className="vtag">{live ? 'LIVE' : 'C90'}</span>
</>) });

export const Spine = ({ track, name }) => {
  const designs = DESIGNS[track.id];
  const d = (designs && designs[PICKS[track.id]]) || plain(name, track.id === '/live');
  return (
    <div className={`sbc-spine ${d.cls}`}>
      <div className="in">{d.body()}</div>
    </div>
  );
};

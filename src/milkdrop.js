// Which MilkDrop preset comes next, and how big it is drawn. Shared by the site's visualizer
// (TV and full screen) and the Cast receiver. The TV launcher has its own copy of this in its
// app/src/main/assets/viz/index.html (shield-launcher): keep them in step.

export const PRESET_SECONDS = 60;   // a new preset this often
export const BLEND_SECONDS = 2.7;   // how long one preset melts into the next
const GUEST = 3;                    // every third one comes from the rest of the pack

// Our own presets: 50 in 9 sets, one for each station plus ansi and pirate. Made in milkdrop-farm.
export const loadPack = () => import('./softboys-presets.js').then(() => globalThis.softboysPresets);

const shuffled = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// The running order. A station plays its own set, and in the ansi and pirate themes that theme's
// set joins in; every third one is a guest from the rest. A station without a set gets them all.
export const createShow = (pack) => {
  const all = pack.getPresets();
  const sets = pack.getSets();
  const tooSlow = new Set();
  let own = [];
  let rest = Object.keys(all);
  let decks = { own: [], rest: [] };
  let station;
  let theme;
  let turn = 0;
  let last = null;

  const draw = (which, pool) => {
    const fine = pool.filter((name) => !tooSlow.has(name));
    const from = fine.length ? fine : pool;       // everything is slow here: show something anyway
    decks[which] = decks[which].filter((name) => from.includes(name));
    if (!decks[which].length) {
      decks[which] = shuffled(from);
      // the one just seen doesn't open the next round
      if (decks[which].length > 1 && decks[which][0] === last) decks[which].push(decks[which].shift());
    }
    return decks[which].shift();
  };

  return {
    // mount: "/ozric". True if the station changed, so the picture should too.
    tune(mount, themeNow) {
      const name = (mount || '').replace(/^\//, '');
      if (name === station && themeNow === theme) return false;
      const moved = name !== station;
      station = name;
      theme = themeNow;
      const set = Object.hasOwn(sets, name) ? sets[name] : [];
      const themed = (theme === 'ansi' || theme === 'pirate') && set.length ? sets[theme] || [] : [];
      own = [...new Set([...set, ...themed])];
      rest = Object.keys(all).filter((n) => !own.includes(n));
      decks = { own: [], rest: [] };
      if (moved) turn = 0;
      return moved;
    },
    next() {
      turn += 1;
      const guest = !own.length || (rest.length > 0 && turn % GUEST === 0);
      last = guest ? draw('rest', rest) : draw('own', own);
      return { name: last, preset: all[last] };
    },
    skip(name) { tooSlow.add(name); },
  };
};

// Keeps it smooth: two slow stretches in a row (one can be a preset compiling) and it is drawn
// smaller, and when it can't get smaller the preset is dropped. Call the result on every frame.
export const SCALES = [1, 0.67, 0.5, 0.34];
const STRETCH = 5000;               // ms
const SLOW_FPS = 24;
export const createPace = ({ smaller, drop }) => {
  let since = 0;
  let before = 0;
  let frames = 0;
  let slow = 0;
  let scale = 0;
  return (now) => {
    // the first frame, or back from a hidden tab: that says nothing about speed
    if (!before || now - before > 1000) { since = now; frames = 0; slow = 0; before = now; return; }
    before = now;
    frames += 1;
    if (now - since < STRETCH) return;
    slow = (frames * 1000) / (now - since) < SLOW_FPS ? slow + 1 : 0;
    since = now;
    frames = 0;
    if (slow < 2) return;
    slow = 0;
    if (scale < SCALES.length - 1) { scale += 1; smaller(SCALES[scale]); } else drop();
  };
};

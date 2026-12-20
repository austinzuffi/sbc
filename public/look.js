// The backstage pages' two looks: ANSI (door.css + folio.css) and the paper
// receipt (door-receipt.css + folio-receipt.css), switched by two crayons in the top
// corner. Each page links both looks' stylesheets, tagged data-look; this runs in <head>,
// right after them, and turns one look off before anything is drawn.
//
// The look follows the club's theme: the sbc_theme cookie on the whole softboys.club domain,
// which the front page (src/App.jsx) and pioneer also read and write (a cookie, not
// localStorage, because the folio on vip.softboys.club and pioneer are different sites from
// softboys.club). The ansi theme is the ANSI look; every other theme, and no cookie yet
// (the front page starts on pirate), is the paper receipt. The crayons here change the theme
// too: ANSI makes it ansi, the receipt makes an ansi theme (or none yet) pirate.
(function () {
  var LOOKS = ['ansi', 'receipt'];
  var NAME = 'sbc_theme';

  function theme() {
    var m = document.cookie.match(/(?:^|;\s*)sbc_theme=([a-z]+)/);
    return m ? m[1] : '';
  }

  function saved() {
    return theme() === 'ansi' ? 'ansi' : 'receipt';
  }

  function save(look) {
    var t = look === 'ansi' ? 'ansi' : (theme() === 'ansi' || !theme() ? 'pirate' : theme());
    var host = location.hostname;
    var domain = host === 'softboys.club' || /\.softboys\.club$/.test(host) ? '; domain=softboys.club' : '';
    document.cookie = NAME + '=' + t + '; path=/; max-age=31536000; samesite=lax' + domain + (location.protocol === 'https:' ? '; secure' : '');
  }

  function use(look) {
    var links = document.querySelectorAll('link[data-look]');
    for (var i = 0; i < links.length; i++) links[i].disabled = links[i].getAttribute('data-look') !== look;
    document.documentElement.setAttribute('data-look', look);
    var crayons = document.querySelectorAll('.look-crayon');
    for (var j = 0; j < crayons.length; j++) crayons[j].setAttribute('aria-pressed', crayons[j].getAttribute('data-for') === look ? 'true' : 'false');
  }

  use(saved());

  // The crayons look the same in both looks, so their style is here, not in either sheet.
  // Same shape as the front page's crayons: a tip and a paper-wrapped stick.
  var CSS =
    '.look-crayons{position:absolute;top:.4rem;right:.9rem;z-index:20;display:flex;gap:.55rem}' +
    // both looks style every button (a filled block, a shadow); none of that on the crayons
    '.look-crayon,.look-crayon:hover,.look-crayon:active{width:1rem;height:4rem;padding:0;margin:0;border:0;background:none;box-shadow:none;cursor:pointer;display:flex;flex-direction:column;align-items:center;transition:transform .15s}' +
    '.look-crayon[data-for="ansi"]{transform:rotate(-6deg)}' +
    '.look-crayon[data-for="receipt"]{transform:rotate(5deg)}' +
    '.look-crayon[aria-pressed="true"]{transform:rotate(0) translateY(.5rem)}' +
    '.look-crayon:hover{transform:rotate(0) translateY(.5rem)}' +
    '.look-crayon:focus-visible{outline:2px solid #ffd36e;outline-offset:3px}' +
    '.look-crayon i{display:block;width:100%;height:.9rem;clip-path:polygon(50% 0,82% 100%,18% 100%)}' +
    '.look-crayon b{display:block;flex:1;width:100%;border-radius:.12rem;outline:.05rem solid rgba(0,0,0,.35)}' +
    '.look-crayon[data-for="ansi"] i,.look-crayon[data-for="ansi"] b{background:linear-gradient(#ffd36e,#ff8fc8 30%,#ff3fa4 55%,#b9a8ff 82%,#8fe0ff)}' +
    '.look-crayon[data-for="receipt"] i{background:#b4372b}' +
    '.look-crayon[data-for="receipt"] b{background:linear-gradient(transparent 0 12%,#b4372b 12% 18%,transparent 18% 82%,#b4372b 82% 88%,transparent 88%),#f3eee0}' +
    // phones: shorter, and inside the page's top corner, beside the home link
    '@media (max-width:40rem){.look-crayons{top:1.9rem;right:2.1rem;gap:.45rem}.look-crayon,.look-crayon:hover,.look-crayon:active{width:.8rem;height:2.8rem}}' +
    '@media print{.look-crayons{display:none}}';

  var TITLES = { ansi: 'ANSI look', receipt: 'Paper receipt look' };

  function crayons() {
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    var box = document.createElement('div');
    box.className = 'look-crayons';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Page look');
    LOOKS.forEach(function (look) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'look-crayon';
      b.setAttribute('data-for', look);
      b.title = TITLES[look];
      b.setAttribute('aria-label', 'Use the ' + TITLES[look]);
      b.innerHTML = '<i></i><b></b>';
      b.addEventListener('click', function () { save(look); use(look); });
      box.appendChild(b);
    });
    document.body.appendChild(box);
    use(saved());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', crayons);
  else crayons();
})();

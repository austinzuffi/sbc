import React, { useState, useEffect, useLayoutEffect, useMemo } from 'react';

// components
import Player from './Components/Player/Player.component';
import Header from './Components/Header.component';
import Crayons from './Components/Crayons.component';

// libraires
import styled from 'styled-components';
import { AiFillGithub } from 'react-icons/ai';
import { MdOutlineViewQuilt } from 'react-icons/md';

// resouces
import { fetchStations, keepSame } from './stations';
import { nameTape } from './jukebox';
import { PORTAL_THEME, opensPortal, savedLayout, saveLayout } from './layout';
// the version in the footer is package.json's, so it moves with every release
import { version } from '../package.json';

// Themes. The colors are in index.css. A theme that changes more than colors also has a
// stylesheet in src/themes, which restyles the parts of the page by their sbc- class names.
// The first is where a new visitor starts (pirate since 2026-12-19), and the crayons line up
// in this order.
// Shelved since 2026-12-28: walnut and shore. All of their code is still here; to bring one back,
// put its name in this list.
const THEMES = ['pirate', 'classic', 'jelly', 'ansi', 'oil'];

// The theme is shared with the rest of the club through the sbc_theme cookie on the whole
// softboys.club domain: pioneer opens in the same theme (classic is its green), and backstage
// (public/look.js) is ANSI for ansi and the paper receipt for the rest. Whichever of them
// changed it last wins. localStorage stays as the fallback (and for localhost).
const THEME_COOKIE = 'sbc_theme';
const themeCookie = () => (document.cookie.match(/(?:^|;\s*)sbc_theme=([a-z]+)/) || [])[1];
const saveThemeCookie = (theme) => {
  const host = location.hostname;
  const domain = host === 'softboys.club' || /\.softboys\.club$/.test(host) ? '; domain=softboys.club' : '';
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax${domain}${location.protocol === 'https:' ? '; secure' : ''}`;
};
const savedTheme = () => {
  const c = themeCookie();
  if (THEMES.includes(c)) return c;
  try {
    const t = localStorage.getItem('sbc.theme');
    return THEMES.includes(t) ? t : THEMES[0];
  } catch {
    return THEMES[0];
  }
};

const App = () => {
  // tracks stays null until icecast answers
  const [tracks, setTracks] = useState(null);
  const [portal, setPortal] = useState(() => opensPortal(location.search, savedLayout(), savedTheme()));
  const [theme, setTheme] = useState(() => (portal ? PORTAL_THEME : savedTheme()));

  // before the first paint, so the portal never shows undressed
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (portal) root.dataset.layout = 'portal';
    else delete root.dataset.layout;
    saveLayout(portal);
  }, [portal]);
  // the portal is only drawn in oil: another color goes back to the normal page
  useLayoutEffect(() => { if (theme !== PORTAL_THEME) setPortal(false); }, [theme]);
  const switchLayout = () => {
    if (!portal) setTheme(PORTAL_THEME);
    setPortal(!portal);
    window.scrollTo(0, 0);
  };

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    saveThemeCookie(theme);
    try {
      localStorage.setItem('sbc.theme', theme);
    } catch {
      // private browsing: the theme just isn't remembered
    }
    // the phone's browser bar matches the page
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--page').trim();
  }, [theme]);

  // back on this tab after changing the theme on pioneer or backstage: follow it
  useEffect(() => {
    const onVisible = () => {
      const c = themeCookie();
      if (!document.hidden && THEMES.includes(c)) setTheme(c);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Keep the station list current: a DJ going live shows up as a new tape, a station that
  // stops loses its tape, and the song titles follow along.
  useEffect(() => {
    let alive = true;
    let busy = false;
    let timer;
    const load = async () => {
      if (busy) return;
      busy = true;
      clearTimeout(timer);
      try {
        const next = await fetchStations();
        if (alive) setTracks((prev) => keepSame(prev, next));
      } catch (error) {
        // icecast is unreachable: keep the tapes we had
        console.error(error);
        if (alive) setTracks((prev) => prev || []);
      }
      busy = false;
      if (alive) timer = setTimeout(load, document.hidden ? 30000 : 10000);
    };
    const onVisible = () => { if (!document.hidden) load(); };
    // the radio asks for a fresh list after its Next button skips a song
    const onAsk = () => load();
    load();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('sbc:stations', onAsk);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('sbc:stations', onAsk);
    };
  }, []);

  // The jukebox (or aux, or pirate radio) opens over the page, and the browser's Back closes it. A
  // visitor who joined to pick a song comes back to /?jukebox.
  const [crate, setCrate] = useState(false);
  const openCrate = () => {
    if (!crate) history.pushState({ crate: true }, '');
    setCrate(true);
  };
  const closeCrate = () => {
    if (history.state?.crate) history.back();
    else setCrate(false);
  };
  useEffect(() => {
    const onPop = () => setCrate(!!history.state?.crate);
    window.addEventListener('popstate', onPop);
    const url = new URL(location.href);
    if (url.searchParams.has('jukebox')) {
      url.searchParams.delete('jukebox');
      history.replaceState(null, '', url);
      openCrate();
    } else if (history.state?.crate) setCrate(true);   // reloaded while it was open
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const tapes = useMemo(() => tracks && nameTape(tracks.filter((t) => t.kind !== 'video'), theme), [tracks, theme]);
  const channels = useMemo(() => (tracks || []).filter((t) => t.kind === 'video'), [tracks]);

  const crayons = <Crayons themes={THEMES} theme={theme} setTheme={setTheme} />;

  return (
    <Body id="main" className="sbc-app">
      <Header theme={theme} openCrate={openCrate} />
      {!portal && crayons}
      <Player tracks={tapes} channels={channels} portal={portal} crayons={crayons} theme={theme} crate={crate} openCrate={openCrate} closeCrate={closeCrate} />
      <Footer className="sbc-footer">
        <FooterLink href="https://github.com/austinzuffi/sbc" target="_blank" rel="noopener noreferrer">
          <Wide>Wanna see how it works?</Wide>
          <AiFillGithub size='1.3em'/>
        </FooterLink>
        <FooterLink href="https://github.com/joelkperkins/Soft-Boys-Club-Radio" target="_blank" rel="noopener noreferrer">
          with &lt;3 Warlock and Bird
        </FooterLink>
        <ThemeButton className="sbc-theme-button" type="button" title="Change the colors" onClick={() => setTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length])}>
          theme: {theme}
        </ThemeButton>
        <Wide>v{version}</Wide>
        <LayoutButton
          className="sbc-layout-button"
          type="button"
          aria-label={portal ? 'Back to the small page' : 'Open the portal, a full page of what is on'}
          title={portal ? 'Back to the small page' : 'The portal: a full page of what is on (in the oil colors)'}
          onClick={switchLayout}
        >
          <MdOutlineViewQuilt size="1.3em" />
          <span>{portal ? 'small page' : 'portal'}</span>
        </LayoutButton>
      </Footer>
    </Body>
  );
}

const Body = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  /* the part of the screen the phone's own bars leave, whichever way it's turned */
  height: 100vh;
  height: 100dvh;
  background-color: var(--page);
  background-image: var(--page-image);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;

`;

const Footer = styled.div`
  position: fixed;
  height: 1.2rem;
  bottom: 0;
  right: 0;
  width: 100%;
  font-family: 'Courier New';
  color: var(--footer-fg);
  background-color: var(--footer-bg);
  padding: 0 .25rem;

  @media (max-width: 700px) {
    font-size: .7rem;
  }

  display: flex;
  justify-content: space-evenly;
  align-items: center;
`

const FooterLink = styled.a`
  color: inherit;
  text-decoration: none;
  display: flex;
  align-items: center;
  gap: .5rem;
  white-space: nowrap;

  &:hover {
    color: var(--footer-hover);
  }
`

// phones have no room for the crayons, so the theme is changed from the footer there
const ThemeButton = styled.button`
  display: none;
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
  white-space: nowrap;

  @media (max-width: 799px), (orientation: portrait) {
    display: block;
  }
`

// Switches between the two layouts. It sits in the footer's right corner, out of the row, so
// nothing else in the footer moves; on phones there is only room for its picture.
const LayoutButton = styled.button`
  position: absolute;
  right: .4rem;
  top: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: .3rem;
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;

  &:hover {
    color: var(--footer-hover);
  }
  @media (max-width: 700px) {
    right: .15rem;
    span { display: none; }
  }
`

// the question and the version are dropped on phones so the rest fits on one line
const Wide = styled.span`
  @media (max-width: 700px) {
    display: none;
  }
`

export default App;

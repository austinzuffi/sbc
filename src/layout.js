// Two layouts: the normal page (a radio and a pile of tapes) and the portal (a full page of what's
// on, src/Components/Portal). The portal is drawn for the oil theme only, so picking any other
// color goes back to the normal page.

export const PORTAL_THEME = 'oil';
const KEY = 'sbc.layout';

// Does the page open as the portal? ?portal in the address says yes, whatever the theme was;
// otherwise it's how the page was left, as long as the theme is still oil (it can change on
// pioneer in between).
export const opensPortal = (search, saved, theme) =>
  new URLSearchParams(search).has('portal') || (saved === 'portal' && theme === PORTAL_THEME);

export const savedLayout = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export const saveLayout = (portal) => {
  try {
    localStorage.setItem(KEY, portal ? 'portal' : 'normal');
  } catch {
    // private browsing: the layout just isn't remembered
  }
  // back on the normal page, a reload must not bring the portal back
  const url = new URL(location.href);
  if (!portal && url.searchParams.has('portal')) {
    url.searchParams.delete('portal');
    history.replaceState(null, '', url);
  }
};

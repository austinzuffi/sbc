// Looking a song up on Spotify (the plus on the radio's screen, like Spotify's add button).

// Things in square brackets ("[FLAC]", "[013 DJ]") and a file extension (a song shown by its
// file name) are left out of the search.
export const spotifyQuery = (title) => (title || '')
  .replace(/\[[^\]]*\]/g, ' ')
  .replace(/\.(flac|mp3|m4a|ogg|opus|wav|aac)$/i, '')
  .replace(/\s+/g, ' ')
  .trim();

export const spotifySearch = (title) => {
  const q = spotifyQuery(title);
  return q ? `https://open.spotify.com/search/${encodeURIComponent(q)}` : null;
};

// The app first, where there is one: a spotify: link opens the Spotify app (desktop, Android).
// If the page keeps focus for a moment, no app took it: open the web search in a new tab. The
// radio's tab never navigates, so the music keeps playing. iPhones get the web page: Safari
// shows an error page for an app link with no app, and Spotify's page offers its own "open in app".
const IOS = typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export const openSpotify = (title) => {
  const webUrl = spotifySearch(title);
  if (!webUrl) return;
  if (IOS) { window.open(webUrl, '_blank', 'noopener'); return; }
  let left = false;
  const gone = () => { left = true; };
  const seen = () => { if (document.hidden) left = true; };
  window.addEventListener('blur', gone);
  document.addEventListener('visibilitychange', seen);
  window.location.href = `spotify:search:${encodeURIComponent(spotifyQuery(title))}`;
  setTimeout(() => {
    window.removeEventListener('blur', gone);
    document.removeEventListener('visibilitychange', seen);
    if (!left) window.open(webUrl, '_blank', 'noopener');
  }, 1500);
};

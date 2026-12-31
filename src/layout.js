// The page is the shelf (src/Components/Shelf). The portal (src/Components/Portal), a full page of
// what's on, is still here at /?portal: it's drawn for the oil theme only, so picking any other color
// goes back to the shelf.

export const PORTAL_THEME = 'oil';

export const opensPortal = (search) => new URLSearchParams(search).has('portal');

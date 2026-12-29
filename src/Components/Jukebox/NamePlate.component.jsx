import React, { useState } from 'react';
import { FOLIO, loginAddress, logout, useMember } from '../../member';

// Who's at the jukebox: a name plate, on the wall box and on the portal's. A visitor's says guest, with
// the way in; a member's has their name, the way to their folio and out. How it looks is in
// themes/wallbox.css. say: tells them when logging out didn't work.
const NamePlate = ({ say }) => {
  const { user, asked } = useMember();
  const [busy, setBusy] = useState(false);
  const leave = async () => {
    setBusy(true);
    try {
      await logout();
    } catch {
      say?.("That didn't go through. You're still logged in.");
    }
    setBusy(false);
  };
  return (
    <div className="sbc-plate" role="group" aria-label={user ? `Logged in as ${user.username}` : 'Not logged in'}>
      {/* blank until the answer is in, so a member's never says guest first */}
      {asked && (user ? (
        <><b title={user.username}>{user.username}</b><a href={FOLIO}>folio</a><button type="button" disabled={busy} onClick={leave}>log out</button></>
      ) : (
        <><b>guest</b><a href={loginAddress('login')}>log in</a><a href={loginAddress('join')}>join, it&rsquo;s free</a></>
      ))}
    </div>
  );
};

export default NamePlate;

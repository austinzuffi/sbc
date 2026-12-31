import React, { useEffect, useRef, useState } from 'react';
import { FOLIO, loginAddress, logout, useMember } from '../../member';

// Who you are, in the page's corner: the way in for a visitor, a member's name with the way to
// their folio and out. The portal's jukebox has a plate of its own (NamePlate).
const Account = () => {
  const { user, asked } = useMember();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button').focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const leave = async () => {
    setNote('');
    try {
      await logout();
      setOpen(false);
    } catch {
      setNote("That didn't go through. You're still logged in.");
    }
  };
  // blank until the answer is in, so a member never sees the way in first
  if (!asked) return null;
  return (
    <div ref={box} className="sbc-account">
      <button className="sbc-account-name" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{user ? user.username : 'log in'}</button>
      {open && (
        <div className="sbc-account-menu">
          {user ? (
            <><a href={FOLIO}>your folio</a><button type="button" onClick={leave}>log out</button></>
          ) : (
            <><a href={loginAddress('login')}>log in</a><a href={loginAddress('join')}>join, it&rsquo;s free</a></>
          )}
          {note && <p role="status">{note}</p>}
        </div>
      )}
    </div>
  );
};

export default Account;

import React from 'react';

// What's in the player's slot when the jukebox is on: its record, turning while it plays.
const Disc = ({ name, by, turning }) => (
  <div className="sbc-disc-in" data-turning={turning ? 'yes' : 'no'}>
    <i aria-hidden="true" />
    <p><b>{name}</b><span>{by ? `picked by ${by}` : 'picked by the club'}</span></p>
  </div>
);

export default Disc;

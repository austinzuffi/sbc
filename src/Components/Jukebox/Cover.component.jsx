import React from 'react';

const Cover = ({ record, eager }) => (record?.cover
  ? <img className="sbc-crate-cover" src={record.cover} alt="" loading={eager ? 'eager' : 'lazy'} draggable="false" />
  // no picture: a plain sleeve with its name on
  : <span className="sbc-crate-cover sbc-crate-sleeve" aria-hidden="true"><b>{record?.title}</b><i>{record?.artist}</i></span>);

export default Cover;

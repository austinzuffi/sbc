import React, { useCallback, useEffect, useRef, useState } from 'react';

// components
import Cassette from '../Cassette/Cassette.component';
import Disc from './Disc.component';
import VolumeKnob from './VolumeKnob.component';
import RadioLcd from './RadioLcd.component';
import { CastPanel, PlusIcon, RecentPanel } from './Panels.component';
import { Body, Buttons, Deck, DeckInset, Key, KeyBox, Screen, Segment, Slot } from './parts';

// what it does
import useStream from './useStream';
import useStarved from './useStarved';
import useNotice from './useNotice';
import useVolume from './useVolume';
import useSkip from './useSkip';
import useAirplay from './useAirplay';
import useMediaSession from './useMediaSession';
import useGrab from './useGrab';
import { registerRadioAudio } from '../../radioAudio';
import { requestCast, endCast } from '../../cast';
import { likeSong, songKey, useMember } from '../../member';
import { openSpotify, spotifySearch } from '../../spotify';
import { dlog } from '../../debugLog';

// libraries
import { GiPlayButton, GiPauseButton, GiNextButton } from 'react-icons/gi';
import { MdEject, MdCast, MdCastConnected, MdAirplay, MdQueueMusic } from 'react-icons/md';

// jukebox: { by } while the jukebox is what's playing: its record goes in the slot, not a tape.
// On phones the tapes may be swiped away. onTapes brings them back, after Eject; onPlayEmpty is Play with
// nothing in: true if that put something on.
const Radio = ({ tracks, activeTrack, jukebox, onTapes, onPlayEmpty, nothingOnAir, offAir, setActiveTrack, onPlayingChange, controls, onState }) => {
  const audioRef = useRef(null);
  // stable, or React would detach and re-attach the element on every redraw
  const attach = useCallback((el) => { audioRef.current = el; registerRadioAudio(el); }, []);
  const { notice, say, hush } = useNotice();
  const { phase, cast, casting, play, pause, stop, refresh } = useStream(audioRef, { tracks, activeTrack, setActiveTrack, say });
  // loading, out of sound or looking for the station: the tape gets in a knot (TapeTangle)
  const starved = useStarved(audioRef);
  const tangled = phase === 'connecting' || phase === 'reconnecting' || (phase === 'playing' && starved);
  const airplay = useAirplay(audioRef);
  const [knob, turnKnob] = useVolume(audioRef, casting, cast.volume);

  const tape = activeTrack;

  // a stream without a song title still shows something sensible
  const nowPlaying = activeTrack ? (activeTrack.title || activeTrack.station || 'Unknown track') : '';
  const station = activeTrack ? (activeTrack.station || 'Soft Boys Club Radio') : '';
  const { skippable, waiting, next } = useSkip(activeTrack, nowPlaying, { say, onSkipped: refresh });
  // Grab (admins only, useGrab.js): hold the song title on the screen to put its album on pioneer
  const grabber = useGrab(activeTrack, say);

  // the sheet that's open over the radio: null, 'recent' or 'cast'
  const [sheet, setSheet] = useState(null);
  const closeSheet = useCallback(() => setSheet(null), []);
  const toggle = (name) => setSheet((s) => (s === name ? null : name));
  // another tape: whatever was on the screen was about the last one
  const url = activeTrack ? activeTrack.url : null;
  useEffect(() => { hush(); setSheet(null); }, [url, hush]);

  const on = phase !== 'idle';
  useEffect(() => { onPlayingChange(on); }, [on, onPlayingChange]);
  // the portal page has a few buttons of its own: they need to know the same things
  // and the jukebox has a volume knob
  useEffect(() => { onState({ phase, skippable, waiting, volume: knob }); }, [phase, skippable, waiting, knob, onState]);

  useMediaSession({
    loaded: !!activeTrack,
    // a note on the screen (Grabbing..., On pioneer: ...) shows on the lock screen too, so a
    // grab from the lock screen's ⏮ says how it went without unlocking
    title: notice || nowPlaying,
    station, on, play, pause, stop,
  });

  // The plus: keeps the song on a member's list (their folio), and finds it on Spotify.
  const { user, liked } = useMember();
  const isLiked = (title) => liked.has(songKey(title));
  const keep = (title, from, at = station) => {
    dlog('like', { song: title, from });
    if (user) {
      likeSong(title, at)
        .then((added) => { if (added) say('Kept on your list.'); })
        .catch((e) => say(`Couldn't keep it: ${e.message}`, 5000));
    }
    openSpotify(title);
  };
  // the song on air, when the station says what it is
  const song = activeTrack && spotifySearch(activeTrack.title) ? activeTrack.title : null;

  // The TV/VCR's tape keys (TV.component) are a remote: ▶ play, ❚❚ pause, ▶▶ next, and ◀◀
  // rewind. Live radio can't rewind, so ◀◀ keeps the song instead: admins grab its album onto
  // pioneer (like the lock screen's ⏮), everyone else gets what the + on the screen does.
  const remote = useRef(null);
  remote.current = {
    play, pause, next,
    rewind: () => {
      if (grabber.grabbable) grabber.grab();
      else if (song) keep(song, 'tv');
      else say(activeTrack ? 'No song title to look up yet.' : 'Load a tape first!');
    },
  };
  controls.current = { play, pause, next, keep, turnKnob };
  useEffect(() => {
    const onRemote = (e) => remote.current[e.detail]?.();
    window.addEventListener('sbc:remote', onRemote);
    return () => window.removeEventListener('sbc:remote', onRemote);
  }, []);

  const speaker = cast.device || 'the speaker';
  // shown once Chrome has found a Cast device on the network
  const castable = ['available', 'connecting', 'connected'].includes(cast.state);
  // or, in Safari, once it has found an AirPlay device (same corner; never both at once)
  const airplayable = !castable && (airplay.available || airplay.on);
  const recent = !!tape?.recent?.length;
  // the list ran out (the station started over): put it away, or it would be back with the next song
  useEffect(() => { if (!recent) setSheet((s) => (s === 'recent' ? null : s)); }, [recent]);

  const screen = notice || (!tape
    ? (nothingOnAir ? 'Nothing on air right now' : 'Pick anything to start')
    : {
        idle: 'Press Play?',
        connecting: 'Tuning in...',
        playing: nowPlaying,
        reconnecting: offAir ? 'This station went off air. Waiting for it...' : 'Lost the signal. Retrying...'
      }[phase]);

  const lit = (ink) => (tape ? ink : null);
  const onPlay = () => {
    if (tape) play();
    else {
      if (onPlayEmpty?.()) return;
      say(nothingOnAir ? 'Nothing on air right now' : 'Pick a tape or a song!');
    }
  };
  const onEject = () => {
    if (tape) { stop(); setActiveTrack(null); }
    if (!jukebox) onTapes?.();
  };

  return (
    <Body id="radio-body" className="sbc-radio" data-phase={phase} data-loaded={tape ? 'yes' : 'no'}>
      <Buttons id="radio-buttons" className="sbc-radio-buttons">
        <KeyBox>
          <Key className="sbc-btn sbc-play" type="button" aria-label="Play" $ink={lit('play')} $round="2rem .5rem .5rem .5rem" onClick={onPlay}>
            <GiPlayButton size='2em' />
          </Key>
        </KeyBox>
        <KeyBox>
          <Key className="sbc-btn sbc-pause" type="button" aria-label="Pause" $ink={lit('pause')} onClick={pause}><GiPauseButton size='2em' /></Key>
        </KeyBox>
        <KeyBox>
          <Key className="sbc-btn sbc-eject" type="button" aria-label={jukebox ? 'Take the record out' : 'Eject the tape'} $ink={lit('eject')} $width="5rem" onClick={onEject}>
            <MdEject size='2em' />
          </Key>
        </KeyBox>
        <KeyBox>
          <Key
            className="sbc-btn sbc-next"
            type="button"
            aria-label="Next song (skips it for everyone listening)"
            title={!skippable ? (activeTrack ? "This station can't skip" : 'Next song') : waiting ? 'Just skipped, give it a moment' : 'Next song, for everyone listening'}
            $ink={tape && skippable && !waiting ? 'next' : null}
            disabled={!tape || !skippable || waiting}
            onClick={next}
          >
            <GiNextButton size='1.8em' />
          </Key>
        </KeyBox>
      </Buttons>
      <VolumeKnob value={knob} onChange={turnKnob} label={casting ? 'Speaker volume' : 'Volume'} />
      <Deck id="radio-insert" className="sbc-deck">
        <DeckInset id="insert-here" className="sbc-deck-inset">
          <Screen className="sbc-screen">
            {song && tape && (
              <Segment
                className="sbc-like"
                $at="top left"
                type="button"
                aria-label={user ? `Keep ${song} on your list and find it on Spotify` : `Find ${song} on Spotify`}
                title={user ? `${isLiked(song) ? 'On your list' : 'Keep on your list'}, and find on Spotify: ${song}` : `Find on Spotify: ${song}`}
                onClick={() => keep(song, 'radio')}
              >
                <PlusIcon done={isLiked(song)} />
              </Segment>
            )}
            <RadioLcd
              text={screen}
              station={tape?.station}
              trackId={tape?.id}
              phase={tape ? phase : 'idle'}
              eq={!tape || phase !== 'playing' ? 'off' : casting ? 'cast' : 'live'}
              likeable={!!song && !!tape}
              castable={castable || airplayable}
              listable={recent}
              hold={grabber.hold}
            />
            {castable && (
              <Segment
                className="sbc-cast"
                type="button"
                data-cast={cast.state}
                aria-label={casting ? `Casting to ${speaker}` : 'Cast to a speaker or TV'}
                aria-expanded={casting ? sheet === 'cast' : undefined}
                title={casting ? `Casting to ${speaker}` : 'Cast'}
                onClick={casting ? () => toggle('cast') : requestCast}
              >
                {casting ? <MdCastConnected size="1.1em" /> : <MdCast size="1.1em" />}
              </Segment>
            )}
            {airplayable && (
              <Segment
                className="sbc-cast sbc-airplay"
                type="button"
                data-cast={airplay.on ? 'connected' : 'available'}
                aria-label={airplay.on ? 'Playing on AirPlay. Choose where to play' : 'AirPlay to a speaker or receiver'}
                title={airplay.on ? 'Playing on AirPlay' : 'AirPlay'}
                onClick={airplay.pick}
              >
                <MdAirplay size="1.1em" />
              </Segment>
            )}
            {recent && (
              <Segment
                className="sbc-recent"
                $at="bottom right"
                type="button"
                aria-label="Recently played"
                aria-expanded={sheet === 'recent'}
                title="Recently played"
                onClick={() => toggle('recent')}
              >
                <MdQueueMusic size="1.1em" />
              </Segment>
            )}
          </Screen>
          {jukebox ? <Disc name={station} by={jukebox.by} turning={phase === 'playing'} /> : tape ? <Cassette track={tape} tangled={tangled} /> : <Slot className="sbc-slot">------------------------------------</Slot>}
        </DeckInset>
      </Deck>
      {sheet === 'recent' && recent && (
        <RecentPanel track={activeTrack} member={!!user} isLiked={isLiked} onKeep={(title) => keep(title, 'recent')} onClose={closeSheet} />
      )}
      {sheet === 'cast' && casting && (
        <CastPanel speaker={speaker} station={activeTrack && station} song={nowPlaying} onStop={() => { closeSheet(); endCast(); }} onClose={closeSheet} />
      )}
      {/* crossOrigin lets the TV's visualizer read the sound (see radioAudio.js) */}
      <audio ref={attach} preload="none" crossOrigin="anonymous" />
    </Body>
  );
};

export default Radio;

import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';

import { tapRadioAudio, radioNode } from '../../radioAudio';
import { BLEND_SECONDS, createPace, createShow, loadPack, PRESET_SECONDS } from '../../milkdrop';

// Our own MilkDrop presets (the kind projectM plays) drawn by Butterchurn, from the radio's sound.
// Each station has its own set (milkdrop.js picks).
// The libraries are only downloaded the first time the visualizer comes on.

// light: for phones (the full-screen one on the tape). Drawn small and stretched to fit, on a
// coarser mesh, at 30 frames a second: MilkDrop is soft anyway, and a phone stays cool.
const LIGHT_WIDTH = 640;    // canvas pixels across, at most
const LIGHT_FPS = 30;

// Both libraries are old CommonJS bundles; depending on the build their functions are on the
// module, on .default, or on .default.default.
const unwrap = (mod) => {
  let m = mod;
  while (m && m.default && !m.createVisualizer && !m.getPresets) m = m.default;
  return m;
};

// listen: 'tap' routes the radio through Web Audio (the TV); 'copy' only listens to it
// (radioNode), so playback isn't touched. station: the loaded tape's mount ("/ozric").
const Visualizer = ({ nextPreset, station, light = false, listen = 'tap' }) => {
  const canvasRef = useRef(null);
  const viz = useRef(null);
  const audioNodeRef = useRef(null);
  const show = useRef(null);
  const timer = useRef(0);
  const mount = useRef(station);
  mount.current = station;
  const [failed, setFailed] = useState(false);

  // start up: load the libraries, connect to the radio, draw every frame
  useEffect(() => {
    let alive = true;
    let frame = 0;
    let resize = null;
    (async () => {
      try {
        const [butterchurn, presetPack] = (await Promise.all([
          import('butterchurn'),
          loadPack(),
        ])).map(unwrap);
        const tap = listen === 'copy' ? radioNode() : tapRadioAudio();
        const canvas = canvasRef.current;
        if (!alive || !canvas) return;
        if (!tap) throw new Error('no Web Audio');
        const audioNode = tap.node || tap.source;
        // Butterchurn draws width x height pixels from the bottom-left of the canvas, so it is
        // given the canvas's real pixel size: its CSS size times the screen's pixel ratio
        // (for a sharp picture on scaled displays), capped so full screen on a big monitor
        // stays smooth. Giving it the CSS size left it drawing in one corner on scaled screens.
        let scale = 1;     // smaller where the full size isn't smooth
        const fit = () => {
          const w = canvas.clientWidth || 300;
          const h = canvas.clientHeight || 200;
          const ratio = light
            ? Math.min(1, LIGHT_WIDTH / w)
            : Math.min(window.devicePixelRatio || 1, 2, 1920 / w);
          canvas.width = Math.round(w * ratio * scale);
          canvas.height = Math.round(h * ratio * scale);
          return [canvas.width, canvas.height];
        };
        const [width, height] = fit();
        const v = butterchurn.createVisualizer(tap.context, canvas, {
          width, height, pixelRatio: 1,
          ...(light ? { meshWidth: 32, meshHeight: 24 } : {}),
        });
        v.connectAudio(audioNode);
        audioNodeRef.current = audioNode;
        viz.current = v;

        show.current = createShow(presetPack);
        step(0);

        // the TV's size changes, or it goes full screen and back
        const refit = () => {
          const [w, h] = fit();
          v.setRendererSize(w, h);
        };
        resize = new ResizeObserver(refit);
        resize.observe(canvas);

        const pace = createPace({
          smaller: (s) => { scale = s; refit(); },
          drop: () => { show.current.skip(playing.current); step(BLEND_SECONDS); },
        });
        let last = 0;
        const gap = light ? 1000 / LIGHT_FPS - 2 : 0;
        const draw = (now = 0) => {
          frame = requestAnimationFrame(draw);
          if (now - last < gap) return;
          last = now;
          v.render();
          pace(now);
        };
        draw();
      } catch (error) {
        console.error(error);
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      clearTimeout(timer.current);
      if (resize) resize.disconnect();
      try { viz.current?.disconnectAudio(audioNodeRef.current); } catch { /* gone already */ }
      viz.current = null;
    };
  }, []);

  // the next preset, blended in over `blend` seconds
  const playing = useRef(null);
  const step = (blend) => {
    if (!viz.current || !show.current) return;
    show.current.tune(mount.current, document.documentElement.dataset.theme);
    const { name, preset } = show.current.next();
    playing.current = name;
    viz.current.loadPreset(preset, blend);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => step(BLEND_SECONDS), PRESET_SECONDS * 1000);
  };

  // another tape: melt into that station's set (none loaded: the visualizer is about to close)
  useEffect(() => { if (station) step(BLEND_SECONDS); }, [station]);

  // the TV asks for the next preset when the screen is clicked
  useEffect(() => {
    if (nextPreset) step(1);
  }, [nextPreset]);

  return (
    <>
      <Canvas ref={canvasRef} />
      {failed && <Note role="status">NO PICTURE</Note>}
    </>
  );
};

const Canvas = styled.canvas`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
`;

const Note = styled.div`
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-family: 'Press Start 2P', monospace;
  font-size: .6rem;
  color: #ddd;
`;

export default Visualizer;

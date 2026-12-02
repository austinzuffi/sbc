import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';

import { tapRadioAudio, radioNode } from '../../radioAudio';

// MilkDrop presets (the kind projectM plays) drawn by Butterchurn, from the radio's sound.
// The libraries are only downloaded the first time the visualizer comes on.
const PRESET_SECONDS = 30;  // a new preset this often
const BLEND_SECONDS = 2.7;  // how long one preset melts into the next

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
// (radioNode), so playback isn't touched.
const Visualizer = ({ nextPreset, light = false, listen = 'tap' }) => {
  const canvasRef = useRef(null);
  const viz = useRef(null);
  const audioNodeRef = useRef(null);
  const presets = useRef({ list: [], all: {}, at: 0 });
  const [failed, setFailed] = useState(false);

  // start up: load the libraries, connect to the radio, draw every frame
  useEffect(() => {
    let alive = true;
    let frame = 0;
    let rotate = 0;
    let resize = null;
    (async () => {
      try {
        const [butterchurn, presetPack] = (await Promise.all([
          import('butterchurn'),
          import('butterchurn-presets'),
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
        const fit = () => {
          const w = canvas.clientWidth || 300;
          const h = canvas.clientHeight || 200;
          const ratio = light
            ? Math.min(1, LIGHT_WIDTH / w)
            : Math.min(window.devicePixelRatio || 1, 2, 1920 / w);
          canvas.width = Math.round(w * ratio);
          canvas.height = Math.round(h * ratio);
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

        const all = presetPack.getPresets();
        // shuffled, so each visit starts somewhere different
        const list = Object.keys(all).sort(() => Math.random() - 0.5);
        presets.current = { list, all, at: 0 };
        v.loadPreset(all[list[0]], 0);
        rotate = setInterval(() => step(BLEND_SECONDS), PRESET_SECONDS * 1000);

        // the TV's size changes, or it goes full screen and back
        resize = new ResizeObserver(() => {
          const [w, h] = fit();
          v.setRendererSize(w, h);
        });
        resize.observe(canvas);

        let last = 0;
        const gap = light ? 1000 / LIGHT_FPS - 2 : 0;
        const draw = (now = 0) => {
          frame = requestAnimationFrame(draw);
          if (now - last < gap) return;
          last = now;
          v.render();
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
      clearInterval(rotate);
      if (resize) resize.disconnect();
      try { viz.current?.disconnectAudio(audioNodeRef.current); } catch { /* gone already */ }
      viz.current = null;
    };
  }, []);

  // the next preset, blended in over `blend` seconds
  const step = (blend) => {
    const v = viz.current;
    const p = presets.current;
    if (!v || !p.list.length) return;
    p.at = (p.at + 1) % p.list.length;
    v.loadPreset(p.all[p.list[p.at]], blend);
  };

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

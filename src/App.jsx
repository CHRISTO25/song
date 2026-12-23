import React, { useState, useRef, useEffect, useCallback } from "react";
import { songMetadata, lyricsData } from "./lyricsData";
import Admin from "./Admin";

/*
  CANDLELIGHT  -  next level edition
  ---------------------------------------------------------------
  lyricsData.js -> songMetadata supports:
    youtubeUrl : "https://youtu.be/xxxxxxxxxxx"   (audio only, picture is never shown)
    audioUrl   : "/song.mp3"                      (OPTIONAL, unlocks real audio-reactive light + gramophone pulse)
    ladyVideo  : "/lady.mp4"                      (optional realistic video)
    ladyImage  : "/lady.jpg"                      (realistic photo, fallback)
  lyricsData = [{ time: seconds, text: "line" }, ...]   sorted by time

  NEW
    - Real match strike: scratch, sparks, flare, the match carries the light to the wick, is shaken out and smokes
    - Candle physics: the flame leans, gutters and the light swings like a pendulum when you drag the candle
    - Blow out: tap the candle / press C / (optional) blow into your microphone. Flame bends, snuffs,
      ember glows on the wick and a curling smoke wisp rises. Tap again to relight with a match
    - Shadow play on the wall, cast from the real light position: deer, swaying flowers, dancing doll
    - Rain on the air + drops sliding on glass that catch the candle light, rain sound, thunder + lightning
    - Working gramophone: spinning record with sheen, tonearm tracks the song, horn pulses, sound rings, notes
    - Vinyl crackle, synthesized sound effects (Web Audio, no files needed)
*/
const FILE_META = songMetadata || {};
const FILE_LYRICS = Array.isArray(lyricsData) ? lyricsData : [];
const { ladyVideo = "/lady.mp4", ladyImage = "/lady.jpg" } = FILE_META;
const idOf = (url = "") => url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/)?.[1];

/* the song in lyricsData.js is only the starting song, until one is saved in the admin panel */
const FILE_SONG = {
  youtubeUrl: FILE_META.youtubeUrl || "", videoId: idOf(FILE_META.youtubeUrl), audioUrl: FILE_META.audioUrl || "",
  title: FILE_META.title || "", artist: FILE_META.artist || "", lyrics: FILE_LYRICS, updatedAt: 0,
};
let META = FILE_SONG, LYRICS = FILE_SONG.lyrics; /* whatever is playing now */
const applySong = (song) => { META = song; LYRICS = song.lyrics; };
/* a saved song with no lyrics, same video as the file: keep the file's lyrics */
const fromServer = (d) => ({
  ...d, audioUrl: "",
  lyrics: d.lyrics?.length ? d.lyrics : d.videoId === FILE_SONG.videoId ? FILE_LYRICS : [],
});

/* ---------- small helpers ---------- */
const store = {
  get(k, d) {
    try { const v = localStorage.getItem("candle:" + k); return v == null ? d : JSON.parse(v); } catch { return d; }
  },
  set(k, v) { try { localStorage.setItem("candle:" + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const eo = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const eio = (x) => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const lerp = (a, b, k) => a + (b - a) * k;
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const lineAt = (t) => {
  let lo = 0, hi = LYRICS.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (LYRICS[m].time <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
};
/* organic flicker: a few incommensurate sines, smooth and never repeating visibly */
const flick = (t) => Math.sin(t * 7.3) * 0.5 + Math.sin(t * 12.9 + 1.3) * 0.3 + Math.sin(t * 23.1 + 4.1) * 0.2;
const defaultPos = (W, H) => (W < H * 0.9 ? { x: 0.8, y: 0.5 } : { x: 0.85, y: 0.68 });

/* where the (invisible) objects that cast shadows sit on the wall */
const layoutAnchors = (W, H) =>
  W < H * 0.9
    ? { deer: { x: 0.3, y: 0.6, h: 0.28 * H }, flower: { x: 0.7, y: 0.48, h: 0.22 * H }, doll: { x: 0.3, y: 0.32, h: 0.2 * H } }
    : { deer: { x: 0.2, y: 0.8, h: 0.5 * H }, flower: { x: 0.47, y: 0.88, h: 0.38 * H }, doll: { x: 0.66, y: 0.86, h: 0.36 * H } };

/* =========================================================
   Sound effects, synthesized live with Web Audio (no files)
   ========================================================= */
function makeSfx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    const c = new AC();
    const mk = (sec, fn) => {
      const n = Math.floor(c.sampleRate * sec), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = fn(i, n);
      return b;
    };
    const white = mk(4, () => Math.random() * 2 - 1);
    const crack = mk(5, () => (Math.random() < 0.0009 ? Math.random() * 2 - 1 : 0) + (Math.random() * 2 - 1) * 0.015);
    const master = c.createGain(); master.connect(c.destination);
    const src = (buf, loop) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = !!loop; return s; };
    const gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
    const filt = (type, f, q = 0.7) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const chain = (s, nodes, out) => { let n = s; nodes.forEach((x) => { n.connect(x); n = x; }); n.connect(out); };
    const rainHi = gain(0), rainLo = gain(0), vinG = gain(0);
    const r1 = src(white, true); chain(r1, [filt("highpass", 1200), filt("lowpass", 8000)], rainHi); rainHi.connect(master);
    const r2 = src(white, true); r2.playbackRate.value = 0.9; chain(r2, [filt("bandpass", 350, 0.5)], rainLo); rainLo.connect(master);
    const v = src(crack, true); chain(v, [filt("bandpass", 3000, 0.6)], vinG); vinG.connect(master);
    r1.start(); r2.start(); v.start();
    const burst = (nodes, peak, atk, dur, when = 0) => {
      const t = c.currentTime + when, s = src(white, true), g = gain(0.0001);
      chain(s, nodes, g); g.connect(master);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.start(t, Math.random() * 2); s.stop(t + dur + 0.1);
    };
    const to = (g, val, tc) => g.gain.setTargetAtTime(val, c.currentTime, tc);
    return {
      ctx: c,
      resume: () => c.resume?.(),
      rain: (val) => { to(rainHi, val * 0.14, 0.8); to(rainLo, val * 0.1, 0.8); },
      vinyl: (val) => to(vinG, val, 0.5),
      scratch: () => {
        const f = filt("bandpass", 3500, 1.2), t = c.currentTime;
        f.frequency.setValueAtTime(3500, t); f.frequency.linearRampToValueAtTime(1500, t + 0.25);
        burst([f], 0.35, 0.02, 0.28);
      },
      flare: () => burst([filt("lowpass", 2400), filt("highpass", 300)], 0.22, 0.05, 0.55),
      blow: () => { burst([filt("bandpass", 1100, 0.8)], 0.4, 0.06, 0.5); },
      hiss: () => burst([filt("highpass", 5000)], 0.07, 0.4, 1.6),
      thunder: (delay = 0.6) => {
        burst([filt("lowpass", 130)], 0.9, 0.5, 3.6, delay);
        burst([filt("lowpass", 420)], 0.4, 0.15, 1.7, delay);
      },
    };
  } catch { return null; }
}

/* =========================================================
   Audio engine: HTML audio (+ Web Audio analyser) or hidden YouTube
   ========================================================= */
function useEngine(hostRef, song) {
  const songRef = useRef(song), loaded = useRef(""), ready = useRef(false);
  songRef.current = song;
  const useAudio = !!song.audioUrl;
  const yt = useRef(null), au = useRef(null), ctx = useRef(null), an = useRef(null), buf = useRef(null);
  const want = useRef(false), volRef = useRef(store.get("vol", 0.8)), mutedRef = useRef(false);
  const A = useRef({}).current;
  const [st, setSt] = useState({ ready: false, playing: false, error: "" });
  const [volume, setVolumeState] = useState(volRef.current);
  const [muted, setMuted] = useState(false);

  if (!A.play) {
    const apply = () => {
      const v = mutedRef.current ? 0 : volRef.current;
      if (au.current) au.current.volume = v;
      else yt.current?.setVolume?.(Math.round(v * 100));
    };
    A.apply = apply;
    A.play = () => {
      want.current = true;
      if (au.current) {
        if (!ctx.current) {
          try {
            const AC = window.AudioContext || window.webkitAudioContext;
            const c = new AC();
            const src = c.createMediaElementSource(au.current);
            const a = c.createAnalyser();
            a.fftSize = 256; a.smoothingTimeConstant = 0.82;
            src.connect(a); a.connect(c.destination);
            ctx.current = c; an.current = a; buf.current = new Uint8Array(a.frequencyBinCount);
          } catch { /* analyser unavailable, audio still plays */ }
        }
        ctx.current?.resume?.();
        au.current.play().catch(() => setSt((s) => ({ ...s, error: "The browser blocked playback. Press play." })));
      } else yt.current?.playVideo?.();
    };
    A.pause = () => { want.current = false; if (au.current) au.current.pause(); else yt.current?.pauseVideo?.(); };
    A.toggle = () => (A.playing ? A.pause() : A.play());
    A.seek = (t) => {
      t = Math.max(0, t);
      if (au.current) au.current.currentTime = t; else yt.current?.seekTo?.(t, true);
    };
    A.getTime = () => (au.current ? au.current.currentTime : yt.current?.getCurrentTime?.() || 0);
    A.getDuration = () => (au.current ? au.current.duration || 0 : yt.current?.getDuration?.() || 0);
    A.getLevel = () => {
      if (an.current && buf.current && au.current && !au.current.paused) {
        an.current.getByteFrequencyData(buf.current);
        let s = 0; for (let i = 0; i < 6; i++) s += buf.current[i];
        return s / 6 / 255;
      }
      /* YouTube gives no audio data: synthesize a believable pulse so the room still breathes with the music */
      if (A.playing) {
        const t = performance.now() / 1000;
        return clamp(0.2 + 0.14 * Math.sin(t * 5.2) + 0.1 * Math.sin(t * 8.3 + 1) * Math.sin(t * 1.3), 0, 0.6);
      }
      return 0;
    };
    A.setVolume = (v) => { volRef.current = v; mutedRef.current = false; setVolumeState(v); setMuted(false); store.set("vol", v); apply(); };
    A.toggleMute = () => { mutedRef.current = !mutedRef.current; setMuted(mutedRef.current); apply(); };
  }

  useEffect(() => {
    let alive = true, timer;
    setSt((s) => ({ ...s, ready: false, playing: false }));
    const set = (p) => alive && setSt((s) => ({ ...s, ...p }));
    if (useAudio) {
      const audioUrl = songRef.current.audioUrl;
      const a = new Audio();
      a.crossOrigin = "anonymous"; a.preload = "auto"; a.src = audioUrl;
      a.addEventListener("canplay", () => set({ ready: true }));
      a.addEventListener("play", () => set({ playing: true }));
      a.addEventListener("pause", () => set({ playing: false }));
      a.addEventListener("ended", () => set({ playing: false }));
      a.addEventListener("error", () => set({ error: "Could not load audioUrl. Check the file path." }));
      au.current = a; A.apply();
      return () => { alive = false; a.pause(); a.removeAttribute("src"); a.load(); ctx.current?.close?.(); ctx.current = an.current = buf.current = null; au.current = null; };
    }
    const init = () => {
      if (!alive) return;
      const videoId = songRef.current.videoId;
      if (!window.YT?.Player || !videoId) { timer = setTimeout(init, 200); return; }
      loaded.current = videoId;
      const el = document.createElement("div");
      hostRef.current.appendChild(el);
      yt.current = new window.YT.Player(el, {
        width: "200", height: "200", videoId,
        playerVars: { playsinline: 1, rel: 0, controls: 0, disablekb: 1 },
        events: {
          onReady: () => {
            ready.current = true; set({ ready: true }); A.apply();
            const id = songRef.current.videoId;
            if (id !== loaded.current) { loaded.current = id; yt.current[want.current ? "loadVideoById" : "cueVideoById"](id); }
            else if (want.current) yt.current.playVideo();
          },
          onStateChange: (e) => set({ playing: e.data === 1 }),
          onError: () => set({ error: "YouTube won't play this audio here. Try another link or use audioUrl." }),
        },
      });
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.body.appendChild(s);
    }
    init();
    return () => { alive = false; clearTimeout(timer); yt.current?.destroy?.(); yt.current = null; ready.current = false; hostRef.current?.replaceChildren(); };
  }, [A, hostRef, useAudio]);

  /* a new link was saved: swap the video in the same player */
  useEffect(() => {
    setSt((s) => ({ ...s, error: "" }));
    if (useAudio || !ready.current || !song.videoId || song.videoId === loaded.current) return;
    loaded.current = song.videoId;
    yt.current[want.current ? "loadVideoById" : "cueVideoById"](song.videoId);
  }, [song.videoId, useAudio]);

  A.ready = st.ready; A.playing = st.playing; A.error = st.error; A.volume = volume; A.muted = muted;
  return A;
}

/* =========================================================
   Photo / video of the woman
   ========================================================= */
function Lady() {
  const [sources] = useState(() => [ladyVideo, ladyImage].filter(Boolean));
  const [i, setI] = useState(0);
  const src = sources[i];
  if (!src) return <p className="missing">Add her photo as public/lady.jpg (or a video as public/lady.mp4)</p>;
  const props = { className: "media", src, onError: () => setI((n) => n + 1), draggable: false };
  if (/\.(mp4|webm)(\?|$)/i.test(src)) return <video key={src} {...props} autoPlay muted loop playsInline />;
  return <img key={src} {...props} alt="A woman in a sari sitting in a dark room, lit by a candle" decoding="async" />;
}

/* =========================================================
   Canvas: flame, candle, match
   ========================================================= */
function flamePath(cx, bx, baseY, w, hh, sway) {
  const tx = bx + sway;
  cx.beginPath();
  cx.moveTo(bx, baseY + hh * 0.07);
  cx.bezierCurveTo(bx + w * 1.25, baseY - hh * 0.02, bx + w * 0.95, baseY - hh * 0.5, tx, baseY - hh);
  cx.bezierCurveTo(bx - w * 0.95 + sway * 0.2, baseY - hh * 0.5, bx - w * 1.25, baseY - hh * 0.02, bx, baseY + hh * 0.07);
  cx.closePath();
}

/* layered additive flame: outer orange, inner yellow-white, blue root. Call inside "lighter" mode. */
function flameBody(cx, bx, baseY, h, sway, a) {
  const layer = (k, stops) => {
    const w = h * 0.2 * k, hh = h * k;
    flamePath(cx, bx, baseY, w, hh, sway * k);
    const f = cx.createRadialGradient(bx, baseY - hh * 0.15, 0, bx, baseY - hh * 0.15, hh * 0.78);
    stops.forEach(([o, c]) => f.addColorStop(o, c.replace("A", a.toFixed(3))));
    cx.fillStyle = f; cx.fill();
  };
  layer(1, [[0, "rgba(255,236,170,A)"], [0.4, "rgba(255,170,60,A)"], [0.75, "rgba(255,95,15,.55)"], [1, "rgba(255,60,0,0)"]]);
  layer(0.66, [[0, "rgba(255,255,236,A)"], [0.5, "rgba(255,226,140,A)"], [1, "rgba(255,170,60,0)"]]);
  const bl = cx.createRadialGradient(bx, baseY - h * 0.05, 0, bx, baseY - h * 0.05, h * 0.2);
  bl.addColorStop(0, `rgba(90,140,255,${(0.55 * a).toFixed(3)})`); bl.addColorStop(1, "rgba(90,140,255,0)");
  cx.fillStyle = bl; cx.fillRect(bx - h * 0.25, baseY - h * 0.25, h * 0.5, h * 0.4);
}

/* ex = { lean, squash, ember } */
function drawCandle(cx, bx, by, s, t, on, I, lvl, nz, ex) {
  const bw = 22 * s, bh = 92 * s;
  /* wax body */
  cx.save();
  cx.globalCompositeOperation = "source-over";
  cx.globalAlpha = 0.3 + 0.7 * on;
  let g = cx.createLinearGradient(bx - bw / 2, 0, bx + bw / 2, 0);
  g.addColorStop(0, "#4d3a28"); g.addColorStop(0.35, "#e9d4af"); g.addColorStop(0.7, "#b99c74"); g.addColorStop(1, "#2f2218");
  cx.fillStyle = g; cx.fillRect(bx - bw / 2, by - bh, bw, bh);
  g = cx.createLinearGradient(0, by - bh, 0, by);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.82)");
  cx.fillStyle = g; cx.fillRect(bx - bw / 2, by - bh, bw, bh);
  cx.fillStyle = "#f6e3bd";
  cx.beginPath(); cx.ellipse(bx, by - bh, bw / 2, bw * 0.17, 0, 0, Math.PI * 2); cx.fill();
  cx.fillStyle = "#17100a"; cx.fillRect(bx - 0.8 * s, by - bh - 7 * s, 1.6 * s, 8 * s);
  cx.restore();

  const baseY = by - bh - 2 * s;
  const wickY = by - bh - 6 * s;

  /* glowing ember on the wick after blowing out */
  if (ex.ember > 0.02) {
    const e = clamp(ex.ember * (0.75 + 0.25 * Math.sin(t * 13) + 0.1 * nz), 0, 1);
    cx.save(); cx.globalCompositeOperation = "lighter";
    const eg = cx.createRadialGradient(bx, wickY, 0, bx, wickY, 18 * s);
    eg.addColorStop(0, `rgba(255,120,35,${(0.85 * e).toFixed(3)})`); eg.addColorStop(1, "rgba(255,80,10,0)");
    cx.fillStyle = eg; cx.fillRect(bx - 18 * s, wickY - 18 * s, 36 * s, 36 * s);
    cx.fillStyle = `rgba(255,215,140,${e.toFixed(3)})`;
    cx.beginPath(); cx.arc(bx, wickY, 1.5 * s, 0, 6.283); cx.fill();
    cx.restore();
  }

  const h = 52 * s * (0.9 + 0.12 * nz + lvl * 0.5) * Math.min(1, on * 1.4) * (1 - ex.squash);
  const sway = (Math.sin(t * 2.7) * 1.6 + Math.sin(t * 6.1 + 1) * 0.9 + nz * 1.2) * s * (1 + lvl * 2) + ex.lean * s;
  cx.save();
  cx.globalCompositeOperation = "lighter";
  /* halo */
  const hy = baseY - h * 0.45, hr = 190 * s * (1 + lvl * 0.6);
  let rg = cx.createRadialGradient(bx, hy, 0, bx, hy, hr);
  rg.addColorStop(0, `rgba(255,170,70,${(0.42 * I).toFixed(3)})`);
  rg.addColorStop(0.4, `rgba(255,110,30,${(0.12 * I).toFixed(3)})`);
  rg.addColorStop(1, "rgba(255,80,10,0)");
  cx.fillStyle = rg; cx.fillRect(bx - hr, hy - hr, hr * 2, hr * 2);
  /* pool of light on the wax top */
  rg = cx.createRadialGradient(bx, by - bh, 0, bx, by - bh, bw * 1.2);
  rg.addColorStop(0, `rgba(255,190,100,${(0.5 * I).toFixed(3)})`); rg.addColorStop(1, "rgba(255,150,60,0)");
  cx.fillStyle = rg; cx.fillRect(bx - bw * 1.3, by - bh - bw, bw * 2.6, bw * 2);
  if (h > 2) flameBody(cx, bx, baseY, h, sway, Math.min(1, on * 1.5));
  cx.restore();
}

/* where the match is, how big its flame is, etc, for a given time since it was struck */
function matchPose(mt, wx, wy, s) {
  const P = (x, y) => ({ x: wx + x * s, y: wy + y * s });
  const A = P(150, 74), B = P(112, 74), C = P(6, 10), E = P(96, -34);
  const o = { x: A.x, y: A.y, ang: 0.95, f: 0, alpha: clamp(mt / 0.35, 0, 1), burn: clamp((mt - 0.72) / 2.6, 0, 1), ember: 0 };
  if (mt < 0.5) { o.x = A.x + 26 * s * eo(mt / 0.5); o.y = A.y + 3 * s * eo(mt / 0.5); }                   /* wind up */
  else if (mt < 0.72) { const k = (mt - 0.5) / 0.22; o.x = lerp(A.x + 26 * s, B.x, k); o.y = A.y + 3 * s - 7 * s * k; } /* strike */
  else if (mt < 1.1) { o.x = B.x; o.y = B.y - 4 * s + Math.sin(mt * 14) * 0.8 * s; }                        /* flare */
  else if (mt < 2.2) {                                                                                        /* carry to the wick */
    const k = eio((mt - 1.1) / 1.1), y0 = B.y - 4 * s;
    o.x = lerp(B.x, C.x, k); o.y = lerp(y0, C.y, k) - Math.sin(k * Math.PI) * 26 * s; o.ang = lerp(0.95, 0.62, k);
  } else if (mt < 2.9) { o.x = C.x + Math.sin(mt * 5) * 0.8 * s; o.y = C.y + Math.sin(mt * 7) * 0.6 * s; o.ang = 0.62; } /* hold */
  else if (mt < 3.5) {                                                                                        /* pull away and shake out */
    const k = eio((mt - 2.9) / 0.6);
    o.x = lerp(C.x, E.x, k); o.y = lerp(C.y, E.y, k); o.ang = 0.62 + Math.sin((mt - 2.9) * 38) * 0.16 * Math.sin(k * Math.PI);
  } else { o.x = E.x; o.y = E.y; o.ang = 0.62; }
  if (mt >= 0.72) {
    const u = mt - 0.72;
    let f = clamp(u / 0.3, 0, 1) * (1 + 0.6 * Math.max(0, 1 - u / 0.5));
    if (mt > 2.9) f *= 1 - eio((mt - 2.9) / 0.5);
    o.f = f;
  }
  o.ember = mt > 3.2 ? Math.exp(-(mt - 3.2) / 1.4) : mt > 2.9 ? clamp((mt - 2.9) / 0.3, 0, 1) * 0.9 : 0;
  if (mt > 4.5) o.alpha *= clamp(1 - (mt - 4.5) / 0.8, 0, 1);
  return o;
}

function drawMatch(cx, m, s, t, nz) {
  if (m.alpha <= 0.01) return;
  const L = 88 * s, dx = Math.sin(m.ang), dy = Math.cos(m.ang);
  cx.save(); cx.globalAlpha = m.alpha; cx.lineCap = "round";
  cx.strokeStyle = "#d9b678"; cx.lineWidth = 3.4 * s;
  cx.beginPath(); cx.moveTo(m.x, m.y); cx.lineTo(m.x + dx * L, m.y + dy * L); cx.stroke();
  cx.strokeStyle = "rgba(60,30,10,.35)"; cx.lineWidth = 1 * s;
  cx.beginPath(); cx.moveTo(m.x + 1 * s, m.y); cx.lineTo(m.x + dx * L + 1 * s, m.y + dy * L); cx.stroke();
  const burning = m.f > 0 || m.burn > 0;
  if (m.burn > 0) {
    const cl = L * 0.34 * m.burn;
    cx.strokeStyle = "#1b1210"; cx.lineWidth = 3.5 * s;
    cx.beginPath(); cx.moveTo(m.x, m.y); cx.lineTo(m.x + dx * cl, m.y + dy * cl); cx.stroke();
  }
  cx.fillStyle = burning ? "#1b1210" : "#9a2a18";
  cx.beginPath(); cx.arc(m.x, m.y, 4.4 * s, 0, 6.283); cx.fill();
  if (!burning) { cx.fillStyle = "rgba(255,170,130,.5)"; cx.beginPath(); cx.arc(m.x - 1.4 * s, m.y - 1.4 * s, 1.4 * s, 0, 6.283); cx.fill(); }
  cx.globalCompositeOperation = "lighter";
  if (m.ember > 0.02) {
    const e = clamp(m.ember * (0.7 + 0.3 * Math.sin(t * 20)), 0, 1);
    const g = cx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 14 * s);
    g.addColorStop(0, `rgba(255,120,30,${(0.85 * e).toFixed(3)})`); g.addColorStop(1, "rgba(255,80,10,0)");
    cx.fillStyle = g; cx.fillRect(m.x - 14 * s, m.y - 14 * s, 28 * s, 28 * s);
  }
  if (m.f > 0.02) {
    const a = clamp(m.f, 0, 1), hr = 100 * s * m.f;
    const g = cx.createRadialGradient(m.x, m.y - 14 * s, 0, m.x, m.y - 14 * s, hr);
    g.addColorStop(0, `rgba(255,190,110,${(0.4 * a).toFixed(3)})`); g.addColorStop(1, "rgba(255,120,40,0)");
    cx.fillStyle = g; cx.fillRect(m.x - hr, m.y - 14 * s - hr, hr * 2, hr * 2);
    flameBody(cx, m.x, m.y - 2 * s, 36 * s * m.f * (0.92 + 0.1 * nz), (nz * 1.6 + Math.sin(t * 9)) * s * 0.8, a);
  }
  cx.restore();
}

function drawNote(cx, x, y, sz, a, dbl) {
  cx.save(); cx.translate(x, y); cx.fillStyle = cx.strokeStyle = `rgba(255,214,150,${a.toFixed(3)})`;
  cx.lineWidth = sz * 0.12; cx.lineCap = "round";
  cx.beginPath(); cx.ellipse(0, 0, sz * 0.5, sz * 0.34, -0.4, 0, 6.283); cx.fill();
  cx.beginPath(); cx.moveTo(sz * 0.44, -sz * 0.08); cx.lineTo(sz * 0.44, -sz * 1.6); cx.stroke();
  if (dbl) {
    cx.beginPath(); cx.ellipse(sz * 1.1, -sz * 0.2, sz * 0.5, sz * 0.34, -0.4, 0, 6.283); cx.fill();
    cx.beginPath(); cx.moveTo(sz * 1.54, -sz * 0.28); cx.lineTo(sz * 1.54, -sz * 1.7); cx.moveTo(sz * 0.44, -sz * 1.6); cx.lineTo(sz * 1.54, -sz * 1.7); cx.stroke();
  } else {
    cx.beginPath(); cx.moveTo(sz * 0.44, -sz * 1.6); cx.quadraticCurveTo(sz * 1.1, -sz * 1.2, sz * 0.9, -sz * 0.7); cx.stroke();
  }
  cx.restore();
}

/* =========================================================
   Gramophone
   ========================================================= */
const HN = { x: -14, y: -112 }, HB = { x: -122, y: -232 };
const HL = Math.hypot(HB.x - HN.x, HB.y - HN.y);
const HD = { x: (HB.x - HN.x) / HL, y: (HB.y - HN.y) / HL };
const HNRM = { x: -HD.y, y: HD.x };

function drawGramophone(cx, X, Y, sc, t, spin, prog, eng, lvl, lf, L, Iu) {
  const ux = L.x - X, uy = L.y - (Y - 100 * sc), ul = Math.hypot(ux, uy) || 1;
  const lx = ux / ul, ly = uy / ul; /* unit vector toward the light */
  cx.save(); cx.translate(X, Y); cx.scale(sc, sc); cx.globalAlpha = clamp(lf, 0, 1); cx.lineCap = "round";
  const hl = clamp(0.5 + lx * 0.35, 0.15, 0.85);

  /* cabinet */
  let g = cx.createLinearGradient(-98, 0, 98, 0);
  g.addColorStop(0, "#2b180c"); g.addColorStop(hl, "#8a5a31"); g.addColorStop(1, "#26150a");
  cx.fillStyle = g; cx.fillRect(-98, -72, 196, 72);
  cx.fillStyle = "rgba(0,0,0,.28)"; cx.fillRect(-98, -26, 196, 3);
  cx.strokeStyle = "rgba(255,210,150,.18)"; cx.lineWidth = 1.2; cx.strokeRect(-84, -62, 168, 30);
  cx.fillStyle = "#1c0f07"; cx.fillRect(-92, 0, 14, 5); cx.fillRect(78, 0, 14, 5);
  /* top plate */
  cx.fillStyle = "#3b2415"; cx.beginPath(); cx.ellipse(0, -72, 100, 15, 0, 0, 6.283); cx.fill();
  cx.strokeStyle = "rgba(255,200,140,.25)"; cx.stroke();
  /* record */
  cx.fillStyle = "#0a0a0b"; cx.beginPath(); cx.ellipse(0, -76, 80, 13.5, 0, 0, 6.283); cx.fill();
  cx.strokeStyle = "rgba(255,255,255,.045)"; cx.lineWidth = 0.8;
  for (let r = 0.3; r < 0.97; r += 0.07) { cx.beginPath(); cx.ellipse(0, -76, 80 * r, 13.5 * r, 0, 0, 6.283); cx.stroke(); }
  if (cx.createConicGradient) {
    cx.save(); cx.translate(0, -76); cx.scale(1, 13.5 / 80);
    const cg = cx.createConicGradient(spin, 0, 0), k = 0.4 + 0.6 * Iu;
    const w = (a) => `rgba(255,220,170,${(a * k).toFixed(3)})`;
    cg.addColorStop(0, w(0)); cg.addColorStop(0.06, w(0.26)); cg.addColorStop(0.12, w(0));
    cg.addColorStop(0.5, w(0)); cg.addColorStop(0.56, w(0.18)); cg.addColorStop(0.62, w(0)); cg.addColorStop(1, w(0));
    cx.fillStyle = cg; cx.beginPath(); cx.arc(0, 0, 80, 0, 6.283); cx.fill();
    cx.restore();
  }
  cx.fillStyle = "#8a2b1d"; cx.beginPath(); cx.ellipse(0, -76, 24, 4.4, 0, 0, 6.283); cx.fill();
  cx.fillStyle = "#e8d3a8"; cx.beginPath(); cx.ellipse(Math.cos(spin) * 13, -76 + Math.sin(spin) * 2.4, 1.8, 0.9, 0, 0, 6.283); cx.fill();
  cx.fillStyle = "#cfae6a"; cx.beginPath(); cx.arc(0, -76, 1.6, 0, 6.283); cx.fill();

  /* tonearm: rests outside the record, lowers and tracks inward as the song plays */
  const P = { x: 86, y: -86 };
  const rest = { x: 104, y: -60 }, onR = { x: 62 - 36 * prog, y: -76 + (5 - 3.5 * prog) };
  const E = { x: lerp(rest.x, onR.x, eng), y: lerp(rest.y, onR.y, eng) + Math.sin(t * 70) * lvl * 0.9 * eng };
  const mid = { x: P.x + (E.x - P.x) * 0.62, y: P.y + (E.y - P.y) * 0.62 - 5 };
  const al = Math.hypot(E.x - P.x, E.y - P.y) || 1;
  cx.strokeStyle = "#8f6a26"; cx.lineWidth = 6;
  cx.beginPath(); cx.moveTo(P.x, P.y); cx.lineTo(P.x - ((E.x - P.x) / al) * 12, P.y - ((E.y - P.y) / al) * 12); cx.stroke();
  cx.fillStyle = "#b8892f"; cx.beginPath(); cx.ellipse(P.x, P.y + 8, 9, 3.5, 0, 0, 6.283); cx.fill(); cx.fillRect(P.x - 4, P.y, 8, 8);
  cx.strokeStyle = "#d9b66e"; cx.lineWidth = 3.4;
  cx.beginPath(); cx.moveTo(P.x, P.y); cx.lineTo(mid.x, mid.y); cx.lineTo(E.x, E.y); cx.stroke();
  cx.strokeStyle = "rgba(255,240,200,.5)"; cx.lineWidth = 1;
  cx.beginPath(); cx.moveTo(P.x, P.y - 1); cx.lineTo(mid.x, mid.y - 1); cx.lineTo(E.x, E.y - 1); cx.stroke();
  cx.strokeStyle = "#1a1008"; cx.lineWidth = 5; cx.beginPath(); cx.moveTo(E.x, E.y); cx.lineTo(E.x + 5, E.y - 4); cx.stroke();

  /* horn: crook, flared body, dark throat, glint */
  cx.strokeStyle = "#9c7228"; cx.lineWidth = 12;
  cx.beginPath(); cx.moveTo(-10, -74); cx.quadraticCurveTo(-2, -102, HN.x, HN.y); cx.stroke();
  cx.strokeStyle = "rgba(250,220,150,.5)"; cx.lineWidth = 3;
  cx.beginPath(); cx.moveTo(-12, -74); cx.quadraticCurveTo(-4, -102, HN.x - 2, HN.y); cx.stroke();

  cx.save(); cx.translate(HN.x, HN.y); cx.rotate(Math.sin(t * 38) * lvl * 0.006); cx.translate(-HN.x, -HN.y);
  const r1 = 58 + lvl * 2.2, r0 = 7;
  const pt = (a, sgn) => {
    const r = r0 + (r1 - r0) * Math.pow(a, 2.5);
    return [HN.x + HD.x * HL * a + HNRM.x * r * sgn, HN.y + HD.y * HL * a + HNRM.y * r * sgn];
  };
  cx.beginPath();
  for (let i = 0; i <= 24; i++) { const p = pt(i / 24, 1); if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }
  for (let i = 24; i >= 0; i--) { const p = pt(i / 24, -1); cx.lineTo(p[0], p[1]); }
  cx.closePath();
  const ps = HNRM.x * lx + HNRM.y * ly, hp = ps > 0 ? 0.24 : 0.76;
  g = cx.createLinearGradient(HB.x + HNRM.x * r1, HB.y + HNRM.y * r1, HB.x - HNRM.x * r1, HB.y - HNRM.y * r1);
  g.addColorStop(0, "#3a240b"); g.addColorStop(Math.max(0.02, hp - 0.14), "#8f6a26"); g.addColorStop(hp, "#f1d089");
  g.addColorStop(Math.min(0.98, hp + 0.2), "#946a25"); g.addColorStop(1, "#2c1b07");
  cx.fillStyle = g; cx.fill(); cx.strokeStyle = "rgba(0,0,0,.35)"; cx.lineWidth = 1; cx.stroke();
  const rot = Math.atan2(HNRM.y, HNRM.x);
  cx.beginPath(); cx.ellipse(HB.x, HB.y, r1, r1 * 0.36, rot, 0, 6.283);
  const ig = cx.createRadialGradient(HB.x - HD.x * 6, HB.y - HD.y * 6, 2, HB.x, HB.y, r1);
  ig.addColorStop(0, "#050302"); ig.addColorStop(0.7, "#1d1006"); ig.addColorStop(1, "#5c3d12");
  cx.fillStyle = ig; cx.fill(); cx.strokeStyle = "#e2bd6e"; cx.lineWidth = 3; cx.stroke();
  cx.globalCompositeOperation = "lighter";
  const ga = pt(0.7, ps > 0 ? 0.7 : -0.7);
  const gg = cx.createRadialGradient(ga[0], ga[1], 0, ga[0], ga[1], 16);
  gg.addColorStop(0, `rgba(255,225,160,${(0.55 * Iu).toFixed(3)})`); gg.addColorStop(1, "rgba(255,200,120,0)");
  cx.fillStyle = gg; cx.fillRect(ga[0] - 16, ga[1] - 16, 32, 32);
  cx.restore();
  cx.restore();
}

/* =========================================================
   Shadow silhouettes (drawn black into a low-res buffer, unit coordinates, feet at y = 0)
   ========================================================= */
function shDeer(c, t) {
  c.save(); c.scale(1, 1 + Math.sin(t * 1.3) * 0.003);
  c.beginPath();
  c.moveTo(-30, -44);
  c.quadraticCurveTo(-8, -54, 16, -50);
  c.quadraticCurveTo(26, -56, 30, -70);
  c.quadraticCurveTo(32, -76, 38, -76);
  c.quadraticCurveTo(46, -72, 50, -66);
  c.quadraticCurveTo(50, -62, 44, -62);
  c.quadraticCurveTo(36, -62, 32, -60);
  c.quadraticCurveTo(28, -48, 24, -36);
  c.quadraticCurveTo(20, -30, 12, -30);
  c.quadraticCurveTo(-8, -26, -22, -32);
  c.quadraticCurveTo(-34, -34, -33, -44);
  c.closePath(); c.fill();
  const leg = (pts, ws) => { for (let i = 0; i < pts.length - 1; i++) { c.lineWidth = ws[i]; c.beginPath(); c.moveTo(pts[i][0], pts[i][1]); c.lineTo(pts[i + 1][0], pts[i + 1][1]); c.stroke(); } };
  leg([[16, -34], [19, -17], [18, -3]], [7, 4]);
  leg([[8, -33], [6, -16], [8, -3]], [6, 3.6]);
  leg([[-22, -40], [-17, -24], [-27, -13], [-25, -2]], [11, 6, 3.6]);
  leg([[-14, -38], [-9, -24], [-14, -13], [-13, -2]], [10, 5.5, 3.4]);
  c.save(); c.translate(-33, -46); c.rotate(-0.3 + Math.sin(t * 2.2) * 0.12); c.beginPath(); c.ellipse(0, -2, 3, 6, 0, 0, 6.283); c.fill(); c.restore();
  const twitch = Math.sin(t * 0.37) > 0.96 ? -0.35 : 0;
  c.save(); c.translate(31, -75); c.rotate(-0.7 + Math.sin(t * 0.9) * 0.05 + twitch); c.beginPath(); c.ellipse(0, -5, 3, 8, 0, 0, 6.283); c.fill(); c.restore();
  c.save(); c.translate(35, -75); c.rotate(0.1 + Math.sin(t * 0.8 + 1) * 0.05); c.beginPath(); c.ellipse(0, -5, 2.6, 7, 0, 0, 6.283); c.fill(); c.restore();
  c.lineWidth = 2.6;
  [[[36, -77], [31, -90], [26, -104], [24, -120]], [[31, -90], [41, -99], [44, -111]], [[27, -102], [15, -107], [11, -118]], [[25, -112], [33, -119], [36, -130]],
    [[39, -77], [41, -92], [47, -106], [52, -121]], [[41, -92], [31, -99], [28, -108]], [[46, -104], [57, -108], [61, -118]]].forEach((p) => {
    c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.stroke();
  });
  c.restore();
}

function shBlossom(c, x, y, r, type, rot) {
  c.save(); c.translate(x, y); c.rotate(rot);
  if (type === 0) { /* daisy */
    for (let i = 0; i < 10; i++) { c.save(); c.rotate((i / 10) * 6.283); c.beginPath(); c.ellipse(0, -r * 0.8, r * 0.26, r * 0.62, 0, 0, 6.283); c.fill(); c.restore(); }
    c.beginPath(); c.arc(0, 0, r * 0.5, 0, 6.283); c.fill();
  } else if (type === 1) { /* tulip */
    c.beginPath(); c.moveTo(-r * 0.7, -r * 0.2); c.quadraticCurveTo(-r * 0.8, r * 0.9, 0, r * 0.95); c.quadraticCurveTo(r * 0.8, r * 0.9, r * 0.7, -r * 0.2);
    c.lineTo(r * 0.35, -r * 1.2); c.lineTo(0, -r * 0.35); c.lineTo(-r * 0.35, -r * 1.2); c.closePath(); c.fill();
  } else if (type === 2) { /* star lily */
    for (let i = 0; i < 6; i++) { c.save(); c.rotate((i / 6) * 6.283); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(r * 0.5, -r * 0.5, 0, -r * 1.3); c.quadraticCurveTo(-r * 0.5, -r * 0.5, 0, 0); c.fill(); c.restore(); }
  } else { c.beginPath(); c.ellipse(0, 0, r * 0.4, r * 0.6, 0, 0, 6.283); c.fill(); }
  c.restore();
}

function shFlowers(c, t, wind) {
  c.beginPath(); c.moveTo(-9, -62); c.bezierCurveTo(-26, -48, -30, -22, -18, -2); c.lineTo(18, -2); c.bezierCurveTo(30, -22, 26, -48, 9, -62); c.closePath(); c.fill();
  c.fillRect(-11, -67, 22, 6);
  const stems = [{ a: -0.75, l: 48, ph: 0, ty: 0 }, { a: -0.4, l: 64, ph: 1, ty: 1 }, { a: -0.1, l: 78, ph: 2.1, ty: 2 }, { a: 0.25, l: 70, ph: 3.2, ty: 0 }, { a: 0.6, l: 56, ph: 4.4, ty: 1 }, { a: 0.9, l: 40, ph: 5.1, ty: 3 }];
  c.lineCap = "round";
  stems.forEach((st) => {
    const sw = Math.sin(t * 1.1 + st.ph) * 4 + wind * 5;
    const p0 = [0, -62], p2 = [Math.sin(st.a) * st.l + sw, -62 - Math.cos(st.a) * st.l], p1 = [Math.sin(st.a) * st.l * 0.15, -62 - Math.cos(st.a) * st.l * 0.6];
    const q = (u) => [(1 - u) * (1 - u) * p0[0] + 2 * (1 - u) * u * p1[0] + u * u * p2[0], (1 - u) * (1 - u) * p0[1] + 2 * (1 - u) * u * p1[1] + u * u * p2[1]];
    c.lineWidth = 2.2; c.beginPath(); c.moveTo(p0[0], p0[1]); c.quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]); c.stroke();
    [0.4, 0.65].forEach((u, i) => {
      const [x, y] = q(u), side = i % 2 ? 1 : -1;
      c.save(); c.translate(x, y); c.rotate(side * 0.9 + st.a * 0.3 + Math.sin(t * 1.4 + st.ph) * 0.08); c.beginPath(); c.ellipse(side * 6, 0, 7, 2.6, 0, 0, 6.283); c.fill(); c.restore();
    });
    shBlossom(c, p2[0], p2[1], 9, st.ty, st.a * 0.6 + sw * 0.03);
  });
  for (let i = 0; i < 6; i++) { /* drifting petals */
    const ph = i * 1.7, y = -150 + ((t * 12 + ph * 40) % 150), x = Math.sin(t * 0.6 + ph) * 40 + (i - 3) * 14;
    c.save(); c.translate(x, y); c.rotate(t * 0.8 + ph); c.beginPath(); c.ellipse(0, 0, 4, 2, 0, 0, 6.283); c.fill(); c.restore();
  }
}

function shDoll(c, ph, amp) {
  /* pedestal (a little music box) */
  c.fillRect(-34, -14, 68, 14); c.beginPath(); c.ellipse(0, -14, 34, 5, 0, 0, 6.283); c.fill();
  const spin = ph * 0.55; let sx = Math.cos(spin); if (Math.abs(sx) < 0.16) sx = 0.16 * (sx < 0 ? -1 : 1);
  c.save(); c.translate(0, -14 - Math.abs(Math.sin(ph * 1.5)) * 3 * amp); c.scale(sx, 1); c.rotate(Math.sin(ph) * 0.05 * amp); c.lineCap = "round"; c.lineJoin = "round";
  const hip = [0, -42];
  c.lineWidth = 4; c.beginPath(); c.moveTo(hip[0], hip[1]); c.lineTo(-1, -3); c.stroke();                 /* standing leg (en pointe) */
  c.beginPath(); c.moveTo(-1, -3); c.lineTo(-0.5, 0); c.stroke();
  const a1 = 1.25 + Math.sin(ph * 1.5) * 0.35 * amp, a2 = 0.1 + Math.sin(ph * 1.5 + 0.8) * 0.3 * amp;   /* raised leg */
  const kn = [hip[0] + Math.sin(a1) * 22, hip[1] + Math.cos(a1) * 22], ft = [kn[0] + Math.sin(a2) * 22, kn[1] + Math.cos(a2) * 22];
  c.lineWidth = 4; c.beginPath(); c.moveTo(hip[0], hip[1]); c.lineTo(kn[0], kn[1]); c.stroke();
  c.lineWidth = 3; c.beginPath(); c.moveTo(kn[0], kn[1]); c.lineTo(ft[0], ft[1]); c.stroke();
  c.beginPath(); c.moveTo(-5, -50);                                                                       /* tutu with wavy hem */
  for (let i = 0; i <= 14; i++) c.lineTo(-26 + (i * 52) / 14, -38 + Math.sin(ph * 2 + i * 1.3) * 2.2 * amp + (i % 2 ? 1.5 : 0));
  c.lineTo(5, -50); c.closePath(); c.fill();
  c.beginPath(); c.ellipse(0, -39, 26, 4, 0, 0, 6.283); c.fill();
  c.lineWidth = 9; c.beginPath(); c.moveTo(0, -50); c.lineTo(0, -76); c.stroke();                         /* torso, neck, head, bun */
  c.lineWidth = 3; c.beginPath(); c.moveTo(0, -76); c.lineTo(0, -82); c.stroke();
  c.beginPath(); c.arc(0, -90, 7.5, 0, 6.283); c.fill(); c.beginPath(); c.arc(-1, -99, 3.5, 0, 6.283); c.fill();
  const arm = (dir, off) => {
    const al = 0.55 + Math.sin(ph * 2 + off) * 0.35 * amp;
    const sh = [0, -74], el = [sh[0] + dir * Math.sin(al) * 14, sh[1] - Math.cos(al) * 14], hn = [el[0] - dir * Math.sin(al - 0.7) * 13, el[1] - Math.cos(al - 0.7) * 13];
    c.lineWidth = 2.8; c.beginPath(); c.moveTo(sh[0], sh[1]); c.lineTo(el[0], el[1]); c.lineTo(hn[0], hn[1]); c.stroke();
  };
  arm(-1, 0); arm(1, 1.3);
  c.restore();
}

/* =========================================================
   Icons
   ========================================================= */
const Ic = ({ children, fill }) => (
  <svg className={fill ? "ic fill" : "ic"} viewBox="0 0 24 24" aria-hidden="true">{children}</svg>
);
const IPlay = () => <Ic fill><path d="M8 5v14l11-7z" /></Ic>;
const IPause = () => <Ic fill><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></Ic>;
const IVol = () => <Ic><path d="M4 10v4h4l5 4V6l-5 4H4z" /><path d="M16.5 9a4 4 0 0 1 0 6M18.8 6.5a7.5 7.5 0 0 1 0 11" /></Ic>;
const IMute = () => <Ic><path d="M4 10v4h4l5 4V6l-5 4H4z" /><path d="M16 9l5 6M21 9l-5 6" /></Ic>;
const IList = () => <Ic><path d="M4 6h16M4 12h16M4 18h10" /></Ic>;
const ISet = () => <Ic><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></Ic>;
const IShare = () => <Ic><path d="M12 15V3M8 7l4-4 4 4M5 12v8h14v-8" /></Ic>;
const IFull = () => <Ic><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></Ic>;
const IFlame = () => <Ic><path d="M12 3c1 3 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .2 1.2.8 2 1.8 2.3C10.5 8.5 11 5.5 12 3z" /></Ic>;
const IBolt = () => <Ic><path d="M13 2L5 14h6l-1 8 8-12h-6z" /></Ic>;

/* =========================================================
   App
   ========================================================= */
export default function App() {
  const roomRef = useRef(null), canvasRef = useRef(null), hostRef = useRef(null);
  const seekRef = useRef(null), tcur = useRef(null), tdur = useRef(null), lyricRef = useRef(null), listRef = useRef(null);
  const [song, setSong] = useState(FILE_SONG);
  const api = useEngine(hostRef, song);
  const [adminOpen, setAdminOpen] = useState(false);
  const adminRef = useRef(false);
  adminRef.current = adminOpen;
  const songStamp = useRef(0);

  const [open, setOpen] = useState(false);
  const [lit, setLit] = useState(false);
  const [line, setLine] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [pop, setPop] = useState(false);
  const [help, setHelp] = useState(false);
  const [idle, setIdle] = useState(false);
  const [hint, setHint] = useState(false);
  const [full, setFull] = useState(false);
  const [toast, setToast] = useState("");
  const [S, setS] = useState(() => ({
    ambient: 0.14, dust: true, grain: true, parallax: true, size: 1,
    rain: 0.55, shadows: 0.85, rainSound: true, thunder: true, vinyl: true, gramophone: true, mic: false,
    ...store.get("settings", {}),
  }));

  const candle = useRef(store.get("candle", null) || { x: 0.85, y: 0.68 });
  const moved = useRef(!!store.get("candle", null));
  const dragging = useRef(false), dragInfo = useRef(null), scrub = useRef(false), lastSeek = useRef(0);
  const settings = useRef(S), openRef = useRef(open);
  settings.current = S; openRef.current = open;
  const idleT = useRef(), toastT = useRef();

  /* scene state shared with the render loop */
  const sfxRef = useRef(null), litRef = useRef(false), matchRef = useRef(null), blowRef = useRef(null), boltReq = useRef(false);
  const micRef = useRef({}), lightP = useRef({}), cvel = useRef({ vx: 0, vy: 0, px: null, py: null });

  useEffect(() => store.set("settings", S), [S]);

  /* ---------- the current song comes from /api/song, checked again so other devices update too ---------- */
  const receiveSong = useCallback((d) => {
    if (!d?.videoId || d.updatedAt <= songStamp.current) return false;
    songStamp.current = d.updatedAt;
    const next = fromServer(d);
    applySong(next); setSong(next); setLine(0);
    return true;
  }, []);
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try { const r = await fetch("/api/song"); if (r.ok) receiveSong(await r.json()); } catch { /* offline: keep playing */ }
    };
    check();
    const every = setInterval(check, 30000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(every); document.removeEventListener("visibilitychange", check); };
  }, [receiveSong]);

  const flash = useCallback((m) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(""), 2200); }, []);
  const poke = useCallback(() => { setIdle(false); clearTimeout(idleT.current); idleT.current = setTimeout(() => setIdle(true), 4000); }, []);
  useEffect(() => { poke(); return () => { clearTimeout(idleT.current); clearTimeout(toastT.current); }; }, [poke]);

  /* ---------- candle actions ---------- */
  const startMatch = () => {
    if (matchRef.current || litRef.current) return;
    matchRef.current = { t0: performance.now() / 1000 };
  };
  const blow = useCallback(() => {
    if (!litRef.current || blowRef.current) return;
    blowRef.current = { t0: performance.now() / 1000, dir: Math.random() < 0.5 ? -1 : 1, out: false };
    sfxRef.current?.blow();
  }, []);
  const light = () => {
    if (!sfxRef.current) sfxRef.current = makeSfx();
    sfxRef.current?.resume();
    setOpen(true); api.play(); poke(); startMatch();
    setHint(true); setTimeout(() => setHint(false), 9000);
  };
  const toggleCandle = () => {
    if (!openRef.current) { light(); return; }
    if (litRef.current) blow(); else startMatch();
  };

  /* ---------- admin pressed Done: play the new song ---------- */
  const songSaved = (d) => {
    receiveSong(d); setAdminOpen(false); flash("Song updated");
    if (!openRef.current) light(); else api.play();
  };

  /* ---------- sound effect levels follow settings ---------- */
  useEffect(() => {
    const f = sfxRef.current; if (!f) return;
    f.rain(S.rainSound ? S.rain : 0);
    f.vinyl(S.vinyl && api.playing ? 0.55 : 0);
  }, [S.rain, S.rainSound, S.vinyl, api.playing, open]);
  useEffect(() => () => { sfxRef.current?.ctx?.close?.(); }, []);

  /* ---------- optional microphone: blow on it to put the candle out ---------- */
  useEffect(() => {
    if (!S.mic) return undefined;
    let dead = false, stream, ctx2;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
        if (dead) { stream.getTracks().forEach((t) => t.stop()); return; }
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx2 = new AC();
        const an = ctx2.createAnalyser(); an.fftSize = 512;
        ctx2.createMediaStreamSource(stream).connect(an);
        micRef.current = { an, buf: new Uint8Array(an.fftSize), lvl: 0, over: 0 };
        flash("Blow on your microphone to put the candle out");
      } catch { flash("Microphone unavailable"); setS((s) => ({ ...s, mic: false })); }
    })();
    return () => { dead = true; micRef.current = {}; stream?.getTracks().forEach((t) => t.stop()); ctx2?.close?.(); };
  }, [S.mic, flash]);

  /* ---------- main render loop: light, flame, match, smoke, shadows, rain, gramophone, lyrics ---------- */
  useEffect(() => {
    const room = roomRef.current, cv = canvasRef.current, cx = cv.getContext("2d");
    const sh = document.createElement("canvas"), sx = sh.getContext("2d");
    const SC = 0.3;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let shownLyrics = null, W = 0, H = 0, dpr = 1, raf, last = performance.now(), lvlS = 0, lastIdx = -2, lastSec = -1, on = 0;
    let dollPh = 0, spinA = 0, spinV = 0, eng = 0, nextNote = 0, nextRing = 0, bolt = null, nextBolt = performance.now() / 1000 + 14;
    const dust = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), ph: Math.random() * 6.28 }));
    const streaks = Array.from({ length: 260 }, (_, i) => ({ x: Math.random(), y: Math.random(), b: i % 3, l: rnd(0.025, 0.06), z: Math.random() }));
    const mkDrop = (init) => ({ x: Math.random(), y: init ? Math.random() : -0.02, r: rnd(1.6, 4.2), v: rnd(0.01, 0.05), pause: rnd(0, 3), trail: 0 });
    const drops = Array.from({ length: 34 }, () => mkDrop(true));
    let smoke = [], sparks = [], notes = [], rings = [];
    const lp = lightP.current, cvl = cvel.current;
    lp.init = false; lp.vx = 0; lp.vy = 0;

    const spawnSmoke = (x, y, n, k) => {
      for (let i = 0; i < n; i++) {
        if (smoke.length > 240) smoke.shift();
        smoke.push({ x: x + rnd(-1.5, 1.5), y, vx: rnd(-6, 6) * k, vy: -rnd(26, 46) * k, age: 0, life: rnd(2.6, 4.6), r0: rnd(1.5, 3) * k, grow: rnd(5, 9) * k, a0: rnd(0.1, 0.2), ph: rnd(0, 6.28) });
      }
    };
    const spawnSparks = (x, y, n, k) => {
      for (let i = 0; i < n; i++) {
        const a = rnd(Math.PI * 0.8, Math.PI * 1.5), v = rnd(120, 320) * k;
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: rnd(0.25, 0.6) });
      }
    };

    const size = () => {
      const r = room.getBoundingClientRect();
      W = r.width; H = r.height; dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      sh.width = Math.max(2, Math.ceil(W * SC)); sh.height = Math.max(2, Math.ceil(H * SC));
      if (!moved.current) candle.current = defaultPos(W, H);
    };
    size();
    const ro = new ResizeObserver(size); ro.observe(room);

    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
      const t = now / 1000, S0 = settings.current, sfx = sfxRef.current, pl = api.playing;
      const nz = reduce ? 0 : flick(t);
      lvlS += (api.getLevel() - lvlS) * Math.min(1, dt * 12);
      const tm = api.getTime(), dur = api.getDuration();

      const c = candle.current, s = clamp(Math.min(W, H) / 760, 0.75, 1.35);
      const bx = c.x * W, by = c.y * H, bh = 92 * s, wickY = by - bh - 6 * s;

      /* candle velocity (drives lean, gutter, light swing) */
      if (cvl.px == null) { cvl.px = bx; cvl.py = by; }
      cvl.vx += (clamp((bx - cvl.px) / dt, -5000, 5000) - cvl.vx) * Math.min(1, dt * 14);
      cvl.vy += (clamp((by - cvl.py) / dt, -5000, 5000) - cvl.vy) * Math.min(1, dt * 14);
      cvl.px = bx; cvl.py = by;
      const speed = Math.hypot(cvl.vx, cvl.vy);

      /* microphone breath */
      const mic = micRef.current; let micL = 0;
      if (mic.an) {
        mic.an.getByteTimeDomainData(mic.buf);
        let sum = 0; for (let i = 0; i < mic.buf.length; i++) { const v = (mic.buf[i] - 128) / 128; sum += v * v; }
        mic.lvl += (Math.sqrt(sum / mic.buf.length) - mic.lvl) * Math.min(1, dt * 20);
        micL = clamp((mic.lvl - 0.03) * 6, 0, 1);
        if (litRef.current && mic.lvl > 0.16) { mic.over += dt; if (mic.over > 0.22) { blow(); mic.over = 0; } } else mic.over = 0;
      }

      /* ---- the match ---- */
      let mp = null; const m = matchRef.current;
      if (m) {
        const mt = t - m.t0;
        mp = matchPose(mt, bx, wickY, s);
        if (!m.a && mt >= 0.5) { m.a = 1; sfx?.scratch(); }
        if (mt >= 0.5 && mt < 0.74 && !reduce) spawnSparks(mp.x, mp.y, 3, s);
        if (!m.b && mt >= 0.72) { m.b = 1; sfx?.flare(); if (!reduce) spawnSparks(mp.x, mp.y, 14, s); }
        if (!m.c && mt >= 2.25) { m.c = 1; litRef.current = true; blowRef.current = null; setLit(true); sfx?.flare(); }
        if (mt > 3.2 && mp.ember > 0.08 && Math.random() < dt * 40 * mp.ember) spawnSmoke(mp.x, mp.y, 1, s * 0.6);
        if (mt > 5.4) matchRef.current = null;
      }

      /* ---- blowing out ---- */
      const bw = blowRef.current; let blowLean = 0, ember = 0, squash = 0;
      if (bw) {
        const bt = t - bw.t0;
        blowLean = bt < 0.6 ? bw.dir * 9 * eo(bt / 0.2) : 0;
        squash = clamp((bt - 0.12) / 0.2, 0, 1) * 0.9;
        if (!bw.out && bt >= 0.2) { bw.out = true; litRef.current = false; setLit(false); spawnSmoke(bx, wickY, 7, s); sfx?.hiss(); }
        if (bw.out) {
          ember = Math.exp(-(bt - 0.2) / 1.9);
          if (bt < 5 && Math.random() < dt * 54 * Math.exp(-(bt - 0.2) / 1.5)) spawnSmoke(bx, wickY, 1, s);
        }
        if (bt > 9) blowRef.current = null;
      }

      /* ---- light intensity ---- */
      const isLit = litRef.current;
      on += ((isLit ? 1 : 0) - on) * Math.min(1, dt * (isLit ? 0.9 : bw ? 6 : 3.2));
      const gut = clamp(speed / 2600, 0, 0.6);
      const Ic = on * clamp(0.84 + 0.16 * nz + lvlS * 0.5, 0, 1.15) * (1 - gut * 0.5);
      const mI = mp ? clamp(mp.f * 0.72, 0, 1.05) : 0;
      const Iu = Math.max(Ic, mI);

      /* ---- thunder and lightning ---- */
      if (boltReq.current || (S0.thunder && S0.rain > 0.15 && !reduce && openRef.current && t >= nextBolt)) {
        boltReq.current = false; bolt = { t0: t }; nextBolt = t + rnd(16, 38); sfx?.thunder(rnd(0.5, 2.2));
      }
      let fl = 0;
      if (bolt) {
        const q = t - bolt.t0;
        fl = Math.max(Math.exp(-q * 9), q > 0.14 ? 0.7 * Math.exp(-(q - 0.14) * 10) : 0, q > 0.34 ? 0.9 * Math.exp(-(q - 0.34) * 7) : 0);
        if (q > 2) bolt = null;
      }

      /* ---- the light is a pendulum: it follows the flame on a spring, so dragging the candle makes it swing ---- */
      const tgt = mp && mI > Ic * 0.95 ? { x: mp.x, y: mp.y - 16 * s * Math.min(1, mp.f) } : { x: bx, y: by - bh - 28 * s };
      if (!lp.init) { lp.x = tgt.x; lp.y = tgt.y; lp.init = true; }
      const kS = reduce ? 200 : 70, dS = reduce ? 28 : 7.5;
      lp.vx += ((tgt.x - lp.x) * kS - lp.vx * dS) * dt; lp.vy += ((tgt.y - lp.y) * kS - lp.vy * dS) * dt;
      lp.x += lp.vx * dt; lp.y += lp.vy * dt;
      const L = { x: lp.x + nz * 3, y: lp.y + Math.sin(t * 9) * 1.5 * (reduce ? 0 : 1) };

      const Ir = clamp(Iu, 0, 1.15);
      const R = Math.max(W, H) * (0.55 + 0.35 * clamp(Iu, 0, 1)) * (0.94 + 0.08 * nz);
      const a2 = clamp(1 - S0.ambient * Ir - fl * 0.5, 0, 1), a0 = clamp(1 - Iu * 1.05 - fl * 0.7, 0, 1), a1 = a2 + (a0 - a2) * 0.38;
      const st = room.style;
      st.setProperty("--lx", `${L.x}px`); st.setProperty("--ly", `${L.y}px`); st.setProperty("--lr", `${R}px`);
      st.setProperty("--a0", a0.toFixed(3)); st.setProperty("--a1", a1.toFixed(3)); st.setProperty("--a2", a2.toFixed(3));
      st.setProperty("--wi", Iu.toFixed(3)); st.setProperty("--fl", fl.toFixed(3));

      /* ---------------- canvas ---------------- */
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx.clearRect(0, 0, W, H);

      /* shadow play: silhouettes projected from the real light position */
      if (S0.shadows > 0 && Iu > 0.03) {
        dollPh += dt * (pl ? 1.4 + lvlS * 5 : 0.15);
        const dollAmp = pl ? 1 : 0.25, wind = Math.sin(t * 0.5) * 0.5 + S0.rain * 0.5;
        const Lt = layoutAnchors(W, H);
        sx.setTransform(1, 0, 0, 1, 0, 0); sx.clearRect(0, 0, sh.width, sh.height);
        sx.fillStyle = "#000"; sx.strokeStyle = "#000"; sx.lineCap = "round"; sx.lineJoin = "round"; sx.filter = "blur(1.6px)";
        const put = (o, k, unit, fn) => {
          const ax = o.x * W, ay = o.y * H, dx = ax - L.x, dy = ay - L.y;
          const near = clamp(1 - Math.hypot(dx, dy) / (Math.max(W, H) * 0.9), 0, 1);
          sx.setTransform(SC, 0, 0, SC, 0, 0);
          sx.translate(ax + dx * k, ay + dy * k * 0.5);
          sx.transform(1, 0, -clamp(dx / (H * 1.4), -0.45, 0.45), 1, 0, 0);
          const sc2 = (o.h / unit) * (1 + 0.45 * near); sx.scale(sc2, sc2);
          fn();
        };
        put(Lt.deer, 0.3, 130, () => shDeer(sx, t));
        put(Lt.flower, 0.45, 150, () => shFlowers(sx, t, wind));
        put(Lt.doll, 0.4, 114, () => shDoll(sx, dollPh, dollAmp));
        cx.save(); cx.globalAlpha = clamp(S0.shadows * 0.62 * Iu, 0, 0.7); cx.imageSmoothingEnabled = true; cx.drawImage(sh, 0, 0, W, H); cx.restore();
      } else dollPh += dt * 0.15;

      /* rain falling through the air, lit by the candle */
      const nR = Math.round(streaks.length * clamp(S0.rain, 0, 1));
      if (nR > 0) {
        const windR = 0.1 + Math.sin(t * 0.2) * 0.04;
        for (let i = 0; i < nR; i++) {
          const p = streaks[i], v = 0.9 + 1.4 * (0.35 + p.b * 0.3);
          p.y += dt * v; p.x += dt * windR * v * 0.3;
          if (p.y > 1.05) { p.y = -0.05; p.x = Math.random(); }
          if (p.x > 1.02) p.x = -0.02;
        }
        cx.save(); cx.globalCompositeOperation = "lighter"; cx.lineCap = "round";
        for (let b = 0; b < 3; b++) {
          const al = 0.14 + 0.12 * b, g = cx.createRadialGradient(L.x, L.y, 0, L.x, L.y, R * 0.95);
          g.addColorStop(0, `rgba(255,205,150,${clamp(al * (0.4 + Iu * 1.3), 0, 1).toFixed(3)})`);
          g.addColorStop(0.5, `rgba(210,200,190,${clamp(al * 0.4 * (0.5 + Iu), 0, 1).toFixed(3)})`);
          g.addColorStop(1, `rgba(150,175,215,${clamp(0.05 + 0.04 * b + fl * 0.3, 0, 1).toFixed(3)})`);
          cx.strokeStyle = g; cx.lineWidth = 0.6 + b * 0.5; cx.beginPath();
          for (let i = 0; i < nR; i++) {
            const p = streaks[i]; if (p.b !== b) continue;
            const x = p.x * W, y = p.y * H, len = p.l * H * (0.8 + b * 0.5);
            cx.moveTo(x, y); cx.lineTo(x - windR * len * 0.6, y - len);
          }
          cx.stroke();
        }
        cx.restore();

        /* drops sliding down the window glass: dark refraction shadow + a bright speck facing the flame */
        const nD = Math.round(drops.length * clamp(S0.rain, 0, 1));
        for (let i = 0; i < nD; i++) {
          const d = drops[i];
          if (d.pause > 0) d.pause -= dt;
          else { d.y += d.v * dt * (0.6 + 0.4 * Math.sin(t * 3 + d.x * 20) ** 2); d.trail = Math.min(0.2, d.trail + d.v * dt * 0.9); if (Math.random() < dt * 0.5) d.pause = rnd(0.4, 2.2); }
          d.trail *= 1 - dt * 0.25;
          if (d.y > 1.03) Object.assign(d, mkDrop(false));
          const x = d.x * W, y = d.y * H, dd = Math.hypot(x - L.x, y - L.y), f = clamp(1 - dd / R, 0, 1) * clamp(Iu * 1.2, 0, 1) + fl * 0.5;
          cx.fillStyle = `rgba(0,0,0,${(0.25 * f + 0.04).toFixed(3)})`;
          cx.beginPath(); cx.ellipse(x + (x - L.x) * 0.05, y + (y - L.y) * 0.05 + 4, d.r * 1.6, d.r * 2.1, 0, 0, 6.283); cx.fill();
          cx.strokeStyle = `rgba(180,200,230,${(0.04 + 0.12 * f).toFixed(3)})`; cx.lineWidth = d.r * 0.5;
          cx.beginPath(); cx.moveTo(x, y - d.trail * H); cx.lineTo(x, y); cx.stroke();
          cx.fillStyle = `rgba(150,175,210,${(0.08 + 0.1 * f).toFixed(3)})`;
          cx.beginPath(); cx.ellipse(x, y, d.r, d.r * 1.4, 0, 0, 6.283); cx.fill();
          if (f > 0.02) {
            const ox = ((L.x - x) / (dd || 1)) * d.r * 0.45, oy = ((L.y - y) / (dd || 1)) * d.r * 0.45;
            cx.save(); cx.globalCompositeOperation = "lighter"; cx.fillStyle = `rgba(255,215,160,${clamp(0.8 * f, 0, 1).toFixed(3)})`;
            cx.beginPath(); cx.arc(x + ox, y + oy, Math.max(0.8, d.r * 0.3), 0, 6.283); cx.fill(); cx.restore();
          }
        }
      }

      /* gramophone */
      if (S0.gramophone) {
        const gsc = clamp(Math.min(W, H) / 820, 0.55, 1.15), gX = Math.max(0.12 * W, 185 * gsc), gY = (W < H * 0.9 ? 0.8 : 0.86) * H;
        spinV += ((pl ? 3.49 : 0) - spinV) * Math.min(1, dt * (pl ? 1.5 : 0.7)); spinA += spinV * dt;
        eng += ((pl ? 1 : 0) - eng) * Math.min(1, dt * 0.9);
        const prog = dur ? clamp(tm / dur, 0, 1) : 0;
        const gd = Math.hypot(gX - L.x, gY - 110 * gsc - L.y);
        const lf = clamp(0.06 + 0.94 * clamp(1 - gd / (R * 0.95), 0, 1) * clamp(Iu * 1.1, 0, 1) + fl * 0.35, 0, 1);
        drawGramophone(cx, gX, gY, gsc, t, spinA, prog, eng, lvlS, lf, L, Iu);
        const mx = gX + HB.x * gsc, my = gY + HB.y * gsc, ang0 = Math.atan2(HD.y, HD.x);
        if (pl && t >= nextRing) { rings.push({ x: mx, y: my, age: 0 }); nextRing = t + clamp(0.55 - lvlS * 0.5, 0.22, 0.6); }
        if (pl && t >= nextNote) { notes.push({ x: mx + rnd(-20, 20) * gsc, y: my + rnd(-10, 10) * gsc, vx: rnd(-30, -6) * gsc, age: 0, life: 3.5, sz: rnd(9, 14) * gsc, dbl: Math.random() < 0.4 }); nextNote = t + rnd(0.5, 1.1); }
        cx.save(); cx.globalCompositeOperation = "lighter"; cx.lineWidth = 1.6; cx.lineCap = "round";
        rings = rings.filter((r) => (r.age += dt) < 1.5);
        for (const r of rings) {
          cx.strokeStyle = `rgba(255,210,150,${clamp(0.32 * (1 - r.age / 1.5) * lf * (0.4 + Iu), 0, 1).toFixed(3)})`;
          cx.beginPath(); cx.arc(r.x, r.y, 40 * gsc + r.age * 95 * gsc, ang0 - 0.7, ang0 + 0.7); cx.stroke();
        }
        notes = notes.filter((n) => (n.age += dt) < n.life);
        for (const n of notes) {
          n.y -= 40 * dt; n.x += (n.vx + Math.sin(n.age * 3) * 18) * dt;
          drawNote(cx, n.x, n.y, n.sz, clamp(Math.sin((n.age / n.life) * Math.PI) * 0.8 * (0.3 + 0.7 * lf), 0, 1), n.dbl);
        }
        cx.restore();
      }

      /* dust in the light */
      if (S0.dust && Iu > 0.02) {
        cx.save(); cx.globalCompositeOperation = "lighter";
        for (const p of dust) {
          if (!reduce) { p.y -= dt * (0.004 + 0.01 * p.z); p.x += Math.sin(t * 0.3 + p.ph) * dt * 0.004; if (p.y < -0.02) p.y = 1.02; if (p.x < 0) p.x = 1; if (p.x > 1) p.x = 0; }
          const x = p.x * W, y = p.y * H, d = Math.hypot(x - L.x, y - L.y) / R;
          let b = Math.max(0, 1 - d); b = b * b * Iu * (0.4 + 0.6 * Math.sin(t * 1.7 + p.ph) ** 2);
          if (b < 0.02) continue;
          cx.fillStyle = `rgba(255,205,140,${(b * 0.9).toFixed(3)})`;
          cx.beginPath(); cx.arc(x, y, 0.6 + p.z * 1.5, 0, 6.283); cx.fill();
        }
        cx.restore();
      }

      /* the candle itself: leans against its own motion, shrinks and gutters when moved fast */
      const lean = clamp(-cvl.vx * 0.006, -7, 7) + blowLean + micL * 5;
      squash += clamp(Math.abs(cvl.vy) / 4000, 0, 0.25) + gut * 0.35 + micL * 0.2;
      drawCandle(cx, bx, by, s, t, on, Ic, lvlS, nz, { lean, squash: clamp(squash, 0, 0.95), ember });

      if (mp) drawMatch(cx, mp, s, t, nz);

      /* sparks from the striker */
      if (sparks.length) {
        cx.save(); cx.globalCompositeOperation = "lighter"; cx.lineCap = "round"; cx.lineWidth = 1.4;
        sparks = sparks.filter((p) => (p.age += dt) < p.life);
        for (const p of sparks) {
          p.vy += 500 * s * dt; p.x += p.vx * dt; p.y += p.vy * dt;
          cx.strokeStyle = `rgba(255,${(180 + 60 * (1 - p.age / p.life)) | 0},90,${(1 - p.age / p.life).toFixed(3)})`;
          cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); cx.stroke();
        }
        cx.restore();
      }

      /* smoke: curling wisps, only visible where light touches them */
      if (smoke.length) {
        cx.save();
        smoke = smoke.filter((p) => (p.age += dt) < p.life);
        for (const p of smoke) {
          p.vy *= 1 - dt * 0.12;
          const u = p.age / p.life, curl = Math.sin(p.y * 0.05 + p.ph + t * 1.6) * (14 + 20 * u) * s;
          p.x += (p.vx + curl - cvl.vx * 0.01) * dt; p.y += p.vy * dt;
          const a = p.a0 * Math.min(1, p.age / 0.25) * (1 - u) * (1 - u);
          const lf = clamp(1 - Math.hypot(p.x - L.x, p.y - L.y) / (R * 0.85), 0, 1);
          const vis = 0.12 + 0.9 * lf * Iu + 0.25 * ember * clamp(1 - Math.hypot(p.x - bx, p.y - wickY) / (120 * s), 0, 1) + fl * 0.4;
          const al = a * vis; if (al < 0.004) continue;
          const rad = p.r0 + p.age * p.grow;
          const g = cx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
          g.addColorStop(0, `rgba(${(215 + 40 * lf) | 0},${(205 + 5 * lf) | 0},${(195 - 20 * lf) | 0},${clamp(al, 0, 1).toFixed(3)})`);
          g.addColorStop(1, "rgba(200,190,180,0)");
          cx.fillStyle = g; cx.fillRect(p.x - rad, p.y - rad, rad * 2, rad * 2);
        }
        cx.restore();
      }

      /* seek bar + time (no re-render) */
      if (!scrub.current && seekRef.current) {
        const sk = seekRef.current;
        sk.max = dur || 100; sk.value = tm;
        sk.style.setProperty("--pct", dur ? `${(tm / dur) * 100}%` : "0%");
        tcur.current.textContent = fmt(tm); tdur.current.textContent = fmt(dur);
      }

      /* lyrics sync + word-by-word fill */
      const idx = Math.max(0, lineAt(tm));
      if (idx !== lastIdx || shownLyrics !== LYRICS) { shownLyrics = LYRICS; lastIdx = idx; setLine(idx); }
      const ln = LYRICS[idx];
      if (ln && lyricRef.current) {
        const nx = LYRICS[idx + 1], end = nx ? nx.time : ln.time + 5;
        const p = tm < ln.time ? 0 : clamp((tm - ln.time) / Math.max(0.6, end - ln.time - 0.35), 0, 1);
        lyricRef.current.style.setProperty("--p", p.toFixed(3));
      }

      /* lock-screen position */
      const sec = Math.floor(t);
      if (sec !== lastSec && api.playing && dur && "mediaSession" in navigator) {
        lastSec = sec;
        try { navigator.mediaSession.setPositionState({ duration: dur, position: clamp(tm, 0, dur), playbackRate: 1 }); } catch { /* unsupported */ }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [api, blow]);

  /* ---------- Media Session (lock screen / headset keys) ---------- */
  useEffect(() => {
    if (!("mediaSession" in navigator)) return undefined;
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: META.title || "", artist: META.artist || "",
        artwork: ladyImage ? [{ src: ladyImage, sizes: "512x512" }] : [],
      });
      const h = {
        play: () => api.play(), pause: () => api.pause(),
        seekbackward: () => api.seek(api.getTime() - 10), seekforward: () => api.seek(api.getTime() + 10),
        seekto: (d) => api.seek(d.seekTime),
      };
      Object.entries(h).forEach(([k, fn]) => { try { navigator.mediaSession.setActionHandler(k, fn); } catch { /* not supported */ } });
    } catch { /* ignore */ }
    return undefined;
  }, [api, song]);
  useEffect(() => { if ("mediaSession" in navigator) navigator.mediaSession.playbackState = api.playing ? "playing" : "paused"; }, [api.playing]);

  /* ---------- keep the screen awake while playing ---------- */
  useEffect(() => {
    if (!api.playing || !navigator.wakeLock) return undefined;
    let lock, dead = false;
    const get = async () => { try { lock = await navigator.wakeLock.request("screen"); if (dead) lock.release(); } catch { /* denied */ } };
    const vis = () => { if (document.visibilityState === "visible") get(); };
    get(); document.addEventListener("visibilitychange", vis);
    return () => { dead = true; document.removeEventListener("visibilitychange", vis); lock?.release?.().catch(() => {}); };
  }, [api.playing]);

  useEffect(() => {
    const base = META.title ? `${META.title}${META.artist ? " - " + META.artist : ""}` : "Candlelight";
    document.title = api.playing ? `Now playing: ${base}` : base;
  }, [api.playing, song]);

  /* ---------- parallax: pointer + device tilt ---------- */
  useEffect(() => {
    if (!S.parallax || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      roomRef.current?.style.setProperty("--px", 0); roomRef.current?.style.setProperty("--py", 0);
      return undefined;
    }
    const tilt = (e) => {
      if (e.gamma == null) return;
      roomRef.current?.style.setProperty("--px", clamp(e.gamma / 30, -1, 1).toFixed(3));
      roomRef.current?.style.setProperty("--py", clamp((e.beta - 45) / 30, -1, 1).toFixed(3));
    };
    window.addEventListener("deviceorientation", tilt);
    return () => window.removeEventListener("deviceorientation", tilt);
  }, [S.parallax]);

  const onMove = (e) => {
    poke();
    if (S.parallax && e.pointerType === "mouse") {
      const st = roomRef.current.style;
      st.setProperty("--px", ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
      st.setProperty("--py", ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
    }
  };

  /* ---------- fullscreen ---------- */
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  const toggleFull = () => {
    if (!document.fullscreenEnabled) return;
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const k = (e) => {
      if (adminRef.current || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (tag === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      let used = true;
      if (key === " " || key === "k") { if (!openRef.current) light(); else api.toggle(); }
      else if (key === "ArrowLeft") api.seek(api.getTime() - 5);
      else if (key === "ArrowRight") api.seek(api.getTime() + 5);
      else if (key === "ArrowUp") api.setVolume(clamp(api.volume + 0.05, 0, 1));
      else if (key === "ArrowDown") api.setVolume(clamp(api.volume - 0.05, 0, 1));
      else if (key === "m") api.toggleMute();
      else if (key === "l") setDrawer((d) => !d);
      else if (key === "f") toggleFull();
      else if (key === "s") setPop((p) => !p);
      else if (key === "c") toggleCandle();
      else if (key === "t") boltReq.current = true;
      else if (key === "?" || key === "h") setHelp((h) => !h);
      else if (key === "Escape") { setHelp(false); setPop(false); setDrawer(false); }
      else used = false;
      if (used) { e.preventDefault(); poke(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, poke]);

  /* ---------- candle dragging (a quick tap blows it out or relights it) ---------- */
  const dragStart = (e) => {
    dragging.current = true; dragInfo.current = { x: e.clientX, y: e.clientY, t: performance.now(), d: 0 };
    e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault();
  };
  const dragMove = (e) => {
    if (!dragging.current) return;
    const di = dragInfo.current; di.d = Math.max(di.d, Math.hypot(e.clientX - di.x, e.clientY - di.y));
    const r = roomRef.current.getBoundingClientRect();
    candle.current = { x: clamp((e.clientX - r.left) / r.width, 0.06, 0.94), y: clamp((e.clientY - r.top + 50) / r.height, 0.2, 0.92) };
    moved.current = true;
  };
  const dragEnd = (e) => {
    if (!dragging.current) return;
    dragging.current = false;
    const di = dragInfo.current;
    if (e.type !== "pointercancel" && di && di.d < 6 && performance.now() - di.t < 400) toggleCandle();
    else store.set("candle", candle.current);
  };
  const handleKey = (e) => {
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); toggleCandle(); return; }
    const d = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    candle.current = { x: clamp(candle.current.x + d[0], 0.06, 0.94), y: clamp(candle.current.y + d[1], 0.2, 0.92) };
    moved.current = true; store.set("candle", candle.current);
  };
  const resetCandle = () => {
    const r = roomRef.current.getBoundingClientRect();
    moved.current = false; store.set("candle", null); candle.current = defaultPos(r.width, r.height);
  };
  const handlePos = useRef(null);
  useEffect(() => {
    let raf;
    const place = () => {
      raf = requestAnimationFrame(place);
      const r = roomRef.current; if (!r || !handlePos.current) return;
      const w = r.clientWidth, h = r.clientHeight;
      handlePos.current.style.transform = `translate(${candle.current.x * w - 36}px, ${candle.current.y * h - 150}px)`;
    };
    raf = requestAnimationFrame(place);
    return () => cancelAnimationFrame(raf);
  }, []);

  /* ---------- lyrics list ---------- */
  useEffect(() => {
    if (!drawer) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    listRef.current?.querySelector(".on")?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  }, [line, drawer]);

  const jump = (i) => { api.seek(LYRICS[i].time); if (!api.playing) api.play(); };
  const copyLyrics = async () => {
    try { await navigator.clipboard.writeText(LYRICS.map((l) => l.text).join("\n")); flash("Lyrics copied"); } catch { flash("Could not copy"); }
  };
  const share = async () => {
    const data = { title: META.title, text: `${META.title || ""}${META.artist ? " - " + META.artist : ""}`, url: window.location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(window.location.href); flash("Link copied"); }
    } catch { /* cancelled */ }
  };

  const onSeekInput = (e) => {
    scrub.current = true;
    const v = +e.target.value, dur = api.getDuration();
    tcur.current.textContent = fmt(v);
    e.target.style.setProperty("--pct", dur ? `${(v / dur) * 100}%` : "0%");
    const n = performance.now();
    if (n - lastSeek.current > 200) { lastSeek.current = n; api.seek(v); }
  };
  const commitSeek = () => { if (scrub.current) { api.seek(+seekRef.current.value); scrub.current = false; } };

  const words = (LYRICS[line]?.text || "").split(/\s+/).filter(Boolean);
  const hiding = idle && api.playing && !drawer && !pop && !help && open;
  const set = (k) => (e) => setS({ ...S, [k]: e.target.type === "checkbox" ? e.target.checked : +e.target.value });

  return (
    <div
      ref={roomRef}
      className={`room${open ? " open" : ""}${api.playing ? " playing" : ""}${hiding ? " idle" : ""}${S.grain ? "" : " nograin"}`}
      onPointerMove={onMove}
      onPointerDown={poke}
    >
      <style>{css}</style>

      <div className="stage"><div className="breathe"><Lady /></div></div>
      <div className="layer dark" aria-hidden="true" />
      <div className="layer warm" aria-hidden="true" />
      <canvas ref={canvasRef} className="layer fx" aria-hidden="true" />
      <div className="layer flashl" aria-hidden="true" />
      <div className="layer vig" aria-hidden="true" />
      <div className="layer grain" aria-hidden="true" />
      <div ref={hostRef} className="audio-only" aria-hidden="true" />

      <button
        ref={handlePos}
        className="handle"
        aria-label="Candle. Drag, or use arrow keys, to move the light. Tap to blow it out or relight it"
        onPointerDown={dragStart} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd}
        onKeyDown={handleKey}
      />

      <nav className="nav">
        <div className="brand">
          <h1>{META.title || "Candlelight"}</h1>
          <p>{META.artist}</p>
        </div>
        <button className="chip" onClick={() => setAdminOpen(true)}>Admin</button>
      </nav>

      {adminOpen && <Admin song={song} onClose={() => setAdminOpen(false)} onSaved={songSaved} />}

      <div className="lyrics" style={{ "--ls": S.size }}>
        {LYRICS.length ? (
          <>
            <p className="side">{LYRICS[line - 1]?.text}</p>
            <div className="curwrap" key={line}>
              <p className="cur" ref={lyricRef} style={{ "--n": words.length }} aria-live="off">
                {words.map((w, i) => <span key={i} className="w" style={{ "--i": i }}>{w}{" "}</span>)}
              </p>
            </div>
            <p className="side">{LYRICS[line + 1]?.text}</p>
          </>
        ) : (
          <p className="side">No lyrics for this song yet.</p>
        )}
      </div>

      <p role="status" className="status">
        {api.error || (open && !api.ready ? "Loading the song..." : hint ? "Drag the candle to swing the light. Tap it to blow it out" : "")}
      </p>

      {/* ---- panels ---- */}
      <aside className={`drawer${drawer ? " show" : ""}`} aria-label="Lyrics">
        <div className="dh">
          <h2>Lyrics</h2>
          <span className="sp" />
          <button className="chip" onClick={copyLyrics}>Copy</button>
          <button className="chip" onClick={() => setDrawer(false)}>Close</button>
        </div>
        <ol ref={listRef}>
          {LYRICS.map((l, i) => (
            <li key={i}>
              <button className={i === line ? "on" : ""} onClick={() => jump(i)} tabIndex={drawer ? 0 : -1}>
                <time>{fmt(l.time)}</time><span>{l.text}</span>
              </button>
            </li>
          ))}
        </ol>
      </aside>

      <div className={`pop${pop ? " show" : ""}`} role="dialog" aria-label="Room settings">
        <label>Room light<input type="range" min="0" max="0.45" step="0.01" value={S.ambient} onChange={set("ambient")} /></label>
        <label>Lyric size<input type="range" min="0.8" max="1.5" step="0.05" value={S.size} onChange={set("size")} /></label>
        <label>Rain<input type="range" min="0" max="1" step="0.05" value={S.rain} onChange={set("rain")} /></label>
        <label>Shadow play<input type="range" min="0" max="1" step="0.05" value={S.shadows} onChange={set("shadows")} /></label>
        <label className="row"><input type="checkbox" checked={S.gramophone} onChange={set("gramophone")} />Gramophone</label>
        <label className="row"><input type="checkbox" checked={S.rainSound} onChange={set("rainSound")} />Rain sound</label>
        <label className="row"><input type="checkbox" checked={S.thunder} onChange={set("thunder")} />Thunder and lightning</label>
        <label className="row"><input type="checkbox" checked={S.vinyl} onChange={set("vinyl")} />Vinyl crackle</label>
        <label className="row"><input type="checkbox" checked={S.dust} onChange={set("dust")} />Dust in the light</label>
        <label className="row"><input type="checkbox" checked={S.grain} onChange={set("grain")} />Film grain</label>
        <label className="row"><input type="checkbox" checked={S.parallax} onChange={set("parallax")} />Depth movement</label>
        <label className="row"><input type="checkbox" checked={S.mic} onChange={set("mic")} />Blow on the mic to put it out</label>
        <button className="chip" onClick={resetCandle}>Reset candle position</button>
      </div>

      <div className={`modal${help ? " show" : ""}`} onClick={() => setHelp(false)}>
        <div className="card" onClick={(e) => e.stopPropagation()}>
          <h2>Keyboard shortcuts</h2>
          <dl>
            <dt>Space / K</dt><dd>Play or pause</dd>
            <dt>C</dt><dd>Blow out / strike a match</dd>
            <dt>T</dt><dd>Call a lightning strike</dd>
            <dt>Left / Right</dt><dd>Back or forward 5 seconds</dd>
            <dt>Up / Down</dt><dd>Volume</dd>
            <dt>M</dt><dd>Mute</dd>
            <dt>L</dt><dd>Lyrics list</dd>
            <dt>S</dt><dd>Room settings</dd>
            <dt>F</dt><dd>Fullscreen</dd>
            <dt>Esc</dt><dd>Close panels</dd>
          </dl>
          <button className="chip" onClick={() => setHelp(false)}>Close</button>
        </div>
      </div>

      {/* ---- dock ---- */}
      <div className="dock">
        <div className="bar">
          <div className="seekrow">
            <span ref={tcur}>0:00</span>
            <input
              ref={seekRef} type="range" min="0" max="100" step="0.1" defaultValue="0" aria-label="Seek"
              onInput={onSeekInput} onPointerUp={commitSeek} onKeyUp={commitSeek} onBlur={commitSeek}
            />
            <span ref={tdur}>0:00</span>
          </div>
          <div className="btns">
            <button className="pp" onClick={api.toggle} aria-label={api.playing ? "Pause" : "Play"}>{api.playing ? <IPause /> : <IPlay />}</button>
            <div className="vol">
              <button onClick={api.toggleMute} aria-label={api.muted ? "Unmute" : "Mute"}>{api.muted || api.volume === 0 ? <IMute /> : <IVol />}</button>
              <input type="range" min="0" max="1" step="0.01" value={api.muted ? 0 : api.volume} onChange={(e) => api.setVolume(+e.target.value)} aria-label="Volume" />
            </div>
            <span className="sp" />
            <button onClick={toggleCandle} aria-label={lit ? "Blow out the candle" : "Strike a match and light the candle"} aria-pressed={lit}><IFlame /></button>
            <button onClick={() => { boltReq.current = true; }} aria-label="Lightning"><IBolt /></button>
            <button onClick={() => setDrawer((d) => !d)} aria-label="Lyrics list" aria-pressed={drawer}><IList /></button>
            <button onClick={() => setPop((p) => !p)} aria-label="Room settings" aria-pressed={pop}><ISet /></button>
            <button onClick={share} aria-label="Share"><IShare /></button>
            {typeof document !== "undefined" && document.fullscreenEnabled && (
              <button onClick={toggleFull} aria-label={full ? "Exit fullscreen" : "Fullscreen"}><IFull /></button>
            )}
            <button className="q" onClick={() => setHelp(true)} aria-label="Keyboard shortcuts">?</button>
          </div>
        </div>
      </div>

      <div className={`toast${toast ? " show" : ""}`} role="status">{toast}</div>

      <button className="gate" onClick={light} aria-label="Strike a match, light the candle and start the music" tabIndex={open ? -1 : 0}>
        <span className="spark" aria-hidden="true" />
        <span className="gt">Strike a match</span>
        <small>Best in a dark room, with headphones</small>
      </button>
    </div>
  );
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;1,500;1,600&family=Inter:wght@400;500&display=swap');
html,body,#root{height:100%}
body{margin:0;background:#050302;overscroll-behavior:none}
*{-webkit-tap-highlight-color:transparent}
.room{--lx:80%;--ly:60%;--lr:900px;--a0:1;--a1:1;--a2:1;--wi:0;--fl:0;--px:0;--py:0;
  position:fixed;inset:0;overflow:hidden;background:#050302;color:#f3e3c8;font-family:'Inter',system-ui,sans-serif;
  user-select:none;-webkit-user-select:none;touch-action:manipulation}
.room.idle{cursor:none}
.layer{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
button{font:inherit;color:inherit}
button:focus-visible,input:focus-visible{outline:2px solid #ffb86b;outline-offset:2px}

/* photo: graded, slow handheld breathing, parallax */
.stage{position:absolute;inset:-3%;transform:translate3d(calc(var(--px)*-12px),calc(var(--py)*-9px),0);transition:transform .8s cubic-bezier(.2,.7,.2,1)}
.breathe{position:absolute;inset:0;animation:breathe 24s ease-in-out infinite alternate}
@keyframes breathe{from{transform:scale(1)}to{transform:scale(1.045) translate(-.4%,.3%)}}
.media{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 30%;filter:contrast(1.1) saturate(.86) brightness(.96) sepia(.1)}
.missing{position:absolute;top:30%;width:100%;margin:0;text-align:center;opacity:.6;font-size:.95rem}

/* the dark room: everything outside the candle's reach falls away */
.dark{background:radial-gradient(circle at var(--lx) var(--ly),rgb(5 3 2/var(--a0)) 0,rgb(5 3 2/var(--a1)) calc(var(--lr)*.5),rgb(5 3 2/var(--a2)) var(--lr))}
.warm{mix-blend-mode:screen;background:radial-gradient(circle at var(--lx) var(--ly),rgb(255 140 50/calc(var(--wi)*.3)) 0,rgb(255 100 25/calc(var(--wi)*.1)) calc(var(--lr)*.4),transparent calc(var(--lr)*.8))}
.fx{width:100%;height:100%}
.flashl{mix-blend-mode:screen;background:rgb(170 195 255/calc(var(--fl)*.32))}
.vig{background:radial-gradient(ellipse at 50% 45%,transparent 40%,rgba(0,0,0,.7) 100%)}
.grain{inset:-50%;width:200%;height:200%;opacity:.1;mix-blend-mode:overlay;animation:grain .9s steps(6) infinite;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}
.nograin .grain{display:none}
@keyframes grain{0%{transform:translate(0,0)}20%{transform:translate(-4%,3%)}40%{transform:translate(3%,-5%)}60%{transform:translate(-6%,-2%)}80%{transform:translate(5%,4%)}100%{transform:translate(0,0)}}
.audio-only{position:fixed;left:-9999px;top:0;width:200px;height:200px;overflow:hidden}

/* candle drag handle (invisible, sits over the candle) */
.handle{position:absolute;left:0;top:0;width:72px;height:170px;border:0;background:none;padding:0;cursor:grab;touch-action:none;z-index:3;border-radius:12px}
.handle:active{cursor:grabbing}

/* type */
.nav{position:absolute;top:0;left:0;right:0;z-index:11;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:calc(12px + env(safe-area-inset-top)) 20px 14px;background:linear-gradient(rgba(5,3,2,.85),transparent);text-shadow:0 2px 12px #000;transition:opacity 1s ease}
.brand{min-width:0}
.brand h1,.brand p{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
h1{margin:0;font:500 clamp(1.1rem,2.6vw,1.6rem)/1.2 'Cormorant Garamond',Georgia,serif;letter-spacing:.06em}
.brand p{margin:2px 0 0;font-size:.8rem;color:#e0b982;letter-spacing:.02em}

.admin{position:absolute;inset:0;z-index:12;display:grid;place-items:center;padding:16px;box-sizing:border-box;background:rgba(0,0,0,.75);user-select:text;-webkit-user-select:text;cursor:auto}
.abox{width:min(460px,100%);max-height:100%;overflow-y:auto;box-sizing:border-box;padding:0 20px 8px;border-radius:18px;background:#120a05;border:1px solid rgba(255,196,130,.16)}
.abox .dh{padding:18px 0 14px}
.abox form{display:flex;flex-direction:column;gap:12px}
.abox label{display:flex;flex-direction:column;gap:5px;font-size:.82rem;color:#d9c2a0}
.abox input,.abox textarea{font:inherit;font-size:16px;color:#f3e3c8;background:#070403;border:1px solid rgba(255,196,130,.22);border-radius:10px;padding:10px 12px;resize:vertical}
.go{background:#f3e3c8;color:#1a0e07!important;border:0;border-radius:999px;padding:11px;font-weight:500;cursor:pointer}
.go:disabled{opacity:.6}
.tabs{display:flex;gap:8px;margin-bottom:14px}
.tabs [aria-pressed=true]{background:#ffcf94;color:#1a0e07}
.now{margin:0;font-size:.82rem;color:#d9c2a0}
.abox ul{list-style:none;padding:0;margin:16px 0 0}
.abox li{display:grid;grid-template-columns:1fr auto;gap:6px 10px;align-items:center;padding:12px 0;border-top:1px solid rgba(255,196,130,.14)}
.abox li p{grid-column:1/-1;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.9rem}
.abox time{font-size:.72rem;color:#b89a70}
.err{color:#ff9d7a;font-size:.82rem;min-height:1em;margin:10px 0}

.lyrics{position:absolute;left:0;right:0;bottom:calc(158px + env(safe-area-inset-bottom));padding:0 20px;z-index:2;text-align:center;pointer-events:none;opacity:0;transition:opacity 2.4s ease .8s}
.open .lyrics{opacity:1}
.side{margin:.35em auto;max-width:720px;font:italic 500 calc(clamp(1rem,2.4vw,1.5rem)*var(--ls,1))/1.3 'Cormorant Garamond',Georgia,serif;color:rgba(243,227,200,.34);text-shadow:0 2px 10px #000;min-height:1.3em}
.curwrap{filter:drop-shadow(0 2px 12px rgba(0,0,0,.95)) drop-shadow(0 0 26px rgba(255,140,50,.22));animation:appear .9s ease both}
@keyframes appear{from{opacity:0;filter:blur(8px) drop-shadow(0 2px 12px #000);transform:translateY(8px)}}
.cur{--p:0;margin:.2em auto;max-width:860px;font:italic 600 calc(clamp(1.9rem,5.2vw,3.7rem)*var(--ls,1))/1.2 'Cormorant Garamond',Georgia,serif}
.w{--f:calc(clamp(0,var(--p)*var(--n) - var(--i),1)*100%);color:transparent;-webkit-background-clip:text;background-clip:text;
  background-image:linear-gradient(#fff2d9,#fff2d9),linear-gradient(rgba(255,232,196,.3),rgba(255,232,196,.3));
  background-size:var(--f) 100%,100% 100%;background-repeat:no-repeat}
.status{position:absolute;left:0;right:0;bottom:calc(142px + env(safe-area-inset-bottom));margin:0;text-align:center;font-size:.78rem;color:#e0b982;min-height:1em;z-index:2;text-shadow:0 1px 6px #000;pointer-events:none}

/* dock */
.dock{position:absolute;left:0;right:0;bottom:0;padding:0 12px calc(12px + env(safe-area-inset-bottom));z-index:4;display:flex;justify-content:center;transition:opacity 1s ease,transform 1s ease;opacity:0;pointer-events:none}
.open .dock{opacity:1;pointer-events:auto;transition-delay:.8s}
.idle .dock,.idle .nav{opacity:0;pointer-events:none;transition-delay:0s}
.idle .dock{transform:translateY(10px)}
.bar{width:min(880px,100%);box-sizing:border-box;padding:10px 14px 8px;border-radius:16px;background:rgba(16,9,5,.6);backdrop-filter:blur(16px) saturate(1.2);-webkit-backdrop-filter:blur(16px) saturate(1.2);border:1px solid rgba(255,196,130,.12);box-shadow:0 10px 40px rgba(0,0,0,.6)}
.seekrow{display:flex;align-items:center;gap:10px;font-size:.72rem;color:#d9c2a0;font-variant-numeric:tabular-nums}
.seekrow span{min-width:2.6em}
.seekrow span:last-child{text-align:right}
.btns{display:flex;align-items:center;gap:4px;margin-top:4px}
.sp{flex:1}
.btns button,.vol button{background:none;border:0;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;cursor:pointer;color:#f3e3c8;transition:background .2s}
.btns button:hover,.vol button:hover{background:rgba(255,200,140,.12)}
.btns button[aria-pressed=true]{background:rgba(255,184,107,.2);color:#ffcf94}
.pp{width:46px!important;height:46px!important;background:#f3e3c8!important;color:#1a0e07!important;margin-right:6px}
.pp:hover{background:#fff1d6!important}
.q{font-weight:500;font-size:1rem}
.ic{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.ic.fill{fill:currentColor;stroke:none}
.vol{display:flex;align-items:center}
.vol input{width:86px}
input[type=range]{--pct:0%;-webkit-appearance:none;appearance:none;flex:1;height:18px;background:none;margin:0;cursor:pointer}
input[type=range]::-webkit-slider-runnable-track{height:3px;border-radius:2px;background:linear-gradient(90deg,#ffb04d var(--pct),rgba(255,255,255,.2) var(--pct))}
input[type=range]::-moz-range-track{height:3px;border-radius:2px;background:rgba(255,255,255,.2)}
input[type=range]::-moz-range-progress{height:3px;border-radius:2px;background:#ffb04d}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:13px;height:13px;margin-top:-5px;border-radius:50%;background:#fff1d6;border:0;box-shadow:0 0 10px rgba(255,170,70,.7)}
input[type=range]::-moz-range-thumb{width:13px;height:13px;border-radius:50%;background:#fff1d6;border:0;box-shadow:0 0 10px rgba(255,170,70,.7)}
.vol input,.pop input[type=range]{--pct:100%}

/* lyrics drawer / bottom sheet */
.drawer{position:absolute;top:0;right:0;bottom:0;width:min(400px,100%);z-index:11;display:flex;flex-direction:column;background:rgba(10,6,3,.84);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border-left:1px solid rgba(255,196,130,.12);
  transform:translateX(105%);visibility:hidden;transition:transform .5s cubic-bezier(.2,.7,.2,1),visibility 0s .5s}
.drawer.show{transform:none;visibility:visible;transition-delay:0s}
.dh{display:flex;align-items:center;gap:8px;padding:calc(16px + env(safe-area-inset-top)) 18px 10px}
.dh h2{margin:0;font:500 1.4rem 'Cormorant Garamond',serif}
.drawer ol{list-style:none;margin:0;padding:6px 10px calc(24px + env(safe-area-inset-bottom));overflow-y:auto;flex:1;overscroll-behavior:contain}
.drawer li button{display:flex;gap:12px;width:100%;text-align:left;background:none;border:0;padding:10px;border-radius:10px;cursor:pointer;color:rgba(243,227,200,.5);font:italic 500 1.15rem/1.3 'Cormorant Garamond',serif}
.drawer li button:hover{background:rgba(255,200,140,.07)}
.drawer li button.on{color:#fff2d9;background:rgba(255,170,70,.12)}
.drawer time{font:400 .7rem 'Inter',sans-serif;font-style:normal;color:#b89a70;min-width:2.8em;padding-top:.4em}
.chip{background:rgba(255,200,140,.1);border:1px solid rgba(255,196,130,.18);border-radius:999px;padding:7px 14px;font-size:.8rem;cursor:pointer}
.chip:hover{background:rgba(255,200,140,.2)}

.pop{position:absolute;right:12px;bottom:calc(142px + env(safe-area-inset-bottom));width:min(300px,calc(100% - 24px));max-height:68vh;overflow-y:auto;box-sizing:border-box;z-index:5;padding:16px;border-radius:16px;background:rgba(14,8,4,.88);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,196,130,.14);display:flex;flex-direction:column;gap:12px;font-size:.85rem;
  opacity:0;transform:translateY(8px);visibility:hidden;transition:opacity .3s,transform .3s,visibility 0s .3s}
.pop.show{opacity:1;transform:none;visibility:visible;transition-delay:0s}
.pop label{display:flex;flex-direction:column;gap:4px;color:#d9c2a0}
.pop label.row{flex-direction:row;align-items:center;gap:10px}
.pop input[type=checkbox]{accent-color:#ffb04d;width:16px;height:16px}

.modal{position:absolute;inset:0;z-index:8;display:grid;place-items:center;background:rgba(0,0,0,.6);opacity:0;visibility:hidden;transition:opacity .3s,visibility 0s .3s}
.modal.show{opacity:1;visibility:visible;transition-delay:0s}
.card{width:min(360px,calc(100% - 32px));padding:22px;border-radius:18px;background:#120a05;border:1px solid rgba(255,196,130,.16)}
.card h2{margin:0 0 12px;font:500 1.5rem 'Cormorant Garamond',serif}
.card dl{display:grid;grid-template-columns:auto 1fr;gap:8px 16px;margin:0 0 16px;font-size:.85rem}
.card dt{color:#ffcf94}.card dd{margin:0;color:#d9c2a0}

.toast{position:absolute;left:50%;top:calc(70px + env(safe-area-inset-top));transform:translate(-50%,-12px);z-index:9;padding:9px 16px;border-radius:999px;background:rgba(243,227,200,.95);color:#1a0e07;font-size:.82rem;opacity:0;pointer-events:none;transition:opacity .3s,transform .3s}
.toast.show{opacity:1;transform:translate(-50%,0)}

/* start screen */
.gate{position:absolute;inset:0;z-index:10;border:0;background:#050302;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;cursor:pointer;transition:opacity 1.8s ease,visibility 0s 1.8s}
.open .gate{opacity:0;visibility:hidden;pointer-events:none}
.spark{width:7px;height:7px;border-radius:50%;background:#ffb04d;box-shadow:0 0 18px 6px rgba(255,140,40,.6),0 0 70px 24px rgba(255,100,20,.25);animation:pulse 2.4s ease-in-out infinite}
@keyframes pulse{50%{opacity:.5;transform:scale(.8)}}
.gt{font:italic 500 clamp(1.5rem,5vw,2.2rem) 'Cormorant Garamond',serif;color:#f3e3c8}
.gate small{color:#8d7656;font-size:.78rem}

@media(max-width:700px){
  .vol input{display:none}
  .drawer{top:auto;left:0;width:100%;height:70%;border-left:0;border-top:1px solid rgba(255,196,130,.14);border-radius:20px 20px 0 0;transform:translateY(105%)}
  .pop{right:12px;left:12px;width:auto}
  .lyrics{bottom:calc(150px + env(safe-area-inset-bottom))}
  .btns button{width:34px;height:34px}
  .pp{width:42px!important;height:42px!important}
}
@media(max-height:480px){
  .lyrics{bottom:calc(120px + env(safe-area-inset-bottom))}
  .cur{font-size:calc(clamp(1.4rem,4.5vw,2.2rem)*var(--ls,1))}
  .brand p{display:none}
}
@media(prefers-reduced-motion:reduce){
  .breathe,.grain,.spark{animation:none!important}
  .stage{transition:none}
  .curwrap{animation:none}
}
`;
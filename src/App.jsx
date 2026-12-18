import React, { useState, useRef, useEffect, useCallback } from "react";
import { songMetadata, lyricsData } from "./lyricsData";

/*
  lyricsData.js -> songMetadata supports:
    youtubeUrl : "https://youtu.be/xxxxxxxxxxx"   (audio only, picture is never shown)
    audioUrl   : "/song.mp3"                      (OPTIONAL, best: unlocks real audio-reactive light)
    ladyVideo  : "/lady.mp4"                      (optional realistic video)
    ladyImage  : "/lady.jpg"                      (realistic photo, fallback)
  lyricsData = [{ time: seconds, text: "line" }, ...]   sorted by time
*/
const META = songMetadata || {};
const LYRICS = Array.isArray(lyricsData) ? lyricsData : [];
const {
  youtubeUrl = "",
  audioUrl = "",
  ladyVideo = "/lady.mp4",
  ladyImage = "/lady.jpg",
} = META;
const videoId = youtubeUrl.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/)?.[1];

/* ---------- small helpers ---------- */
const store = {
  get(k, d) {
    try { const v = localStorage.getItem("candle:" + k); return v == null ? d : JSON.parse(v); } catch { return d; }
  },
  set(k, v) { try { localStorage.setItem("candle:" + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const lineAt = (t) => {
  let lo = 0, hi = LYRICS.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (LYRICS[m].time <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
};
/* organic flicker: a few incommensurate sines, smooth and never repeating visibly */
const flick = (t) => Math.sin(t * 7.3) * 0.5 + Math.sin(t * 12.9 + 1.3) * 0.3 + Math.sin(t * 23.1 + 4.1) * 0.2;
const defaultPos = (W, H) => (W < H * 0.9 ? { x: 0.8, y: 0.5 } : { x: 0.85, y: 0.68 });

/* =========================================================
   Audio engine: HTML audio (+ Web Audio analyser) or hidden YouTube
   ========================================================= */
function useEngine(hostRef) {
  const yt = useRef(null), au = useRef(null), ctx = useRef(null), an = useRef(null), buf = useRef(null);
  const want = useRef(false), volRef = useRef(store.get("vol", 0.8)), mutedRef = useRef(false);
  const A = useRef({}).current;
  const [st, setSt] = useState({ ready: false, playing: false, error: videoId || audioUrl ? "" : "Add youtubeUrl or audioUrl in lyricsData.js." });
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
      return 0;
    };
    A.setVolume = (v) => { volRef.current = v; mutedRef.current = false; setVolumeState(v); setMuted(false); store.set("vol", v); apply(); };
    A.toggleMute = () => { mutedRef.current = !mutedRef.current; setMuted(mutedRef.current); apply(); };
  }

  useEffect(() => {
    let alive = true, timer;
    const set = (p) => alive && setSt((s) => ({ ...s, ...p }));
    if (audioUrl) {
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
    if (!videoId) return undefined;
    const init = () => {
      if (!alive) return;
      if (!window.YT?.Player) { timer = setTimeout(init, 200); return; }
      const el = document.createElement("div");
      hostRef.current.appendChild(el);
      yt.current = new window.YT.Player(el, {
        width: "200", height: "200", videoId,
        playerVars: { playsinline: 1, rel: 0, controls: 0, disablekb: 1 },
        events: {
          onReady: () => { set({ ready: true }); A.apply(); if (want.current) yt.current.playVideo(); },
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
    return () => { alive = false; clearTimeout(timer); yt.current?.destroy?.(); yt.current = null; };
  }, [A, hostRef]);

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
   Canvas drawing: candle + flame (physically layered, additive light)
   ========================================================= */
function flamePath(cx, bx, baseY, w, hh, sway) {
  const tx = bx + sway;
  cx.beginPath();
  cx.moveTo(bx, baseY + hh * 0.07);
  cx.bezierCurveTo(bx + w * 1.25, baseY - hh * 0.02, bx + w * 0.95, baseY - hh * 0.5, tx, baseY - hh);
  cx.bezierCurveTo(bx - w * 0.95 + sway * 0.2, baseY - hh * 0.5, bx - w * 1.25, baseY - hh * 0.02, bx, baseY + hh * 0.07);
  cx.closePath();
}

function drawCandle(cx, bx, by, s, t, on, I, lvl, nz) {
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

  const h = 52 * s * (0.9 + 0.12 * nz + lvl * 0.5) * Math.min(1, on * 1.4);
  const baseY = by - bh - 2 * s;
  const sway = (Math.sin(t * 2.7) * 1.6 + Math.sin(t * 6.1 + 1) * 0.9 + nz * 1.2) * s * (1 + lvl * 2);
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

  if (h > 2) {
    const a = Math.min(1, on * 1.5);
    const layer = (k, stops) => {
      const w = h * 0.2 * k, hh = h * k;
      flamePath(cx, bx, baseY, w, hh, sway * k);
      const f = cx.createRadialGradient(bx, baseY - hh * 0.15, 0, bx, baseY - hh * 0.15, hh * 0.78);
      stops.forEach(([o, c]) => f.addColorStop(o, c.replace("A", (a * 1).toFixed(3))));
      cx.fillStyle = f; cx.fill();
    };
    layer(1, [[0, "rgba(255,236,170,A)"], [0.4, "rgba(255,170,60,A)"], [0.75, "rgba(255,95,15,.55)"], [1, "rgba(255,60,0,0)"]]);
    layer(0.66, [[0, "rgba(255,255,236,A)"], [0.5, "rgba(255,226,140,A)"], [1, "rgba(255,170,60,0)"]]);
    const bl = cx.createRadialGradient(bx, baseY - h * 0.05, 0, bx, baseY - h * 0.05, h * 0.2);
    bl.addColorStop(0, `rgba(90,140,255,${(0.55 * a).toFixed(3)})`); bl.addColorStop(1, "rgba(90,140,255,0)");
    cx.fillStyle = bl; cx.fillRect(bx - h * 0.25, baseY - h * 0.25, h * 0.5, h * 0.4);
  }
  cx.restore();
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

/* =========================================================
   App
   ========================================================= */
export default function App() {
  const roomRef = useRef(null), canvasRef = useRef(null), hostRef = useRef(null);
  const seekRef = useRef(null), tcur = useRef(null), tdur = useRef(null), lyricRef = useRef(null), listRef = useRef(null);
  const api = useEngine(hostRef);

  const [open, setOpen] = useState(false);
  const [line, setLine] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [pop, setPop] = useState(false);
  const [help, setHelp] = useState(false);
  const [idle, setIdle] = useState(false);
  const [hint, setHint] = useState(false);
  const [full, setFull] = useState(false);
  const [toast, setToast] = useState("");
  const [S, setS] = useState(() => ({ ambient: 0.14, dust: true, grain: true, parallax: true, size: 1, ...store.get("settings", {}) }));

  const candle = useRef(store.get("candle", null) || { x: 0.85, y: 0.68 });
  const moved = useRef(!!store.get("candle", null));
  const dragging = useRef(false), scrub = useRef(false), lastSeek = useRef(0);
  const settings = useRef(S), openRef = useRef(open);
  settings.current = S; openRef.current = open;
  const idleT = useRef(), toastT = useRef();

  useEffect(() => store.set("settings", S), [S]);

  const flash = useCallback((m) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(""), 2200); }, []);
  const poke = useCallback(() => { setIdle(false); clearTimeout(idleT.current); idleT.current = setTimeout(() => setIdle(true), 4000); }, []);
  useEffect(() => { poke(); return () => { clearTimeout(idleT.current); clearTimeout(toastT.current); }; }, [poke]);

  const light = () => {
    setOpen(true); api.play(); poke();
    setHint(true); setTimeout(() => setHint(false), 7000);
  };

  /* ---------- main render loop: light, flame, dust, lyrics sync ---------- */
  useEffect(() => {
    const room = roomRef.current, cv = canvasRef.current, cx = cv.getContext("2d");
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, dpr = 1, raf, last = performance.now(), lvlS = 0, lastIdx = -2, lastSec = -1, on = 0;
    const dust = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), ph: Math.random() * 6.28 }));

    const size = () => {
      const r = room.getBoundingClientRect();
      W = r.width; H = r.height; dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      if (!moved.current) candle.current = defaultPos(W, H);
    };
    size();
    const ro = new ResizeObserver(size); ro.observe(room);

    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const t = now / 1000, S0 = settings.current;
      on += ((openRef.current ? 1 : 0) - on) * Math.min(1, dt * (openRef.current ? 0.9 : 2));
      lvlS += (api.getLevel() - lvlS) * Math.min(1, dt * 12);
      const nz = reduce ? 0 : flick(t);
      const I = on * clamp(0.84 + 0.16 * nz + lvlS * 0.5, 0, 1.15);
      const c = candle.current, s = clamp(Math.min(W, H) / 760, 0.75, 1.35);
      const bx = c.x * W, by = c.y * H, fy = by - 92 * s - 28 * s;
      const R = Math.max(W, H) * (0.55 + 0.35 * on) * (0.94 + 0.08 * nz);
      const a2 = 1 - S0.ambient * on, a0 = clamp(1 - I * 1.05, 0, 1), a1 = a2 + (a0 - a2) * 0.38;
      const st = room.style;
      st.setProperty("--lx", `${bx}px`); st.setProperty("--ly", `${fy}px`); st.setProperty("--lr", `${R}px`);
      st.setProperty("--a0", a0.toFixed(3)); st.setProperty("--a1", a1.toFixed(3)); st.setProperty("--a2", a2.toFixed(3));
      st.setProperty("--wi", I.toFixed(3));

      /* canvas */
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx.clearRect(0, 0, W, H);
      if (S0.dust && on > 0.02) {
        cx.save(); cx.globalCompositeOperation = "lighter";
        for (const p of dust) {
          if (!reduce) { p.y -= dt * (0.004 + 0.01 * p.z); p.x += Math.sin(t * 0.3 + p.ph) * dt * 0.004; if (p.y < -0.02) p.y = 1.02; if (p.x < 0) p.x = 1; if (p.x > 1) p.x = 0; }
          const x = p.x * W, y = p.y * H, d = Math.hypot(x - bx, y - fy) / R;
          let b = Math.max(0, 1 - d); b = b * b * I * (0.4 + 0.6 * Math.sin(t * 1.7 + p.ph) ** 2);
          if (b < 0.02) continue;
          cx.fillStyle = `rgba(255,205,140,${(b * 0.9).toFixed(3)})`;
          cx.beginPath(); cx.arc(x, y, 0.6 + p.z * 1.5, 0, 6.283); cx.fill();
        }
        cx.restore();
      }
      drawCandle(cx, bx, by, s, t, on, I, lvlS, nz);

      /* seek bar + time (no re-render) */
      const tm = api.getTime(), dur = api.getDuration();
      if (!scrub.current && seekRef.current) {
        const sk = seekRef.current;
        sk.max = dur || 100; sk.value = tm;
        sk.style.setProperty("--pct", dur ? `${(tm / dur) * 100}%` : "0%");
        tcur.current.textContent = fmt(tm); tdur.current.textContent = fmt(dur);
      }

      /* lyrics sync + word-by-word fill */
      const idx = Math.max(0, lineAt(tm));
      if (idx !== lastIdx) { lastIdx = idx; setLine(idx); }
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
  }, [api]);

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
  }, [api]);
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
  }, [api.playing]);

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
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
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
      else if (key === "?" || key === "h") setHelp((h) => !h);
      else if (key === "Escape") { setHelp(false); setPop(false); setDrawer(false); }
      else used = false;
      if (used) { e.preventDefault(); poke(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, poke]);

  /* ---------- candle dragging ---------- */
  const dragStart = (e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); };
  const dragMove = (e) => {
    if (!dragging.current) return;
    const r = roomRef.current.getBoundingClientRect();
    candle.current = { x: clamp((e.clientX - r.left) / r.width, 0.06, 0.94), y: clamp((e.clientY - r.top + 50) / r.height, 0.2, 0.92) };
    moved.current = true;
  };
  const dragEnd = () => { if (dragging.current) { dragging.current = false; store.set("candle", candle.current); } };
  const handleKey = (e) => {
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
      <div className="layer vig" aria-hidden="true" />
      <div className="layer grain" aria-hidden="true" />
      <div ref={hostRef} className="audio-only" aria-hidden="true" />

      <button
        ref={handlePos}
        className="handle"
        aria-label="Candle. Drag, or use arrow keys, to move the light"
        onPointerDown={dragStart} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd}
        onKeyDown={handleKey}
      />

      <header>
        <h1>{META.title}</h1>
        <p>{META.artist}</p>
      </header>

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
          <p className="side">No lyrics found. Add lines to lyricsData in lyricsData.js.</p>
        )}
      </div>

      <p role="status" className="status">
        {api.error || (open && !api.ready ? "Loading the song..." : hint ? "Drag the candle to move the light" : "")}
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
        <label>Room light<input type="range" min="0" max="0.45" step="0.01" value={S.ambient} onChange={(e) => setS({ ...S, ambient: +e.target.value })} /></label>
        <label>Lyric size<input type="range" min="0.8" max="1.5" step="0.05" value={S.size} onChange={(e) => setS({ ...S, size: +e.target.value })} /></label>
        <label className="row"><input type="checkbox" checked={S.dust} onChange={(e) => setS({ ...S, dust: e.target.checked })} />Dust in the light</label>
        <label className="row"><input type="checkbox" checked={S.grain} onChange={(e) => setS({ ...S, grain: e.target.checked })} />Film grain</label>
        <label className="row"><input type="checkbox" checked={S.parallax} onChange={(e) => setS({ ...S, parallax: e.target.checked })} />Depth movement</label>
        <button className="chip" onClick={resetCandle}>Reset candle position</button>
      </div>

      <div className={`modal${help ? " show" : ""}`} onClick={() => setHelp(false)}>
        <div className="card" onClick={(e) => e.stopPropagation()}>
          <h2>Keyboard shortcuts</h2>
          <dl>
            <dt>Space / K</dt><dd>Play or pause</dd>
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

      <button className="gate" onClick={light} aria-label="Light the candle and start the music" tabIndex={open ? -1 : 0}>
        <span className="spark" aria-hidden="true" />
        <span className="gt">Light the candle</span>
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
.room{--lx:80%;--ly:60%;--lr:900px;--a0:1;--a1:1;--a2:1;--wi:0;--px:0;--py:0;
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
header{position:absolute;top:0;left:0;padding:calc(22px + env(safe-area-inset-top)) 24px 0;z-index:2;text-shadow:0 2px 12px #000;opacity:0;transition:opacity 2s ease .6s}
.open header{opacity:1}
h1{margin:0;font:500 clamp(1.1rem,2.6vw,1.6rem)/1.2 'Cormorant Garamond',Georgia,serif;letter-spacing:.06em}
header p{margin:3px 0 0;font-size:.8rem;color:#e0b982;letter-spacing:.02em}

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
.idle .dock,.idle header{opacity:0;pointer-events:none;transition-delay:0s}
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
.drawer{position:absolute;top:0;right:0;bottom:0;width:min(400px,100%);z-index:6;display:flex;flex-direction:column;background:rgba(10,6,3,.84);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border-left:1px solid rgba(255,196,130,.12);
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

.pop{position:absolute;right:12px;bottom:calc(142px + env(safe-area-inset-bottom));width:min(300px,calc(100% - 24px));box-sizing:border-box;z-index:5;padding:16px;border-radius:16px;background:rgba(14,8,4,.88);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,196,130,.14);display:flex;flex-direction:column;gap:12px;font-size:.85rem;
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

.toast{position:absolute;left:50%;top:calc(20px + env(safe-area-inset-top));transform:translate(-50%,-12px);z-index:9;padding:9px 16px;border-radius:999px;background:rgba(243,227,200,.95);color:#1a0e07;font-size:.82rem;opacity:0;pointer-events:none;transition:opacity .3s,transform .3s}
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
  .btns button{width:38px;height:38px}
}
@media(max-height:480px){
  .lyrics{bottom:calc(120px + env(safe-area-inset-bottom))}
  .cur{font-size:calc(clamp(1.4rem,4.5vw,2.2rem)*var(--ls,1))}
  header{display:none}
}
@media(prefers-reduced-motion:reduce){
  .breathe,.grain,.spark{animation:none!important}
  .stage{transition:none}
  .curwrap{animation:none}
}
`;
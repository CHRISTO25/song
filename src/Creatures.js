/* Whale and bird: shadow silhouettes + synthesized calls (no audio files needed) */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rnd = (a, b) => a + Math.random() * (b - a);

/* shared with the drawings, so the beak opens and bubbles rise while they call */
const voice = { whaleFrom: 0, whaleTo: 0, birdNotes: [], nextWhale: 0, nextBird: 0, bus: null, ctx: null };

/* =========================================================
   Humpback whale, facing right, centred on (0, 0)
   ========================================================= */
/* [x, top edge, bottom edge] from the nose to the tail stock */
const BODY = [
  [112, 2, 6], [104, -7, 14], [88, -14, 23], [68, -20, 30], [42, -27, 34], [14, -30, 32],
  [-14, -28, 26], [-42, -21, 18], [-68, -13, 10], [-90, -7, 5], [-108, -4, 3],
];

export function drawWhale(c, t, amp = 1) {
  const beat = t * 1.5;
  /* the swimming wave travels head to tail and grows toward the tail */
  const wave = (x) => {
    const u = clamp((112 - x) / 220, 0, 1);
    return Math.sin(beat - u * 2.6) * (1.5 + 19 * u * u) * (0.6 + 0.4 * amp);
  };
  const top = BODY.map(([x, a]) => [x, a + wave(x)]);
  const bot = BODY.map(([x, , b]) => [x, b + wave(x)]);
  const smooth = (pts) => {
    for (let i = 1; i < pts.length - 1; i++) {
      c.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
    }
    c.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  };

  c.save();
  c.translate(Math.sin(t * 0.21) * 26, Math.sin(t * 0.43) * 9);
  c.rotate(Math.sin(t * 0.43 + 1.2) * 0.05);

  /* body */
  const back = bot.slice().reverse();
  c.beginPath();
  c.moveTo(top[0][0], top[0][1]);
  smooth(top);
  c.lineTo(back[0][0], back[0][1]);
  smooth(back);
  c.quadraticCurveTo(118, 6 + wave(112), top[0][0], top[0][1]);
  c.fill();

  /* dorsal fin */
  c.beginPath();
  c.moveTo(-34, -23 + wave(-34));
  c.quadraticCurveTo(-46, -34 + wave(-46), -58, -31 + wave(-58));
  c.quadraticCurveTo(-52, -24 + wave(-52), -56, -16 + wave(-56));
  c.closePath(); c.fill();

  /* knobs on the head */
  [[100, -9], [90, -14], [78, -18]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y + wave(x), 1.8, 0, TAU); c.fill(); });

  /* fluke: follows the slope of the tail and flexes a beat later */
  const ty = wave(-108);
  c.save();
  c.translate(-106, ty);
  c.rotate(Math.atan2(wave(-92) - ty, 16) + Math.cos(beat - 2.9) * 0.34);
  c.beginPath();
  c.moveTo(4, -3);
  c.bezierCurveTo(-10, -6, -20, -20, -40, -30);
  c.bezierCurveTo(-30, -16, -26, -8, -22, -1);
  c.bezierCurveTo(-27, 7, -30, 15, -36, 24);
  c.bezierCurveTo(-18, 18, -10, 6, 4, 3);
  c.closePath(); c.fill();
  c.restore();

  /* the long humpback flipper, sculling slowly */
  c.save();
  c.translate(46, 24 + wave(46));
  c.rotate(Math.sin(beat * 0.5) * 0.28);
  c.beginPath();
  c.moveTo(8, -2);
  c.bezierCurveTo(2, 22, -18, 44, -50, 56);
  c.quadraticCurveTo(-52, 50, -44, 46);
  c.quadraticCurveTo(-42, 40, -34, 38);
  c.quadraticCurveTo(-32, 30, -24, 27);
  c.quadraticCurveTo(-14, 14, -12, -2);
  c.closePath(); c.fill();
  c.restore();

  /* mouth line, eye and throat grooves cut out of the shadow */
  c.save();
  c.globalCompositeOperation = "destination-out";
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(111, 4 + wave(111));
  c.quadraticCurveTo(84, 3 + wave(84), 60, 15 + wave(60));
  c.stroke();
  c.beginPath(); c.arc(60, 8 + wave(60), 2.4, 0, TAU); c.fill();
  c.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.moveTo(100 - i * 5, 13 + i * 4 + wave(100));
    c.quadraticCurveTo(70, 18 + i * 5 + wave(70), 36, 22 + i * 4 + wave(36));
    c.stroke();
  }
  c.restore();

  /* bubbles rise from the blowhole while it sings */
  if (t > voice.whaleFrom && t < voice.whaleTo) {
    for (let i = 0; i < 9; i++) {
      const u = (t * 0.55 + i / 9) % 1;
      c.beginPath();
      c.arc(72 + Math.sin(t * 3 + i * 2) * 5 - u * 22, -24 + wave(72) - u * 70, 1.2 + (1 - u) * 2.4, 0, TAU);
      c.fill();
    }
  }
  c.restore();
}

/* =========================================================
   Flying bird (swallow-like), centred on (0, 0)
   ========================================================= */
function wing(c, sx, sy, a, len) {
  /* a = flap angle; the tip lags behind the wrist, like a real wingbeat */
  const lift = Math.sin(a), lag = Math.sin(a - 0.5);
  const wx = sx + 2 * len, wy = sy - lift * 36 * len - 5;
  const tx = sx - 34 * len, ty = sy - lag * 66 * len - 8;
  const rx = sx - 14, ry = sy + 3; /* rear root */
  c.beginPath();
  c.moveTo(sx + 12, sy);
  c.quadraticCurveTo(wx + 14 * len, (sy + wy) / 2, wx, wy);
  c.quadraticCurveTo(wx - 14 * len, wy + (ty - wy) * 0.45, tx, ty);
  /* separated flight feathers along the broad trailing edge */
  const cx = sx - 34 * len, cy = sy - lift * 14 * len + 6;
  for (let i = 1; i <= 6; i++) {
    const at = (k) => [
      (1 - k) * (1 - k) * tx + 2 * (1 - k) * k * cx + k * k * rx,
      (1 - k) * (1 - k) * ty + 2 * (1 - k) * k * cy + k * k * ry,
    ];
    const [mx, my] = at((i - 0.5) / 6), [ex, ey] = at(i / 6);
    c.quadraticCurveTo(mx - 6 * len, my + 3, ex, ey);
  }
  c.closePath(); c.fill();
}

export function drawBird(c, t, amp = 1) {
  /* flies a slow loop and turns around at each end */
  const p = t * 0.33;
  const face = Math.cos(p) >= 0 ? 1 : -1;
  const turn = face * clamp(Math.abs(Math.cos(p)) * 4, 0.2, 1);
  const glide = clamp(Math.sin(t * 0.7) * 2 - 0.6, 0, 1); /* now and then it stops flapping and soars */
  const phase = t * 9;
  const a = Math.sin(phase) * 1.15 * (1 - glide) * (0.75 + 0.25 * amp) + 0.35 * glide;
  const calling = voice.birdNotes.some(([from, to]) => t > from && t < to);

  c.save();
  c.translate(Math.sin(p) * 90, Math.sin(t * 0.7) * 16 + Math.cos(phase) * 3 * (1 - glide));
  c.scale(turn, 1);
  c.rotate(Math.cos(t * 0.7) * 0.12);

  wing(c, 6, -5, a * 0.85 + 0.25, 0.8); /* far wing */

  /* forked tail */
  c.beginPath();
  c.moveTo(-18, -4);
  c.quadraticCurveTo(-36, -4, -58, -12);
  c.lineTo(-38, 1);
  c.lineTo(-54, 13);
  c.quadraticCurveTo(-32, 7, -18, 6);
  c.closePath(); c.fill();

  /* body and head */
  c.beginPath();
  c.moveTo(-22, -2);
  c.bezierCurveTo(-8, -11, 8, -10, 17, -10);
  c.bezierCurveTo(21, -19, 34, -18, 35, -9);
  c.bezierCurveTo(33, 3, 18, 11, 2, 10);
  c.bezierCurveTo(-10, 10, -18, 6, -22, 3);
  c.closePath(); c.fill();

  /* beak, open while it sings */
  const open = calling ? 3.5 : 0.4;
  c.beginPath(); c.moveTo(33, -13); c.lineTo(46, -10 - open); c.lineTo(34, -9); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(34, -8); c.lineTo(43, -8 + open); c.lineTo(32, -5); c.closePath(); c.fill();

  wing(c, 2, -2, a, 1); /* near wing */

  c.save();
  c.globalCompositeOperation = "destination-out";
  c.beginPath(); c.arc(28, -11, 1.7, 0, TAU); c.fill();
  c.restore();
  c.restore();
}

/* =========================================================
   Sounds
   ========================================================= */
function makeBus(ctx) {
  const input = ctx.createGain();
  const out = ctx.createGain();
  /* a soft echo, like a large space */
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.37;
  const fb = ctx.createGain(); fb.gain.value = 0.35;
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600;
  input.connect(out);
  input.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(out);
  out.connect(ctx.destination);
  return { input, out };
}

/* one long moan that slides between pitches, with vibrato */
function whaleMoan(ctx, to, when, dur, pitches) {
  const env = ctx.createGain();
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900; lp.Q.value = 4;
  env.gain.setValueAtTime(0.0001, when);
  env.gain.exponentialRampToValueAtTime(0.2, when + dur * 0.25);
  env.gain.setValueAtTime(0.2, when + dur * 0.65);
  env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  env.connect(lp); lp.connect(to);

  const lfo = ctx.createOscillator(); lfo.frequency.value = rnd(3.5, 6);
  const depth = ctx.createGain(); depth.gain.value = rnd(4, 10);
  lfo.connect(depth);

  [["sine", 1, 1], ["triangle", 2.01, 0.35], ["sawtooth", 1.005, 0.12]].forEach(([type, mult, level]) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; g.gain.value = level;
    o.frequency.setValueAtTime(pitches[0] * mult, when);
    pitches.slice(1).forEach((f, i) => o.frequency.exponentialRampToValueAtTime(f * mult, when + (dur * (i + 1)) / (pitches.length - 1)));
    depth.connect(o.frequency);
    o.connect(g); g.connect(env);
    o.start(when); o.stop(when + dur + 0.05);
  });
  lfo.start(when); lfo.stop(when + dur + 0.05);
}

/* one short chirp: a fast sweep in pitch */
function chirp(ctx, to, when, dur, f0, f1) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(f0, when);
  o.frequency.exponentialRampToValueAtTime(f1, when + dur);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(0.09, when + dur * 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  o.connect(g); g.connect(to);
  o.start(when); o.stop(when + dur + 0.02);
}

/* call once per frame; t = the animation time in seconds */
export function creatureSounds(ctx, t, enabled, volume = 1) {
  if (!ctx || ctx.state !== "running") return;
  if (voice.ctx !== ctx) { voice.ctx = ctx; voice.bus = makeBus(ctx); voice.nextWhale = t + 6; voice.nextBird = t + 4; }
  voice.bus.out.gain.setTargetAtTime(enabled ? volume : 0, ctx.currentTime, 0.2);
  if (!enabled) return;
  const now = ctx.currentTime + 0.05, to = voice.bus.input;

  if (t >= voice.nextWhale) {
    const base = rnd(150, 230);
    whaleMoan(ctx, to, now, 2.6, [base, base * 1.9, base * 1.5]);
    whaleMoan(ctx, to, now + 3.1, 2.2, [base * 1.3, base * 0.8, base * 1.1]);
    voice.whaleFrom = t; voice.whaleTo = t + 5.3;
    voice.nextWhale = t + rnd(14, 26);
  }

  if (t >= voice.nextBird) {
    let at = 0;
    voice.birdNotes = [];
    const n = 3 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const dur = rnd(0.05, 0.13), f0 = rnd(2600, 4200), f1 = f0 * (Math.random() < 0.5 ? rnd(1.25, 1.6) : rnd(0.65, 0.8));
      chirp(ctx, to, now + at, dur, f0, f1);
      voice.birdNotes.push([t + at, t + at + dur]);
      at += dur + rnd(0.04, 0.16);
    }
    voice.nextBird = t + rnd(5, 11);
  }
}
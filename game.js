// SLIME BALL: you are a slime ball. You bounce, you stick to walls and ceilings,
// but only until your grip runs out. Find the drain.

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width, H = canvas.height;
const T = 32; // tile size
const FONT = '"Comic Sans MS", "Comic Neue", "Chalkboard SE", cursive';

// ---- feel ---------------------------------------------------------------
const GRAVITY = 1800;
const RUN = 230;            // ground speed
const AIR_ACCEL = 1600;
const GROUND_ACCEL = 2400;
const JUMP = 680;
const CRAWL = 200;          // speed while stuck to a wall or ceiling
const GRIP_TIME = 3.0;      // seconds you can hang on before you slide off
const GRIP_REFILL = 1.5;     // grip regained per second on the ground (1 = full)
const BOUNCE = 0.38;        // how much a hard landing bounces you back up
const BIG_FALL = 820;       // landing faster than this is a big fall (a comic word, and you get dizzy)
const SIZE = 24;            // the slime's hitbox

// ---- input --------------------------------------------------------------
// ---- gross upgrades (run mode) -------------------------------------------
// after every floor you pick 1 of 3. It only lasts for the next floor (an extra life stays).
const UPGRADES = {
  sticky:  { name: "EXTRA STICKY",  text: "grip lasts 40% longer" },
  tongue:  { name: "LONG TONGUE",   text: "your tongue reaches further" },
  crawler: { name: "FAST CRAWLER",  text: "crawl 25% faster on walls" },
  bouncy:  { name: "BOUNCY",        text: "jump a little higher" },
  life:    { name: "EXTRA LIFE",    text: "one more life (max 5)" },
  rubbery: { name: "RUBBERY",       text: "bounce off one spike hit" },
};
// ---- floor twists (run mode) ---------------------------------------------
// from depth 2, every floor gets a random surprise
const TWISTS = {
  slippery: { name: "SLIPPERY SEWER", text: "the floor is slick. you slide!" },
  goo:      { name: "RISING GOO",     text: "toxic goo is filling up. hurry!" },
  floaty:   { name: "LOW GRAVITY",    text: "everything is floaty" },
  balls:    { name: "ANGRY BALLS",    text: "the spiky balls are fast and furious" },
  hyper:    { name: "HYPER SEWER",    text: "everything is faster!" },
};
const twist = (id) => game.mode === "run" && game.twist === id;

const perk = (id) => (game.mode === "run" ? game.perks[id] || 0 : 0);
const gripTime = () => GRIP_TIME * (1 + 0.4 * perk("sticky"));
const crawlSpeed = () => CRAWL * (1 + 0.25 * perk("crawler"));
const jumpPower = () => JUMP * (1 + 0.08 * perk("bouncy"));
const tongueRange = () => TONGUE_RANGE * (1 + 0.3 * perk("tongue"));

const keys = {};
const pressed = {};
addEventListener("keydown", (e) => {
  if (!keys[e.code]) pressed[e.code] = true;
  keys[e.code] = true;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  Sound.unlock();
});
addEventListener("keyup", (e) => { keys[e.code] = false; });
// some browsers (Safari) only allow sound after a click or tap, so those turn it on too
for (const ev of ["pointerdown", "touchend", "click"]) addEventListener(ev, () => { Sound.unlock(); if (typeof game !== "undefined") game.clicked = true; });
addEventListener("blur", () => {
  for (const k in keys) keys[k] = false;
  if (typeof game !== "undefined" && game.state === "playing") game.pause();
});
const held = {
  left: () => keys.ArrowLeft || keys.KeyA,
  right: () => keys.ArrowRight || keys.KeyD,
  up: () => keys.ArrowUp || keys.KeyW,
  down: () => keys.ArrowDown || keys.KeyS,
};

// ---- touch controls (phones and tablets) ---------------------------------
// a move pad on the left, JUMP and LICK on the right, a pause button at the top.
// fingers on the buttons press the same keys as the keyboard does.
const touch = { on: matchMedia("(pointer: coarse)").matches, points: new Map(), held: {} };
const PAD = { x: 140, y: 420, r: 110 };
const TBTN = [
  { code: "Space", x: 868, y: 440, r: 60, label: "JUMP" },
  { code: "KeyX",  x: 742, y: 482, r: 46, label: "LICK" },
];
const PAUSE_BTN = { x: W / 2, y: 28, r: 22 };
function toCanvas(t) {
  const r = canvas.getBoundingClientRect();
  return { x: (t.clientX - r.left) * W / r.width, y: (t.clientY - r.top) * H / r.height };
}
// which keys the fingers are holding right now (a finger can slide between buttons)
function touchHeld() {
  const held = {};
  for (const p of touch.points.values()) {
    const dx = p.x - PAD.x, dy = p.y - PAD.y;
    if (Math.hypot(dx, dy) < PAD.r * 1.4) {
      if (dx < -22) held.ArrowLeft = true;
      if (dx > 22) held.ArrowRight = true;
      if (dy < -40) held.ArrowUp = true;
      if (dy > 40) held.ArrowDown = true;
    }
    for (const b of TBTN) if (Math.hypot(p.x - b.x, p.y - b.y) < b.r * 1.35) held[b.code] = true;
  }
  return held;
}
function syncTouchKeys() { // called every frame
  const now = game.state === "playing" ? touchHeld() : {};
  for (const code in now) { if (!touch.held[code]) pressed[code] = true; keys[code] = true; }
  for (const code in touch.held) if (!now[code]) keys[code] = false;
  touch.held = now;
}
// a finger just touched down: the menus, and the pause button
function onTap(p) {
  const st = game.state;
  if (st === "title") { game.menu = p.x < W / 2 ? 0 : 1; pressed.Enter = true; } // anywhere: left half story, right half run
  else if (st === "playing") { if (Math.hypot(p.x - PAUSE_BTN.x, p.y - PAUSE_BTN.y) < PAUSE_BTN.r * 1.8) pressed.Escape = true; }
  else if (st === "paused") {
    const i = PAUSE_MENU.findIndex((_, k) => Math.abs(p.y - (250 + k * 52)) < 26 && Math.abs(p.x - W / 2) < 220);
    if (i >= 0) { game.pauseChoice = i; pressed.Enter = true; } else pressed.Escape = true;
  }
  else if (st === "pick") {
    const n = game.choices.length, cw = 250, gap = 30, x0 = W / 2 - (n * cw + (n - 1) * gap) / 2;
    const i = Math.floor((p.x - x0) / (cw + gap));
    if (i >= 0 && i < n && p.x - x0 - i * (cw + gap) <= cw && p.y > 170 && p.y < 430) { game.choice = i; pressed.Enter = true; }
  }
  else if (st !== "click") pressed.Enter = true; // done, replay, game over, the end: tap to go on
}
function onTouch(e) {
  e.preventDefault();
  touch.on = true;
  if (e.type === "touchstart") { Sound.unlock(); game.clicked = true; }
  for (const t of e.changedTouches) {
    if (e.type === "touchend" || e.type === "touchcancel") touch.points.delete(t.identifier);
    else {
      const p = toCanvas(t);
      touch.points.set(t.identifier, p);
      if (e.type === "touchstart") onTap(p);
    }
  }
}
for (const ev of ["touchstart", "touchmove", "touchend", "touchcancel"]) canvas.addEventListener(ev, onTouch, { passive: false });
// a mouse click works like a tap on the menus too
canvas.addEventListener("mousedown", (e) => { if (game.state !== "playing") onTap(toCanvas(e)); });

function drawTouchControls() {
  const dark = "#1e160a";
  ctx.save();
  // the move pad
  ctx.globalAlpha = 0.28; ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(PAD.x, PAD.y, PAD.r, 0, 7); ctx.fill();
  for (const [code, dx, dy] of [["ArrowLeft", -1, 0], ["ArrowRight", 1, 0], ["ArrowUp", 0, -1], ["ArrowDown", 0, 1]]) {
    const on = touch.held[code], x = PAD.x + dx * 66, y = PAD.y + dy * 66, a = Math.atan2(dy, dx);
    ctx.globalAlpha = on ? 0.95 : 0.55; ctx.fillStyle = on ? "#9be03a" : "#fffbe0"; ctx.strokeStyle = dark; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * 24, y + Math.sin(a) * 24);
    ctx.lineTo(x + Math.cos(a + 2.3) * 22, y + Math.sin(a + 2.3) * 22);
    ctx.lineTo(x + Math.cos(a - 2.3) * 22, y + Math.sin(a - 2.3) * 22);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // JUMP and LICK
  for (const b of TBTN) {
    const on = touch.held[b.code];
    ctx.globalAlpha = on ? 0.85 : 0.45; ctx.fillStyle = on ? "#9be03a" : "#6f9a2a"; ctx.strokeStyle = dark; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(b.x, b.y + (on ? 3 : 0), b.r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = on ? 1 : 0.8;
    uglyText(b.label, b.x, b.y + 8 + (on ? 3 : 0), b.r > 50 ? 24 : 19, "#fffbe0", "center", -0.03);
  }
  // pause: two little bars
  ctx.globalAlpha = 0.55; ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(PAUSE_BTN.x, PAUSE_BTN.y, PAUSE_BTN.r, 0, 7); ctx.fill();
  ctx.globalAlpha = 0.9; ctx.fillStyle = "#fffbe0"; ctx.fillRect(PAUSE_BTN.x - 8, PAUSE_BTN.y - 9, 5, 18); ctx.fillRect(PAUSE_BTN.x + 3, PAUSE_BTN.y - 9, 5, 18);
  ctx.restore();
}
const tonguePressed = () => pressed.KeyX || pressed.KeyC || pressed.ShiftLeft || pressed.ShiftRight;
const jumpPressed = () => pressed.Space || pressed.ArrowUp || pressed.KeyW || pressed.KeyZ;

// ---- squelchy sounds ----------------------------------------------------
const Sound = {
  ac: null,
  muted: false,
  unlock() {
    // on some Macs the sound's clock slowly falls behind the real clock, so sounds come later and later.
    // if that happened, throw the old sound engine away and start a fresh one (key presses call this)
    if (this.ac && this.behind() > 0.3) {
      try { this.ac.close(); } catch (e) {}
      this.ac = null; this.sfx = null; this.clock0 = null; this.restarts = (this.restarts || 0) + 1;
    }
    // iPhones: play even when the silent switch is on (like a video does, not like a ringtone)
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}
    if (!this.ac) this.ac = new (window.AudioContext || window.webkitAudioContext)();
    if (!this.sfx) {
      // all sound effects go through a volume knob and a limiter (so loud splats don't crackle)
      this.sfx = this.ac.createGain(); this.sfx.gain.value = 1.8;
      const limiter = this.ac.createDynamicsCompressor();
      limiter.threshold.value = -10; limiter.knee.value = 6; limiter.ratio.value = 8;
      this.sfx.connect(limiter).connect(this.ac.destination);
    }
    if (this.ac.state !== "running") {
      // iPhones only allow sound if it starts right inside the tap, so play a silent blip now (not later)
      try { const b = this.ac.createBufferSource(); b.buffer = this.ac.createBuffer(1, 1, 22050); b.connect(this.ac.destination); b.start(0); } catch (e) {}
      const ac = this.ac;
      ac.resume().then(() => {
        // a little "bloop" says sound is on
        if (ac === this.ac && !this.greeted) { this.greeted = true; this.bloop(0, 300, 0.15, 0.08); }
      }).catch(() => {});
    }
  },
  // how many seconds the sound's clock has fallen behind the real clock
  behind() {
    if (!this.ac || this.ac.state !== "running") { this.clock0 = null; return 0; }
    const now = performance.now() / 1000;
    if (!this.clock0) this.clock0 = { wall: now, audio: this.ac.currentTime };
    return (now - this.clock0.wall) - (this.ac.currentTime - this.clock0.audio);
  },
  // is sound actually playing? (browsers block it until you click or press a key)
  on() { return !!this.ac && this.ac.state === "running"; },
  tone(f0, f1, dur, type = "sine", vol = 0.15, at = 0) {
    if (!this.ac || this.muted) return;
    const t = this.ac.currentTime + at, o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t); o.stop(t + dur);
  },
  squelch(vol = 0.25, dur = 0.15, freq = 700) {
    if (!this.ac || this.muted) return;
    const t = this.ac.currentTime, n = Math.floor(this.ac.sampleRate * dur);
    const buf = this.ac.createBuffer(1, n, this.ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ac.createBufferSource(), f = this.ac.createBiquadFilter(), g = this.ac.createGain();
    src.buffer = buf;
    f.type = "lowpass";
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(120, t + dur);
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t);
  },
  jump() { this.tone(180, 520, 0.16, "sine", 0.18); },
  // a wet, squishy landing (squishier the harder you land)
  land(v) {
    if (!this.ac || this.muted) return;
    this.squelch(Math.min(0.35, v / 2500), 0.12, 500);
    if (v > 300) { this.slosh(0, 0.18, 900, 220, Math.min(0.3, v / 2600), 30); this.bloop(0.03, 150 + Math.random() * 90, 0.1, 0.05); }
  },
  stick() { this.squelch(0.3, 0.1, 1400); this.tone(300, 120, 0.08, "triangle", 0.08); },
  slip() { this.tone(400, 120, 0.35, "triangle", 0.08); },
  lick() { this.tone(500, 1400, 0.08, "triangle", 0.07); this.squelch(0.12, 0.05, 2200); },
  grab() { if (!this.ac || this.muted) return; this.squelch(0.28, 0.08, 1700); this.bloop(0.02, 380, 0.14, 0.07); },
  // --- wet building blocks, scheduled `at` seconds from now ---
  // a bubble popping: a quick sine that slides UP (that's what makes it sound wet)
  bloop(at, f, vol = 0.12, dur = 0.06) {
    if (!this.ac || this.muted) return;
    const ac = this.ac, t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 2.6, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t); o.stop(t + dur + 0.02);
  },
  // gurgly noise: a narrow filter sweeps through noise and wobbles fast, like goo sloshing
  slosh(at, dur, f0, f1, vol, wobble = 22) {
    if (!this.ac || this.muted) return;
    const ac = this.ac, t = ac.currentTime + at, n = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    const lfo = ac.createOscillator(), lg = ac.createGain();
    src.buffer = buf;
    f.type = "bandpass"; f.Q.value = 7;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    lfo.frequency.value = wobble; lg.gain.value = Math.min(f0, f1) * 0.5;
    lfo.connect(lg).connect(f.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t); lfo.start(t); lfo.stop(t + dur);
  },
  // a low wobbly "glorp" that sinks down
  glorp(at, f0, f1, dur, vol) {
    if (!this.ac || this.muted) return;
    const ac = this.ac, t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    const lfo = ac.createOscillator(), lg = ac.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    lfo.frequency.value = 17; lg.gain.value = f1 * 0.6;
    lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.02); lfo.stop(t + dur + 0.02);
  },
  // SPLORCH: a wet smack, a sinking glorp, a sloshy gurgle, lots of popping bubbles, then drips
  die() {
    if (!this.ac || this.muted) return;
    this.squelch(0.5, 0.18, 2200);             // the smack
    this.slosh(0, 0.55, 1600, 180, 0.6, 24);   // splorch
    this.slosh(0.12, 0.6, 500, 140, 0.5, 13);  // slower gurgle
    this.glorp(0, 260, 50, 0.6, 0.35);         // the sinking blob
    for (let i = 0; i < 14; i++) this.bloop(0.05 + Math.random() * 0.9, 180 + Math.random() * 520, 0.06 + Math.random() * 0.1, 0.04 + Math.random() * 0.05);
    for (let i = 0; i < 4; i++) this.bloop(0.8 + i * 0.18 + Math.random() * 0.1, 700 + Math.random() * 500, 0.05, 0.03); // drip... drip...
  },
  // the puddle slurps itself back together
  reform() {
    if (!this.ac || this.muted) return;
    this.slosh(0, 0.35, 160, 1400, 0.35, 18);
    for (let i = 0; i < 6; i++) this.bloop(i * 0.05, 200 + i * 90, 0.08, 0.05);
  },
  // tiny wet "pat" while rolling along the ground
  pat() {
    if (!this.ac || this.muted) return;
    this.squelch(0.16 + Math.random() * 0.06, 0.06, 700 + Math.random() * 500);
  },
  // tiny sticky "tck" while crawling on walls and ceilings
  creep() {
    if (!this.ac || this.muted) return;
    this.bloop(0, 140 + Math.random() * 120, 0.1, 0.04);
    this.squelch(0.09, 0.04, 1500 + Math.random() * 600);
  },
  // BUUURP: a low wobbly growl (after eating a snot knob)
  burp(at = 0, vol = 0.2) {
    if (!this.ac || this.muted) return;
    const ac = this.ac, t = ac.currentTime + at, len = 0.28 + Math.random() * 0.12;
    const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
    const f0 = 90 + Math.random() * 35;
    o.type = "sawtooth"; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 0.72, t + len);
    lfo.frequency.value = 26 + Math.random() * 8; lg.gain.value = 16; lfo.connect(lg).connect(o.frequency);
    f.type = "lowpass"; f.Q.value = 5; f.frequency.setValueAtTime(950, t); f.frequency.linearRampToValueAtTime(380, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
    g.gain.setValueAtTime(vol, t + len * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(f).connect(g).connect(this.sfx);
    o.start(t); lfo.start(t); o.stop(t + len + 0.02); lfo.stop(t + len + 0.02);
  },
  // pfffrrt: a tiny fart on a jump, now and then
  fart() {
    if (!this.ac || this.muted) return;
    const ac = this.ac, t = ac.currentTime, len = 0.3 + Math.random() * 0.2;
    const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
    const f0 = 75 + Math.random() * 30;
    o.type = "sawtooth"; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 1.25, t + len);
    lfo.frequency.value = 38; lg.gain.value = 30; lfo.connect(lg).connect(o.frequency);
    f.type = "lowpass"; f.Q.value = 3; f.frequency.value = 600;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(f).connect(g).connect(this.sfx);
    o.start(t); lfo.start(t); o.stop(t + len + 0.02); lfo.stop(t + len + 0.02);
    this.slosh(0, len * 0.8, 400, 150, 0.12, 40);
  },
  // a spiky ball laughing at you: "ha ha ha"
  laugh(at = 0) {
    if (!this.ac || this.muted) return;
    for (let i = 0; i < 4; i++) this.tone(520 - i * 45, 380 - i * 40, 0.1, "square", 0.05, at + i * 0.13);
  },
  yawn() { this.tone(240, 360, 0.35, "triangle", 0.08); this.tone(360, 140, 0.8, "triangle", 0.08, 0.35); },
  // a buzzy, wobbly voice (for BLEH!)
  growl(at, f0, f1, dur, vol, wobble = 20, cutoff = 1400) {
    if (!this.ac || this.muted) return;
    const ac = this.ac, t = ac.currentTime + at;
    const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
    lfo.frequency.value = wobble; lg.gain.value = f1 * 0.12; lfo.connect(lg).connect(o.frequency);
    f.type = "lowpass"; f.Q.value = 6; f.frequency.value = cutoff;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.03); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.sfx);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.02); lfo.stop(t + dur + 0.02);
  },
  // --- the gross things he does while you wait ---
  dig() { if (!this.ac || this.muted) return; this.squelch(0.14, 0.07, 900 + Math.random() * 500); this.bloop(0.03, 150 + Math.random() * 70, 0.07, 0.04); },
  flick() { if (!this.ac || this.muted) return; this.bloop(0, 900, 0.12, 0.04); this.tone(1300, 400, 0.12, "triangle", 0.05); },
  gulp() { if (!this.ac || this.muted) return; this.glorp(0, 240, 70, 0.35, 0.32); this.bloop(0.06, 120, 0.15, 0.08); },
  mmm() { this.tone(190, 175, 0.35, "triangle", 0.09); this.tone(230, 205, 0.45, "triangle", 0.09, 0.35); },
  slurp(vol = 0.28) { if (!this.ac || this.muted) return; this.slosh(0, 0.22, 300, 1600, vol, 30); this.bloop(0.13, 300 + Math.random() * 200, 0.1, 0.05); },
  screenLick() { if (!this.ac || this.muted) return; this.squelch(0.32, 0.28, 2600); this.slosh(0, 0.5, 2200, 380, 0.38, 16); this.bloop(0.32, 620, 0.09, 0.05); },
  bleh() { this.growl(0, 260, 170, 0.5, 0.16, 18); this.slosh(0.05, 0.3, 900, 300, 0.12, 30); },
  // the bored spiky balls
  whistle() { [[1180, 0], [1480, 0.2], [990, 0.42]].forEach(([f, at]) => this.tone(f, f * 1.02, 0.18, "sine", 0.045, at)); },
  ballYawn() { this.tone(260, 420, 0.3, "triangle", 0.05); this.tone(420, 150, 0.6, "triangle", 0.06, 0.3); },
  snore() { if (!this.ac || this.muted) return; this.glorp(0, 80, 60, 0.7, 0.1); },
  pop() { if (!this.ac || this.muted) return; this.bloop(0, 700, 0.14, 0.05); },
  win() { [0, 120, 240, 420].forEach((d, i) => setTimeout(() => this.tone(260 * (i + 2) / 2, 260 * (i + 2) / 2 * 1.02, 0.3, "triangle", 0.12), d)); },
};

// ---- the level ----------------------------------------------------------
let level, cols, rows, exitBox, startX, startY, stains, bgCanvas;
let knobs = []; // snot knobs: things your tongue can grab
let movers = [], levelTime = 0; // moving spiky balls, and the clock that moves them
let checkpoint = null; // the last safe spot you stood on; you come back there after a splat

function loadLevel(i) {
  const L = typeof i === "object" ? i : LEVELS[i]; // a story level number, or a random run floor
  rows = L.map.length;
  cols = Math.max(...L.map.map((r) => r.length));
  level = L.map.map((r) => r.padEnd(cols, ".").split(""));
  stains = []; knobs = [];
  if (typeof popups !== "undefined") { popups.length = 0; puffs.length = 0; }
  if (typeof hangers !== "undefined") hangers.length = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = level[r][c];
      if (ch === "S") { startX = c * T + (T - SIZE) / 2; startY = r * T + (T - SIZE); level[r][c] = "."; }
      if (ch === "E") { exitBox = { x: c * T, y: r * T, w: T, h: T }; level[r][c] = "."; }
      if (ch === "*") knobs.push({ x: c * T + T / 2, y: r * T + T / 2 }); // a snot knob you can lick
    }
  }
  bgCanvas = makeBackground(cols * T, rows * T, typeof i === "object" ? L.bg : i);
  // moving spiky balls: [col, row, col2, row2, seconds for a full trip there and back, phase 0..1]
  movers = (L.movers || []).map(([c0, r0, c1, r1, period, phase = 0]) => ({
    x0: c0 * T + T / 2, y0: r0 * T + T / 2, x1: c1 * T + T / 2, y1: r1 * T + T / 2, period, phase }));
  levelTime = 0;
  checkpoint = null;
  attempts = []; curAttempt = []; recClock = 0; replay = null;
  spawn();
}

function tileAt(c, r) {
  if (c < 0 || r < 0 || c >= cols || r >= rows) return "#";
  return level[r][c];
}
// "<" and ">" are wall blocks with spikes sticking out of one side
const isSolid = (ch) => ch === "#" || ch === "<" || ch === ">";
const solidAt = (px, py) => isSolid(tileAt(Math.floor(px / T), Math.floor(py / T)));

// does a box overlap any wall?
function boxHitsWall(x, y, w, h) {
  const c0 = Math.floor(x / T), c1 = Math.floor((x + w - 0.01) / T);
  const r0 = Math.floor(y / T), r1 = Math.floor((y + h - 0.01) / T);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (isSolid(tileAt(c, r))) return true;
  return false;
}

// ---- the slime ----------------------------------------------------------
const slime = {};
function spawn() {
  Object.assign(slime, {
    x: checkpoint ? checkpoint.x : startX, y: checkpoint ? checkpoint.y : startY, vx: 0, vy: 0,
    onGround: false, stuck: null, // null | "left" | "right" | "ceil"
    grip: 1, noRegrip: false, detachTimer: 0, dropTimer: 0, coyote: 0, jumpBuffer: 0,
    sx: 1, sy: 1, dead: false, deadTimer: 0, face: 1, blink: 0, tongue: null, invuln: 0, flinging: false,
    idle: 0, dizzy: 0, mood: null, asleep: false, sleptAt: 0, bit: null, idleTip: null, screenLick: 0, nextBit: 2, lastBit: null,
  });
}

function touching() {
  const s = slime;
  return {
    left: boxHitsWall(s.x - 1, s.y + 2, 1, SIZE - 4),
    right: boxHitsWall(s.x + SIZE, s.y + 2, 1, SIZE - 4),
    ceil: boxHitsWall(s.x + 2, s.y - 1, SIZE - 4, 1),
    floor: boxHitsWall(s.x + 2, s.y + SIZE, SIZE - 4, 1) || onPlatform(s),
  };
}

// move and stop at walls; returns which sides we bumped into
function moveSlime(dt) {
  const s = slime, hit = { x: 0, y: 0 };
  s.x += s.vx * dt;
  if (boxHitsWall(s.x, s.y, SIZE, SIZE)) {
    if (s.vx > 0) s.x = Math.floor((s.x + SIZE) / T) * T - SIZE; else s.x = Math.floor(s.x / T + 1) * T;
    hit.x = Math.sign(s.vx); s.hitVx = s.vx; s.vx = 0;
  }
  const oldBottom = s.y + SIZE;
  s.y += s.vy * dt;
  if (boxHitsWall(s.x, s.y, SIZE, SIZE)) {
    if (s.vy > 0) s.y = Math.floor((s.y + SIZE) / T) * T - SIZE; else s.y = Math.floor(s.y / T + 1) * T;
    hit.y = Math.sign(s.vy); s.hitVy = s.vy; s.vy = 0;
  }
  // jump-through platforms: you only land on them from above
  if (s.vy > 0 && s.dropTimer <= 0) {
    const newBottom = s.y + SIZE;
    for (let r = Math.ceil(oldBottom / T - 0.01); r * T <= newBottom; r++) {
      if (oldBottom <= r * T + 0.5 && platformRow(s.x, r)) {
        s.y = r * T - SIZE;
        hit.y = 1; s.hitVy = s.vy; s.vy = 0;
        break;
      }
    }
  }
  return hit;
}

// is there a jump-through platform ("=") in row r under a slime at x?
function platformRow(x, r) {
  for (let c = Math.floor((x + 2) / T); c <= Math.floor((x + SIZE - 2) / T); c++) if (tileAt(c, r) === "=") return true;
  return false;
}
function onPlatform(s) {
  const bottom = s.y + SIZE, r = Math.round(bottom / T);
  return s.dropTimer <= 0 && Math.abs(bottom - r * T) < 0.5 && platformRow(s.x, r);
}

function stick(side) {
  if (Math.random() < 0.35) comic(slime.x + SIZE / 2, slime.y - 12, ["SHLUCK!", "SPLAT!", "STICK!", "SHLORP!"]);
  const s = slime;
  s.stuck = side; s.vx = 0; s.vy = 0; s.flinging = false;
  Sound.stick();
  splat(side === "left" ? s.x : side === "right" ? s.x + SIZE : s.x + SIZE / 2, side === "ceil" ? s.y : s.y + SIZE / 2, 6);
  addStain(side);
  if (side === "ceil") { s.sx = 1.35; s.sy = 0.65; } else { s.sx = 0.6; s.sy = 1.35; }
}

// ---- the tongue ---------------------------------------------------------
// X / C / Shift: lick the nearest snot knob in reach, then get yanked to it
const TONGUE_RANGE = 250, TONGUE_SPEED = 1700, PULL_SPEED = 620;
function mouthOf(s) { return { x: s.x + SIZE / 2, y: s.y + SIZE / 2 + 5 }; }
function canSee(x0, y0, x1, y1) { // no wall in the way?
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 8);
  for (let i = 1; i < n; i++) if (solidAt(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false;
  return true;
}
function knobInReach(s) {
  const m = mouthOf(s);
  let best = null, bestScore = Infinity;
  for (const k of knobs) {
    if (k === s.lastKnob && s.lastKnobTime > 0) continue; // just let go of this one: reach for the next
    const d = Math.hypot(k.x - m.x, k.y - m.y);
    if (d > tongueRange() || !canSee(m.x, m.y, k.x, k.y)) continue;
    const score = d + ((k.x - m.x) * s.face < -10 ? 120 : 0); // rather the one you're facing
    if (score < bestScore) { bestScore = score; best = k; }
  }
  return best;
}
function lick() {
  const s = slime;
  if (s.tongue) return;
  const k = knobInReach(s);
  if (k) s.tongue = { k, len: 0, phase: "shoot" };
  else s.tongue = { k: null, len: 0, phase: "miss", dx: s.face * 0.8, dy: -0.6 }; // nothing to lick: blep
  Sound.lick();
}
function updateTongue(dt) {
  const s = slime, tg = s.tongue;
  if (tg.phase === "miss") {
    tg.len += (tg.back ? -1 : 1) * TONGUE_SPEED * 0.6 * dt;
    if (tg.len > 60) tg.back = true;
    if (tg.len <= 0) s.tongue = null;
  } else if (tg.phase === "shoot") {
    const m = mouthOf(s), d = Math.hypot(tg.k.x - m.x, tg.k.y - m.y);
    tg.len += TONGUE_SPEED * dt;
    if (tg.len >= d) { // got it! here we go
      tg.phase = "pull";
      if (s.stuck) unstick(false);
      s.onGround = false;
      Sound.grab(); Sound.burp(0.18, 0.14);
      splat(tg.k.x, tg.k.y, 5, 120, 1, 3);
      comic(tg.k.x, tg.k.y - 20, ["SLURP!", "SHLUPP!", "YOINK!", "SLORP!"], false, true);
    }
  }
}
// being yanked along the tongue; let go right at the knob and keep flying
function tonguePull(dt) {
  const s = slime, k = s.tongue.k, m = mouthOf(s);
  const dx = k.x - m.x, dy = k.y - m.y, d = Math.hypot(dx, dy);
  s.vx = (dx / d) * PULL_SPEED; s.vy = (dy / d) * PULL_SPEED;
  s.sx = 0.75; s.sy = 1.25;
  if (Math.abs(dx) > 1) s.face = Math.sign(dx);
  const hit = moveSlime(dt);
  if (d < 18 || hit.x || hit.y) {
    s.lastKnob = k; s.lastKnobTime = 0.6;
    s.tongue = null;
    s.vy -= 160; // a little fling upward as you let go
    s.wallJumping = true; // full flight, no short hop
    s.flinging = true;    // and keep your speed: you don't have to hold the arrow to make it across
    s.detachTimer = 0;
  }
}
function tongueTip(s) {
  if (s.ghost) return s.tip || null;
  if (s.idleTip) return s.idleTip; // licking something while you wait
  const tg = s.tongue;
  if (!tg) return null;
  const m = mouthOf(s);
  if (tg.phase === "miss") return { x: m.x + tg.dx * tg.len, y: m.y + tg.dy * tg.len };
  if (tg.phase === "pull") return { x: tg.k.x, y: tg.k.y };
  const dx = tg.k.x - m.x, dy = tg.k.y - m.y, d = Math.hypot(dx, dy) || 1, l = Math.min(tg.len, d);
  return { x: m.x + dx / d * l, y: m.y + dy / d * l };
}

// leap off a wall, up and away from it (side: -1 = wall on the left, 1 = on the right)
function wallJump(side) {
  const s = slime;
  s.vx = -side * 330; s.vy = -jumpPower() * 0.88; s.wallJumping = true;
}
function unstick(slipped) {
  slime.stuck = null;
  slime.detachTimer = 0.18;
  if (slipped) { slime.noRegrip = true; Sound.slip(); comic(slime.x + SIZE / 2, slime.y - 12, ["UH OH!", "NOOO!", "WHOOPS!"], false, true); }
}

function updateSlime(dt) {
  const s = slime;
  if (!s.dead) recordFrame(dt);
  if (s.dead) {
    s.deadTimer -= dt;
    if (s.deadTimer <= 0 && game.mode === "run" && game.lives <= 0) return game.runOver();
    if (s.deadTimer <= 0 && twist("goo")) game.gooY = Math.max(game.gooY, rows * T + 30); // the goo sinks back down
    if (s.deadTimer <= 0) { if (game.mode !== "run" && LEVELS[game.index].tidy) dryStains(); spawn(); slime.sx = 2.2; slime.sy = 0.15; splat(slime.x + SIZE / 2, slime.y + SIZE, 10); Sound.reform(); }
    return;
  }
  s.detachTimer -= dt;
  s.dropTimer -= dt;
  // ↓ on a jump-through platform drops you down through it
  if (!s.stuck && s.onGround && held.down() && onPlatform(s)) { s.dropTimer = 0.25; s.onGround = false; s.y += 1; }
  // while stuck, ↑ crawls, so only Space or Z jumps off
  const jumpNow = s.stuck ? (pressed.Space || pressed.KeyZ) : jumpPressed();
  s.jumpBuffer = jumpNow ? 0.12 : s.jumpBuffer - dt;
  const dir = (held.right() ? 1 : 0) - (held.left() ? 1 : 0);
  if (dir) s.face = dir;

  s.lastKnobTime = (s.lastKnobTime || 0) - dt;
  if (tonguePressed()) lick();
  if (s.tongue) updateTongue(dt);
  if (s.tongue && s.tongue.phase === "pull") tonguePull(dt);
  else if (s.stuck) {
    s.grip -= dt / gripTime();
    const wall = s.stuck !== "ceil";
    const side = s.stuck === "left" ? -1 : 1;
    if (wall) {
      s.vy = ((held.down() ? 1 : 0) - (held.up() ? 1 : 0)) * crawlSpeed();
      s.vx = side * 5; // keep pressing into the wall
    } else {
      s.vx = dir * crawlSpeed();
      s.vy = -5; // keep pressing into the ceiling
    }
    // dripping
    if (Math.random() < dt * 6) drips.push({ x: s.x + Math.random() * SIZE, y: wall ? s.y + SIZE : s.y + SIZE - 4, vy: 0, life: 2 });

    const goingUp = s.vy < 0;
    const bx = s.x, by = s.y;
    moveSlime(dt);
    s.stepDist = (s.stepDist || 0) + Math.hypot(s.x - bx, s.y - by);
    if (s.stepDist > 22) { s.stepDist = 0; Sound.creep(); }
    const t = touching();

    if (s.jumpBuffer > 0) { // leap off
      s.jumpBuffer = 0;
      unstick(false);
      if (wall) wallJump(side); else s.vy = 60;
      s.sx = 0.7; s.sy = 1.3;
      Sound.jump();
    } else if (wall && t.ceil && held.up()) { // round the corner: wall -> ceiling
      s.stuck = "ceil"; s.sx = 1.3; s.sy = 0.7; addStain("ceil");
    } else if (!wall && dir && (dir < 0 ? t.left : t.right)) { // round the corner: ceiling -> wall
      s.stuck = dir < 0 ? "left" : "right"; s.sx = 0.7; s.sy = 1.3; addStain(s.stuck);
    } else if (wall && dir === -side) { // let go by pushing away
      unstick(false); s.vx = dir * 120;
      s.wallGrace = 0.2; s.wallSide = side; // pressed the arrow a moment before SPACE? still a wall jump
    } else if (!wall && held.down()) {
      unstick(false); s.vy = 40;
    } else if (wall && !(side < 0 ? t.left : t.right)) {
      unstick(false);
      if (goingUp) { s.vy = -330; s.vx = side * 140; } // crawled over the top edge: pop up onto it
    } else if (!wall && !t.ceil) {
      unstick(false);
    } else if (wall && t.floor) {
      unstick(false);
    } else if (s.grip <= 0) {
      s.grip = 0;
      unstick(true);
    } else if (Math.random() < dt * 3) {
      addStain(s.stuck);
    }
  } else {
    // running and jumping
    const ice = s.onGround && twist("slippery");
    // flung by the tongue: if you don't steer, you keep going at running speed instead of stopping
    const target = s.flinging && !dir ? Math.sign(s.vx) * RUN : dir * RUN * (ice ? 1.25 : 1);
    // SLIPPERY: like ice. Letting go, you slide on for several tiles; turning around is slow too
    const accel = ice ? (!dir ? 200 : dir * s.vx < 0 ? 550 : 900) : s.onGround ? GROUND_ACCEL : AIR_ACCEL;
    if (s.vx < target) s.vx = Math.min(target, s.vx + accel * dt);
    else if (s.vx > target) s.vx = Math.max(target, s.vx - accel * dt);
    const grav = GRAVITY * (twist("floaty") ? 0.5 : 1); // LOW GRAVITY
    s.vy = Math.min(twist("floaty") ? 500 : 900, s.vy + grav * dt);
    if (!held.up() && !keys.Space && s.vy < -200 && !s.bouncing && !s.wallJumping) s.vy += grav * dt * 1.2; // short hop (not for wall jumps: those always go full height)

    s.coyote = s.onGround ? 0.1 : s.coyote - dt;
    s.wallGrace = (s.wallGrace || 0) - dt;
    if (s.vy >= 0) s.wallJumping = false;
    if (s.jumpBuffer > 0 && s.wallGrace > 0) {
      s.jumpBuffer = 0; s.wallGrace = 0;
      wallJump(s.wallSide);
      s.sx = 0.7; s.sy = 1.3;
      Sound.jump();
    } else if (s.jumpBuffer > 0 && s.coyote > 0) {
      s.vy = -jumpPower(); s.jumpBuffer = 0; s.coyote = 0; s.bouncing = false;
      s.sx = 0.7; s.sy = 1.35;
      Sound.jump();
      if (Math.random() < 0.12) { // pfffrt (now and then)
        Sound.fart();
        for (let i = 0; i < 5; i++) puffs.push({ x: s.x + SIZE / 2 + (Math.random() - 0.5) * 10, y: s.y + SIZE, vx: (Math.random() - 0.5) * 60, vy: 10 + Math.random() * 30, r: 4 + Math.random() * 4, life: 0.9 });
        comic(s.x + SIZE / 2 - s.face * 26, s.y + SIZE + 4, ["PFFT!", "PRRRT!", "TOOT!"], false, true);
      }
    }

    const fallSpeed = s.vy;
    const bx = s.x;
    const hit = moveSlime(dt);
    if (s.onGround) {
      s.stepDist = (s.stepDist || 0) + Math.abs(s.x - bx);
      if (s.stepDist > 30) { s.stepDist = 0; Sound.pat(); }
    }
    const t = touching();
    const wasGround = s.onGround;
    s.onGround = t.floor;

    if (hit.y > 0 && !wasGround) { // landing
      s.sx = 1 + Math.min(0.6, fallSpeed / 1400); s.sy = 1 - Math.min(0.45, fallSpeed / 1800);
      if (fallSpeed > 650) { s.vy = -fallSpeed * BOUNCE; s.onGround = false; s.bouncing = true; }
      else s.bouncing = false;
      Sound.land(fallSpeed);
      splat(s.x + SIZE / 2, s.y + SIZE, Math.min(10, fallSpeed / 90));
      if (fallSpeed > BIG_FALL) { // a big fall: a comic word, and you're dizzy for a moment
        comic(s.x + SIZE / 2, s.y - 12, s.bouncing ? ["BOING!", "SPROING!", "BOINK!"] : ["SPLORT!", "FLUMP!", "SPLUT!", "SPLOT!"]);
        s.dizzy = 1.4;
      }
      addStain("floor");
    }
    if (s.onGround) {
      s.flinging = false;
      s.grip = Math.min(1, s.grip + GRIP_REFILL * dt); s.noRegrip = false;
      if (safeSpot(s.x, s.y)) checkpoint = { x: s.x, y: s.y };
    }

    // grab walls and ceilings
    const canGrip = !s.onGround && !s.noRegrip && s.detachTimer <= 0 && s.grip > 0.05;
    if (canGrip) {
      if (t.ceil && (hit.y < 0 || held.up())) stick("ceil");
      else if (t.left && (hit.x < 0 || held.left())) stick("left");
      else if (t.right && (hit.x > 0 || held.right())) stick("right");
    }
  }

  updateMood(s, dt, dir);

  // wobble back to round
  s.sx += (1 - s.sx) * Math.min(1, dt * 10);
  s.sy += (1 - s.sy) * Math.min(1, dt * 10);
  if (s.stuck === "ceil") { s.sx = Math.max(s.sx, 1.2); s.sy = Math.min(s.sy, 0.8); }
  else if (s.stuck) { s.sx = Math.min(s.sx, 0.8); s.sy = Math.max(s.sy, 1.15); }

  // spikes (RUBBERY: right after a bounce you can't get hurt for a moment)
  s.invuln = Math.max(0, (s.invuln || 0) - dt);
  if (s.invuln > 0) { if (overlap(s.x, s.y, SIZE, SIZE, exitBox)) game.finishLevel(); return; }
  const c0 = Math.floor(s.x / T) - 1, c1 = Math.floor((s.x + SIZE) / T) + 1;
  const r0 = Math.floor(s.y / T), r1 = Math.floor((s.y + SIZE) / T);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const box = spikeBox(tileAt(c, r), c, r);
    if (box && overlap(s.x, s.y, SIZE, SIZE, box)) return hurt();
  }
  const ball = moverHit(s.x, s.y, SIZE, SIZE, levelTime);
  if (ball) {
    hurt();
    if (s.dead) { // got you! the ball laughs
      ball.laughUntil = game.time + 2;
      const p = moverPos(ball, levelTime);
      setTimeout(() => comic(p.x, p.y - 30, ["HAHA!", "HEHEHE!", "HA HA HA!"], false, true), 350);
      Sound.laugh(0.4);
    }
    return;
  }
  if (twist("goo") && s.y + SIZE > game.gooY + 8) return die(); // into the toxic goo
  // the drain
  if (overlap(s.x, s.y, SIZE, SIZE, exitBox)) game.finishLevel();
  if (s.y > rows * T + 100) die();
}

// ---- the slime's face: what it feels right now --------------------------
// standing still with no keys pressed: after 2 seconds he does something gross, then another,
// and after a while he falls asleep
const IDLE_FIRST = 2, IDLE_GAP = 1.0, IDLE_SLEEP = 16, BUBBLE = 2.6;
const BITS = { pick: 2.8, eat: 3.4, puddle: 3.2, screen: 3.6, wall: 2.9, burp: 2.1, yawn: 1.9 }; // how long each one takes
function dangerNear(s) {
  const c0 = Math.floor((s.x - 34) / T), c1 = Math.floor((s.x + SIZE + 34) / T);
  const r0 = Math.floor((s.y - 30) / T), r1 = Math.floor((s.y + SIZE + 40) / T);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if ("^v<>".includes(tileAt(c, r))) return true;
  for (const m of movers) { const p = moverPos(m, levelTime); if (Math.hypot(p.x - s.x - SIZE / 2, p.y - s.y - SIZE / 2) < 95) return true; }
  return twist("goo") && game.gooY - (s.y + SIZE) < 70;
}
// a bit of goo on the floor next to him, that his tongue can reach
function findPuddle(s) {
  const cx = s.x + SIZE / 2, fy = s.y + SIZE;
  let best = null;
  for (const st of stains) {
    const dx = Math.abs(st.x - cx);
    if (dx > 28 && dx < 85 && Math.abs(st.y - fy) < 12 && st.r > 3 && canSee(cx, s.y + SIZE / 2, st.x, st.y - 3) && (!best || dx < Math.abs(best.x - cx))) best = st;
  }
  return best;
}
// a wall right next to him (where his tongue touches it), or null
function wallNear(s) {
  const y = s.y + SIZE / 2;
  for (const side of [s.face, -s.face]) for (let d = 1; d <= 34; d += 3) {
    const px = side > 0 ? s.x + SIZE + d : s.x - d;
    if (solidAt(px, y)) { const c = Math.floor(px / T); return { side, x: side > 0 ? c * T : (c + 1) * T, y }; }
  }
  return null;
}
function startBit(s) {
  const puddle = findPuddle(s), wall = wallNear(s);
  const can = Object.keys(BITS).filter((id) => id !== s.lastBit && (id !== "puddle" || puddle) && (id !== "wall" || wall));
  const id = pick(can);
  s.lastBit = id;
  s.bit = { id, p: 0, dur: BITS[id], puddle, wall };
  if (id === "puddle") s.face = Math.sign(puddle.x - s.x - SIZE / 2) || s.face;
  if (id === "wall") s.face = wall.side;
}
function stopBit(s) { s.bit = null; s.idleTip = null; s.screenLick = 0; }
// things that happen part way through a bit (sounds, comic words, goo)
function bitEvents(s, b, at) {
  const cx = s.x + SIZE / 2, top = s.y - 14;
  if (b.id === "pick" || b.id === "eat") {
    if ([0.3, 0.8, 1.3, 1.8].includes(at) && (b.id === "pick" || at < 1.6)) Sound.dig();
    if (b.id === "pick" && at === 2.5) {
      Sound.flick(); comic(cx + s.face * 20, top, ["FLICK!", "PTOO!"], false, true);
      goo.push({ x: cx + s.face * 6, y: s.y + 6, px: cx, py: s.y + 6, vx: s.face * 240, vy: -220, r: 2.5, life: 2 });
    }
    if (b.id === "eat" && at === 1.6) Sound.pop();
    if (b.id === "eat" && at === 2.5) { Sound.gulp(); comic(cx, top, ["GULP!", "*GULP*"], false, true); }
    if (b.id === "eat" && at === 2.9) { Sound.mmm(); comic(cx + 14, top - 10, ["MMM!", "YUM!", "TASTY!"], false, true); }
  }
  if (b.id === "puddle") {
    if ([0.5, 0.9, 1.3, 1.7].includes(at)) { Sound.slurp(); b.puddle.r *= 0.72; }
    if (at === 2.0) { b.puddle.r = 0; comic(cx, top, ["SLURP!", "SLORP!"], false, true); }
    if (at === 2.4) {
      Sound.burp(0, 0.24); comic(cx + 10, top - 10, ["BURP!", "BUUURP!"], false, true);
      for (let i = 0; i < 4; i++) puffs.push({ x: cx + s.face * 8, y: s.y + 16, vx: s.face * (30 + Math.random() * 40), vy: -20 - Math.random() * 30, r: 3 + Math.random() * 3, life: 1 });
    }
  }
  if (b.id === "screen") {
    if (at === 0.6 || at === 1.3) {
      Sound.screenLick();
      if (at === 0.6) comic(cx, top - 6, ["SHLLLRP!", "SLUUURP!"], false, true);
      // a big wet smear left on the "glass"
      const sx = cx - camX, sy = s.y + SIZE / 2 - camY;
      for (let i = 0; i < 3; i++) screenGoo.push({ x: sx + (Math.random() - 0.5) * 70, y: sy - 50 + Math.random() * 50, r: 26 + Math.random() * 26, slide: 6 + Math.random() * 10, drip: 0, life: 4 + Math.random(), seed: Math.random() * 100 });
    }
    if (at === 2.3) comic(cx, top, ["HEHE!", "*smooch*"], false, true);
  }
  if (b.id === "wall") {
    if (at === 0.4 || at === 0.8) Sound.slurp(0.2);
    if (at === 1.35) {
      Sound.bleh(); comic(cx - s.face * 6, top, ["BLEH!", "BLEEEH!", "YUCK!"], false, true);
      stains.push({ x: b.wall.x, y: b.wall.y + (Math.random() - 0.5) * 6, r: 5 });
    }
  }
  if (b.id === "burp" && at === 0.65) {
    Sound.burp(0, 0.32); comic(cx, top, ["BUUURP!", "BURRRP!"], true);
    for (let i = 0; i < 7; i++) puffs.push({ x: cx + s.face * 6, y: s.y + 16, vx: s.face * (20 + Math.random() * 70), vy: -30 - Math.random() * 40, r: 4 + Math.random() * 4, life: 1.2 });
  }
  if (b.id === "yawn" && at === 0) { Sound.yawn(); comic(cx, top, ["YAAAWN", "*yawn*"], false, true); }
}
const BIT_TIMES = [0, 0.3, 0.4, 0.5, 0.6, 0.65, 0.8, 0.9, 1.3, 1.35, 1.6, 1.7, 1.8, 2.0, 2.3, 2.4, 2.5, 2.9];
function updateMood(s, dt, dir) {
  s.dizzy = Math.max(0, (s.dizzy || 0) - dt);
  const anyKey = Object.values(keys).some(Boolean);
  const scared = dangerNear(s);
  const idleNow = s.onGround && !anyKey && !dir && !s.tongue && !s.stuck && Math.abs(s.vx) < 5 && !scared;
  const before = s.idle || 0;
  if (!idleNow) {
    if (s.asleep) comic(s.x + SIZE / 2, s.y - 14, ["HUH?!", "WHA?!", "I'M UP!"], false, true);
    s.idle = 0; s.nextBit = IDLE_FIRST; s.asleep = false; stopBit(s);
  } else {
    s.idle = before + dt;
    if (s.idle > IDLE_SLEEP && !s.bit) { // (he finishes what he's doing first)
      if (!s.asleep) { s.asleep = true; s.sleptAt = s.idle; }
      // asleep: a snot bubble grows, then pops; a snore now and then
      const a = Math.max(0, before - s.sleptAt) % BUBBLE, b = (s.idle - s.sleptAt) % BUBBLE;
      if (before > s.sleptAt && b < a) { Sound.pop(); splat(s.x + SIZE / 2 + s.face * 4, s.y + SIZE / 2, 4, 90, 1, 2); }
      if (before > s.sleptAt && a < BUBBLE * 0.3 && b >= BUBBLE * 0.3) Sound.snore();
    } else if (!s.bit && s.idle >= (s.nextBit || IDLE_FIRST)) {
      startBit(s);
      bitEvents(s, s.bit, 0);
    } else if (s.bit) {
      const b = s.bit, p0 = b.p;
      b.p += dt;
      for (const at of BIT_TIMES) if (at > 0 && p0 < at && b.p >= at) bitEvents(s, b, at);
      // where his tongue is for the licking bits
      const m = mouthOf(s), reach = (k) => Math.max(0, Math.min(1, k));
      s.idleTip = null;
      if (b.id === "puddle" && b.p < 2.1) {
        const out = reach(b.p / 0.35) * (b.p > 1.9 ? reach((2.1 - b.p) / 0.2) : 1), lap = Math.sin(b.p * 16) * 3;
        s.idleTip = { x: m.x + (b.puddle.x - m.x) * out, y: m.y + (b.puddle.y - 2 + lap - m.y) * out };
      }
      if (b.id === "wall" && b.p < 1.3) {
        const out = reach(b.p / 0.3) * (b.p > 1.1 ? reach((1.3 - b.p) / 0.2) : 1), lap = Math.sin(b.p * 14) * 5;
        s.idleTip = { x: m.x + (b.wall.x - m.x) * out, y: m.y + (b.wall.y - 10 + lap * 1.6 - m.y) * out }; // dragging it up and down the wall
      }
      s.screenLick = b.id === "screen" ? Math.max(0, 1 - Math.abs(b.p - 0.75) / 0.3, 1 - Math.abs(b.p - 1.45) / 0.3) : 0;
      if (b.id === "burp" && b.p < 0.65) { s.sx = 1 + b.p * 0.5; s.sy = 1 - b.p * 0.15; } // puffing up...
      if (b.p >= b.dur) { stopBit(s); s.nextBit = s.idle + IDLE_GAP; }
    }
  }
  // the face, most important first
  const near = (b) => b && Math.hypot(b.x + b.w / 2 - s.x - SIZE / 2, b.y + b.h / 2 - s.y - SIZE / 2) < 110;
  s.mood = s.stuck && s.grip < 0.35 ? "panting"
    : s.dizzy > 0 ? "dizzy"
    : scared ? "scared"
    : s.asleep ? "asleep"
    : s.bit ? s.bit.id
    : near(exitBox) ? "smug"
    : null;
  updateBoredBalls(s);
}
// spiky balls near you get bored when you stand still: one whistles, the next one yawns
function updateBoredBalls(s) {
  if (s.idle < IDLE_FIRST || s.asleep) return;
  let best = null, bd = 230;
  movers.forEach((m, i) => { const p = moverPos(m, levelTime), d = Math.hypot(p.x - s.x - SIZE / 2, p.y - s.y - SIZE / 2); if (d < bd) { bd = d; best = m; best.i = i; } });
  if (best && game.time - (best.boredAt || -9) > 3.2) {
    best.boredAt = game.time;
    if (best.i % 2) Sound.ballYawn(); else Sound.whistle();
  }
}

// the part of a spike tile that hurts (forgiving: only the pointy tips)
function spikeBox(ch, c, r) {
  if (ch === "^") return { x: c * T + 5, y: r * T + 14, w: T - 10, h: T - 14 };
  if (ch === "v") return { x: c * T + 5, y: r * T, w: T - 10, h: T - 14 };
  if (ch === ">") return { x: c * T + T, y: r * T + 6, w: 9, h: T - 12 }; // spikes poking out of the wall's right side
  if (ch === "<") return { x: c * T - 9, y: r * T + 6, w: 9, h: T - 12 }; // ...and out of its left side
  return null;
}

// where a moving spiky ball is at level time t (glides back and forth, slowing at the ends)
function moverPos(m, t) {
  const u = (1 - Math.cos(2 * Math.PI * (t / m.period + m.phase))) / 2;
  return { x: m.x0 + (m.x1 - m.x0) * u, y: m.y0 + (m.y1 - m.y0) * u };
}
const MOVER_R = 13;     // how big the ball looks (without spikes)
const MOVER_HIT = 12;   // how close is too close (a bit forgiving)
function moverHit(px, py, w, h, t) { // which spiky ball is touching this box (or null)
  for (const m of movers) {
    const p = moverPos(m, t);
    const nx = Math.max(px, Math.min(p.x, px + w)), ny = Math.max(py, Math.min(p.y, py + h));
    if ((p.x - nx) ** 2 + (p.y - ny) ** 2 < MOVER_HIT * MOVER_HIT) return m;
  }
  return null;
}
const moverHits = (px, py, w, h, t) => !!moverHit(px, py, w, h, t);
// is this spot anywhere near a spiky ball's path? (you shouldn't come back to life there)
function nearMoverPath(x, y) {
  const cx = x + SIZE / 2, cy = y + SIZE / 2;
  for (const m of movers) {
    const dx = m.x1 - m.x0, dy = m.y1 - m.y0, len2 = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((cx - m.x0) * dx + (cy - m.y0) * dy) / len2));
    if (Math.hypot(cx - (m.x0 + dx * k), cy - (m.y0 + dy * k)) < 60) return true;
  }
  return false;
}

// standing here is safe if there are no spikes right next to you
function safeSpot(x, y) {
  const c0 = Math.floor(x / T) - 1, c1 = Math.floor((x + SIZE) / T) + 1, r = Math.floor((y + SIZE / 2) / T);
  for (let c = c0; c <= c1; c++) for (let rr = r - 1; rr <= r + 1; rr++) {
    const ch = tileAt(c, rr);
    if ("^v<>".includes(ch)) return false;
  }
  return !nearMoverPath(x, y);
}

function overlap(x, y, w, h, b) { return x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y; }
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

// touched something pointy: RUBBERY bounces you off it, otherwise it's a splat
function hurt() {
  const s = slime;
  if (game.mode === "run" && game.shield > 0) {
    game.shield--;
    if (s.stuck) unstick(false);
    s.tongue = null;
    s.vy = -620; s.vx = -s.vx * 0.5; s.sx = 1.5; s.sy = 0.6; s.invuln = 1.0;
    s.wallJumping = true; s.onGround = false;
    Sound.squelch(0.35, 0.12, 1800); Sound.tone(200, 700, 0.15, "sine", 0.15);
    comic(s.x + SIZE / 2, s.y - 14, ["BOING!", "SPROING!", "BOINK!"], true);
    splat(s.x + SIZE / 2, s.y + SIZE / 2, 12);
    return;
  }
  die();
}
function die() {
  const s = slime;
  if (s.dead) return;
  recordFrame(0, true); endAttempt(true);
  s.dead = true; s.deadTimer = 1.5; s.stuck = null; s.tongue = null;
  game.deaths++;
  if (game.mode === "run") game.lives--;
  Sound.die();
  const cx = s.x + SIZE / 2, cy = s.y + SIZE / 2;
  // a big burst of sticky goo, plus some big wobbly chunks
  splat(cx, cy, 90, 480, 3, 8);
  splat(cx, cy, 8, 300, 8, 13);
  // a fat puddle of slime right where it happened (covers the spikes)
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.random() * 30;
    stains.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * 0.6, r: 6 + Math.random() * 12, a: 0.75 });
  }
  // the googly eyes pop out and bounce away
  for (const [dir, rad] of [[-1, 5.5], [1, 4]]) {
    eyes.push({ x: cx + dir * 5, y: cy - 4, vx: dir * (90 + Math.random() * 140), vy: -380 - Math.random() * 200, r: rad, spin: 0, life: 2.6 });
  }
  // goo splattered on the screen itself
  for (let i = 0; i < 6 + Math.floor(Math.random() * 4); i++) {
    screenGoo.push({ x: 60 + Math.random() * (W - 120), y: 40 + Math.random() * (H - 140), r: 18 + Math.random() * 40,
      slide: 8 + Math.random() * 25, drip: 0, life: 2.6 + Math.random(), seed: Math.random() * 100 });
  }
  comic(cx, s.y - 14, ["SPLAT!", "SPLORCH!", "SQUELCH!", "BLEEEH!", "KA-SPLOOSH!", "GROSS!"], true);
  game.shake = 0.45;
}

// ---- goo: particles, drips and stains ----------------------------------
const goo = [], drips = [], popups = [], eyes = [], hangers = [], screenGoo = [], puffs = [];
// comic-book sound words that pop up: comic(x, y, ["SPLAT!", ...]). big = with a jagged burst behind it.
// small ones don't pile up on top of each other (force skips that)
const COMIC_COLORS = ["#f4e04a", "#ff9a3a", "#9be03a", "#ff78b0", "#78dcff"];
let comicCool = 0;
function comic(x, y, words, big = false, force = false) {
  if (!big && !force && comicCool > 0) return;
  comicCool = 0.35;
  const life = big ? 1.4 : 1.0;
  popups.push({ x, y, text: pick(words), life, max: life, big, tilt: (Math.random() - 0.5) * 0.5, color: pick(COMIC_COLORS) });
}
function splat(x, y, n, speed = 260, rMin = 2, rMax = 6) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * speed;
    goo.push({ x, y, px: x, py: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, r: rMin + Math.random() * (rMax - rMin), life: 1.2 + Math.random() * 0.8 });
  }
}
function addStain(where) {
  const s = slime;
  let x = s.x + SIZE / 2, y = s.y + SIZE / 2;
  if (where === "left") x = s.x; else if (where === "right") x = s.x + SIZE;
  else if (where === "ceil") y = s.y; else y = s.y + SIZE;
  stains.push({ x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 10, r: 4 + Math.random() * 7 });
  if (stains.length > 500) stains.shift();
}
// levels marked "tidy" (the narrow ones) clean up a bit before every new try: goo on the spikes goes away
// so you can see them, and the rest dries to a few faint marks (marks from older tries disappear)
function dryStains() {
  const nearSpike = (st) => {
    const c0 = Math.floor((st.x - st.r - 16) / T), c1 = Math.floor((st.x + st.r + 16) / T);
    const r0 = Math.floor((st.y - st.r) / T), r1 = Math.floor((st.y + st.r) / T);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if ("^v<>".includes(tileAt(c, r))) return true;
    return false;
  };
  stains = stains.filter((st) => !st.dry && !nearSpike(st) && Math.random() < 0.4);
  for (const st of stains) { st.dry = true; st.a = 0.3; st.r = Math.min(st.r, 8); }
}
function updateGoo(dt) {
  // goo flies, and sticks wherever it lands
  for (const p of goo) {
    p.px = p.x; p.py = p.y;
    p.vy += GRAVITY * 0.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    if (solidAt(p.x, p.y)) {
      const hitCeiling = p.vy < 0 && !solidAt(p.x, p.py);
      stains.push({ x: p.x, y: p.y, r: p.r * 1.6, a: 0.7 });
      if (stains.length > 900) stains.shift();
      // big blobs that hit a ceiling hang there, stretch, and drip
      if (hitCeiling) {
        hangers.push({ x: p.x, y: Math.floor(p.y / T + 1) * T, len: 0, max: 8 + Math.random() * 16, speed: 6 + Math.random() * 10, r: Math.min(5, p.r) });
      }
      p.life = 0;
    }
  }
  for (const h of hangers) {
    h.len += h.speed * dt;
    if (h.len >= h.max) { drips.push({ x: h.x, y: h.y + h.len, vy: 0, life: 2 }); h.len = 0; h.max = 8 + Math.random() * 16; h.left = (h.left || 3) - 1; }
  }
  for (let i = hangers.length - 1; i >= 0; i--) if (hangers[i].left === 0 || hangers.length > 60) hangers.splice(i, 1);
  // the eyeballs bounce and roll
  for (const e of eyes) {
    e.vy += GRAVITY * dt; e.x += e.vx * dt; e.life -= dt;
    if (solidAt(e.x + Math.sign(e.vx) * e.r, e.y)) e.vx *= -0.6;
    e.y += e.vy * dt;
    if (solidAt(e.x, e.y + e.r)) { e.y = Math.floor((e.y + e.r) / T) * T - e.r; e.vy = Math.abs(e.vy) > 120 ? -e.vy * 0.5 : 0; e.vx *= 0.92; }
    if (solidAt(e.x, e.y - e.r) && e.vy < 0) e.vy = -e.vy * 0.3;
    e.spin += e.vx * dt * 0.15;
  }
  // goo on the screen slides down and fades
  for (const g of screenGoo) { g.y += g.slide * dt; g.drip += (g.slide * 1.5 + 10) * dt; g.life -= dt; }
  for (const d of drips) {
    d.vy += GRAVITY * 0.5 * dt; d.y += d.vy * dt; d.life -= dt;
    if (solidAt(d.x, d.y)) { stains.push({ x: d.x, y: d.y, r: 2 + Math.random() * 3 }); d.life = 0; }
  }
  for (const p of popups) { p.y -= 30 * dt; p.life -= dt; }
  comicCool -= dt;
  for (const p of puffs) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.95; p.vy -= 20 * dt; p.r += 14 * dt; p.life -= dt; }
  for (const arr of [goo, drips, popups, eyes, screenGoo, puffs]) for (let i = arr.length - 1; i >= 0; i--) if (arr[i].life <= 0) arr.splice(i, 1);
}

// ---- deliberately ugly drawing ------------------------------------------
// a tiny seeded random, so the wobbly lines "boil" in a few fixed frames
function rnd(a, b) { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }
let boil = 0; // changes a few times a second

function wobblyRect(x, y, w, h, seed, amt = 2.5) {
  const j = (k) => (rnd(seed + k, boil) - 0.5) * amt * 2;
  ctx.beginPath();
  ctx.moveTo(x + j(1), y + j(2));
  ctx.lineTo(x + w + j(3), y + j(4));
  ctx.lineTo(x + w + j(5), y + h + j(6));
  ctx.lineTo(x + j(7), y + h + j(8));
  ctx.closePath();
}

function makeBackground(w, h, n) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const palettes = [["#c9c255", "#8f9a3a"], ["#c98f9f", "#7d5a6e"], ["#8fb7a4", "#5e6f4b"], ["#a8b4c9", "#4f5a6e"], ["#b5d06a", "#5d7a2a"], ["#c9a06a", "#6e4f33"], ["#b0a0c9", "#5a4a6e"]];
  const [a, b] = palettes[n % palettes.length];
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, a); grad.addColorStop(1, b);
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  // stains, cracks and badly drawn eyeballs on the back wall
  for (let i = 0; i < (w * h) / 9000; i++) {
    const x = rnd(i, n + 1) * w, y = rnd(i, n + 2) * h, r = 10 + rnd(i, n + 3) * 50;
    g.fillStyle = `rgba(${60 + rnd(i, 9) * 60}, ${50 + rnd(i, 8) * 40}, 20, ${0.08 + rnd(i, 7) * 0.12})`;
    g.beginPath();
    for (let k = 0; k <= 10; k++) {
      const ang = (k / 10) * Math.PI * 2, rr = r * (0.6 + rnd(i, k + 20) * 0.6);
      k ? g.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr) : g.moveTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr);
    }
    g.fill();
  }
  g.strokeStyle = "rgba(40, 30, 10, 0.35)"; g.lineWidth = 2;
  for (let i = 0; i < (w * h) / 40000; i++) {
    let x = rnd(i, 50 + n) * w, y = rnd(i, 60 + n) * h;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (rnd(i, k + 70) - 0.5) * 50; y += rnd(i, k + 80) * 30; g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < (w * h) / 60000; i++) {
    const x = rnd(i, 90 + n) * w, y = rnd(i, 95 + n) * h, r = 6 + rnd(i, 99) * 10;
    g.fillStyle = "rgba(255,255,240,0.25)"; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = "rgba(30,20,10,0.35)"; g.beginPath(); g.arc(x + r * 0.3, y + r * 0.2, r * 0.4, 0, 7); g.fill();
  }
  return c;
}

function drawTiles(camX, camY) {
  const c0 = Math.max(0, Math.floor(camX / T)), c1 = Math.min(cols - 1, Math.floor((camX + W) / T));
  const r0 = Math.max(0, Math.floor(camY / T)), r1 = Math.min(rows - 1, Math.floor((camY + H) / T));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const ch = level[r][c], x = c * T, y = r * T, seed = c * 31 + r * 17;
    if (isSolid(ch)) {
      const shade = 100 + rnd(c, r) * 30;
      ctx.fillStyle = `rgb(${shade + 15}, ${shade}, ${shade - 35})`;
      wobblyRect(x, y, T, T, seed, 1.5); ctx.fill();
      ctx.fillStyle = "rgba(60, 40, 20, 0.35)";
      for (let k = 0; k < 3; k++) ctx.fillRect(x + rnd(seed, k) * 26, y + rnd(seed, k + 5) * 26, 4, 3);
      // grass-ish fuzz on top edges, lumpy shading on the bottom
      if (!isSolid(tileAt(c, r - 1))) {
        ctx.fillStyle = twist("slippery") ? "#9fe4f2" : "#6b8f22"; // SLIPPERY: wet, shiny tops
        wobblyRect(x, y - 3, T, 7, seed + 3, 2); ctx.fill();
        if (twist("slippery")) { ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.fillRect(x + 4 + rnd(seed, 1) * 14, y - 2, 8, 2); }
      }
      if (!isSolid(tileAt(c, r + 1))) { ctx.fillStyle = "rgba(40,25,10,0.4)"; ctx.fillRect(x, y + T - 5, T, 5); }
      ctx.strokeStyle = "#3b2f1e"; ctx.lineWidth = 2.5;
      wobblyRect(x, y, T, T, seed, 1.5); ctx.stroke();
      if (ch !== "#") { // spikes sticking out of the side of this block
        const fx = ch === ">" ? x + T : x, d = ch === ">" ? 1 : -1;
        ctx.fillStyle = "#d8d8c8"; ctx.strokeStyle = "#5a1010"; ctx.lineWidth = 2;
        for (let k = 0; k < 3; k++) {
          const by = y + k * 10.6, j = (rnd(seed + k, boil) - 0.5) * 3;
          ctx.beginPath(); ctx.moveTo(fx, by); ctx.lineTo(fx + d * (13 + j), by + 5.3 + j); ctx.lineTo(fx, by + 10.6);
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = "#9a1d1d"; // a bit of red on the tips. gross.
          ctx.beginPath(); ctx.arc(fx + d * (10 + j), by + 5.3 + j, 2, 0, 7); ctx.fill();
          ctx.fillStyle = "#d8d8c8";
        }
      }
    } else if (ch === "*") { // a snot knob: lick it to get yanked over
      const kx = x + T / 2, ky = y + T / 2, wob = Math.sin(game.time * 3 + c) * 1.5;
      const target = !slime.dead && game.state === "playing" ? knobInReach(slime) : null;
      const reach = target && target.x === kx && target.y === ky; // only the one your tongue would grab
      if (reach) { // glows when your tongue can reach it
        ctx.strokeStyle = `rgba(190, 255, 120, ${0.5 + 0.3 * Math.sin(game.time * 8)})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(kx, ky, 15, 0, 7); ctx.stroke();
      }
      ctx.fillStyle = "#b5c83a"; ctx.strokeStyle = "#3d4a10"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(kx, ky + wob * 0.3, 9 + wob * 0.3, 8 - wob * 0.3, 0, 0, 7); ctx.fill(); ctx.stroke();
      // a drip hanging off it
      ctx.fillStyle = "#b5c83a";
      ctx.beginPath(); ctx.ellipse(kx + 2, ky + 10 + wob, 2.5, 4 + wob, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,230,0.6)";
      ctx.beginPath(); ctx.ellipse(kx - 3, ky - 3, 3, 1.8, -0.5, 0, 7); ctx.fill();
    } else if (ch === "=") { // a rickety jump-through plank
      ctx.fillStyle = "#a0773c"; wobblyRect(x, y, T, 11, seed, 1.5); ctx.fill();
      ctx.strokeStyle = "#3b2f1e"; ctx.lineWidth = 2.5; wobblyRect(x, y, T, 11, seed, 1.5); ctx.stroke();
      ctx.fillStyle = "#3b2f1e"; ctx.beginPath(); ctx.arc(x + 6, y + 5.5, 1.6, 0, 7); ctx.arc(x + T - 6, y + 5.5, 1.6, 0, 7); ctx.fill();
      if (tileAt(c - 1, r) !== "=") { ctx.strokeStyle = "rgba(60,40,20,0.6)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 4, y + 11); ctx.lineTo(x + 1, y + 20); ctx.stroke(); }
      if (tileAt(c + 1, r) !== "=") { ctx.strokeStyle = "rgba(60,40,20,0.6)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + T - 4, y + 11); ctx.lineTo(x + T - 1, y + 22); ctx.stroke(); }
    } else if (ch === "^" || ch === "v") {
      // every spike tile is drawn like "^", just turned to point the right way
      ctx.save();
      ctx.translate(x + T / 2, y + T / 2);
      ctx.rotate(ch === "v" ? Math.PI : 0);
      const lx = -T / 2, ly = -T / 2;
      ctx.fillStyle = "#d8d8c8"; ctx.strokeStyle = "#5a1010"; ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        const bx = lx + k * 10.6, j = (rnd(seed + k, boil) - 0.5) * 3;
        ctx.beginPath(); ctx.moveTo(bx, ly + T); ctx.lineTo(bx + 5.3 + j, ly + 10 + j); ctx.lineTo(bx + 10.6, ly + T);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#9a1d1d"; // a bit of red on the tips. gross.
        ctx.beginPath(); ctx.arc(bx + 5.3 + j, ly + 13 + j, 2, 0, 7); ctx.fill();
        ctx.fillStyle = "#d8d8c8";
      }
      ctx.restore();
    }
  }
}

// ANGRY BALLS: every ball goes much faster, and a ball pops up and down in the biggest spike pits
function angryBalls(floor) {
  floor.movers = floor.movers.map(([c0, r0, c1, r1, period, phase]) => [c0, r0, c1, r1, period / 1.8, phase]);
  const row = floor.map[10], pits = [];
  for (let c = 0; c < row.length; c++) if (row[c] === "^") {
    let e = c; while (row[e + 1] === "^") e++;
    if (e - c + 1 >= 4) pits.push([c, e]);
    c = e;
  }
  for (const [a, b] of pits.slice(0, 4)) floor.movers.push([Math.floor((a + b) / 2), 5, Math.floor((a + b) / 2), 9, 2.2, Math.random()]);
}

// moving spiky balls, with a faint dotted line showing where they go
function drawMovers(lt) {
  for (const m of movers) {
    ctx.strokeStyle = "rgba(60, 30, 20, 0.35)"; ctx.lineWidth = 3; ctx.setLineDash([3, 7]); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(m.x0, m.y0); ctx.lineTo(m.x1, m.y1); ctx.stroke();
    ctx.setLineDash([]); ctx.lineCap = "butt";
    const p = moverPos(m, lt), spin = lt * 4;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(spin);
    // spikes
    ctx.fillStyle = "#d8d8c8"; ctx.strokeStyle = "#5a1010"; ctx.lineWidth = 2;
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2, b = 0.32;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - b) * MOVER_R, Math.sin(a - b) * MOVER_R);
      ctx.lineTo(Math.cos(a) * (MOVER_R + 9), Math.sin(a) * (MOVER_R + 9));
      ctx.lineTo(Math.cos(a + b) * MOVER_R, Math.sin(a + b) * MOVER_R);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // a lumpy, mouldy body
    ctx.fillStyle = "#6e5a3a"; ctx.strokeStyle = "#2b1d10"; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let k = 0; k <= 14; k++) {
      const a = (k / 14) * Math.PI * 2, rr = MOVER_R * (0.92 + 0.1 * rnd(k, 3));
      k ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(120, 160, 40, 0.6)"; // mould spots
    ctx.beginPath(); ctx.arc(-4, 3, 3.5, 0, 7); ctx.arc(5, -4, 2.5, 0, 7); ctx.fill();
    ctx.restore();
    drawBallFace(m, p);
  }
}
// a face that doesn't spin: angry, an evil grin when you get close, and it laughs when it gets you
function drawBallFace(m, p) {
  const laughing = (m.laughUntil || 0) > game.time;
  const dx = slime.x + SIZE / 2 - p.x, dy = slime.y + SIZE / 2 - p.y, close = !slime.dead && Math.hypot(dx, dy) < 120;
  const x = p.x, y = p.y + (laughing ? Math.sin(game.time * 40) * 1.5 : 0);
  const dark = "#2b1d10";
  // bored: you've been standing still for a while and it's close by
  const bored = !laughing && game.state === "playing" && slime.idle > IDLE_FIRST && !slime.asleep && Math.hypot(dx, dy) < 230;
  if (bored) return drawBoredBall(m, x, y, dark);
  for (const side of [-1, 1]) {
    const ex = x + side * 5, ey = y - 3;
    if (laughing) { // eyes squeezed shut with laughter, and tears
      ctx.strokeStyle = dark; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ex, ey + 1.5, 3, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      ctx.fillStyle = "#9fd8ff"; ctx.beginPath(); ctx.arc(ex + side * 3, ey + 3 + (game.time * 20 % 6), 1.4, 0, 7); ctx.fill();
      continue;
    }
    ctx.fillStyle = "#f4f0d0"; ctx.strokeStyle = dark; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(ex, ey, 3.6, 0, 7); ctx.fill(); ctx.stroke();
    const d = Math.hypot(dx, dy) || 1;
    ctx.fillStyle = "#9a1d1d"; ctx.beginPath(); ctx.arc(ex + dx / d * 1.4, ey + dy / d * 1.4, 1.7, 0, 7); ctx.fill();
    ctx.strokeStyle = dark; ctx.lineWidth = 2.2; // angry eyebrows, slanting down to the middle
    ctx.beginPath(); ctx.moveTo(ex + side * 4.5, ey - 6.5); ctx.lineTo(ex - side * 3, ey - 3.5); ctx.stroke();
  }
  ctx.strokeStyle = dark; ctx.lineWidth = 1.5;
  if (laughing) { // HA HA HA: a big open mouth
    const open = 3 + Math.abs(Math.sin(game.time * 20)) * 2.5;
    ctx.fillStyle = "#3a0a0a"; ctx.beginPath(); ctx.moveTo(x - 6, y + 3); ctx.quadraticCurveTo(x, y + 3 + open * 2, x + 6, y + 3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e86a6a"; ctx.beginPath(); ctx.ellipse(x, y + 3 + open, 2.5, 1.3, 0, 0, 7); ctx.fill();
  } else if (close) { // an evil grin full of teeth
    ctx.fillStyle = "#f4f0d0"; ctx.beginPath(); ctx.moveTo(x - 7, y + 2); ctx.quadraticCurveTo(x, y + 10, x + 7, y + 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); for (let k = -1; k <= 1; k++) { ctx.moveTo(x + k * 3, y + 3); ctx.lineTo(x + k * 3, y + 6.5); } ctx.stroke();
  } else { // a grumpy frown with gritted teeth
    ctx.fillStyle = "#f4f0d0"; ctx.beginPath(); ctx.rect(x - 5, y + 3, 10, 4); ctx.fill(); ctx.stroke();
    ctx.beginPath(); for (let k = -1; k <= 1; k++) { ctx.moveTo(x + k * 2.5, y + 3); ctx.lineTo(x + k * 2.5, y + 7); } ctx.stroke();
  }
}

// RISING GOO: a bubbling green lake that creeps up from below
function drawRisingGoo(t) {
  const top = game.gooY, x0 = camX - 20, x1 = camX + W + 20;
  ctx.fillStyle = "rgba(120, 205, 40, 0.88)"; ctx.strokeStyle = "#2f4a0c"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x0, rows * T + 200);
  for (let x = x0; x <= x1; x += 16) ctx.lineTo(x, top + Math.sin(x * 0.05 + t * 3) * 4 + Math.sin(x * 0.13 - t * 5) * 2);
  ctx.lineTo(x1, rows * T + 200); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(220, 255, 160, 0.7)"; // bubbles
  for (let i = 0; i < 14; i++) {
    const bx = x0 + ((i * 97 + t * 30) % (W + 40)), by = top + 10 + ((i * 53) % 40) - ((t * 20 + i * 7) % 20);
    ctx.beginPath(); ctx.arc(bx, by, 2 + (i % 3), 0, 7); ctx.fill();
  }
}

function drawExit(t) {
  const b = exitBox, cx = b.x + T / 2, cy = b.y + T / 2 + 4;
  ctx.fillStyle = "#4a3a20"; ctx.strokeStyle = "#1e160a"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(cx, cy, 18, 14, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#120c04"; ctx.beginPath(); ctx.ellipse(cx, cy + 1, 12, 9, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = "#8a8a7a"; ctx.lineWidth = 2;
  for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(cx + k * 5, cy - 8); ctx.lineTo(cx + k * 5, cy + 9); ctx.stroke(); }
  // stink lines
  ctx.strokeStyle = "rgba(120,140,40,0.7)"; ctx.lineWidth = 2;
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const yy = cy - 14 - i * 5 - ((t * 20) % 10), xx = cx - 10 + k * 10 + Math.sin(i + t * 4 + k) * 3;
      i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy);
    }
    ctx.stroke();
  }
  ctx.font = `bold 13px ${FONT}`; ctx.fillStyle = "#2a1a08"; ctx.textAlign = "center";
  ctx.save(); ctx.translate(cx, b.y - 22); ctx.rotate(-0.12); ctx.fillText("EXIT?", 0, 0); ctx.restore();
}

function drawSlime(t, s = slime) {
  if (s.dead) return;
  // the tongue: long, green and slimy
  const tip = tongueTip(s);
  // the tongue goes behind him, except when he licks something while waiting (then it's in front)
  const drawTongue = () => {
    const m = mouthOf(s), mx = (m.x + tip.x) / 2, my2 = (m.y + tip.y) / 2 + 6 + Math.sin(t * 30) * 2;
    // a crooked, wiggly tongue: points along a sagging curve, pushed sideways in a wobbly zigzag
    const len = Math.hypot(tip.x - m.x, tip.y - m.y) || 1, nx = -(tip.y - m.y) / len, ny = (tip.x - m.x) / len;
    const pts = [];
    for (let k = 0; k <= 18; k++) {
      const u = k / 18, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
      const bend = Math.sin(u * Math.PI) * (5 + len * 0.02) * Math.sin(u * 13 - t * 22) + Math.sin(u * 31 + 2) * 1.5 * Math.sin(u * Math.PI);
      pts.push([a * m.x + b * mx + c * tip.x + nx * bend, a * m.y + b * my2 + c * tip.y + ny * bend]);
    }
    const curve = (oy = 0) => { ctx.beginPath(); pts.forEach(([px, py], k) => k ? ctx.lineTo(px, py + oy) : ctx.moveTo(px, py + oy)); ctx.stroke(); };
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = "#2f4a0c"; ctx.lineWidth = 9; curve();          // dark outline
    ctx.strokeStyle = "#8fd13a"; ctx.lineWidth = 6; curve();          // slimy green
    ctx.strokeStyle = "rgba(230, 255, 180, 0.55)"; ctx.lineWidth = 1.8; curve(-1.5); // wet shine
    ctx.lineCap = "butt"; ctx.lineJoin = "miter";
    // a fat gloopy blob on the end, with a drip hanging off it
    const wob = Math.sin(t * 20) * 1.2;
    ctx.fillStyle = "#8fd13a"; ctx.strokeStyle = "#2f4a0c"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(tip.x + 1, tip.y + 6 + wob, 2.5, 4 + wob, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(tip.x, tip.y, 6.5 + wob * 0.4, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(230, 255, 180, 0.7)";
    ctx.beginPath(); ctx.ellipse(tip.x - 2, tip.y - 2.5, 2.2, 1.3, -0.5, 0, 7); ctx.fill();
  };
  if (tip && !s.idleTip) drawTongue();
  const cx = s.x + SIZE / 2;
  // which upgrade look to wear: cards pass one in; in a run your slime wears this floor's upgrade
  const look = s.look !== undefined ? s.look : (s === slime && game.mode === "run" && game.state !== "title" ? game.activePerk : null);
  if (look === "crawler") { // FAST CRAWLER: six little scuttling legs
    ctx.lineCap = "round";
    const step = Math.sin(t * (Math.abs(s.vx) + Math.abs(s.vy) > 20 ? 30 : 4));
    for (const [col, w] of [["#2f4a0c", 4.5], ["#8fd13a", 2.2]]) { // dark outline, then green
      ctx.strokeStyle = col; ctx.lineWidth = w;
      for (const side of [-1, 1]) for (let k = 0; k < 3; k++) {
        const lx = cx + side * (3 + k * 5), ly = s.y + SIZE - 6, kick = (k % 2 ? step : -step) * 2;
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.quadraticCurveTo(lx + side * 9, ly + 4 + kick, lx + side * 13, ly + 12 + kick); ctx.stroke();
      }
    }
    ctx.lineCap = "butt";
  }
  // stick to the surface you're on: squash toward it
  let ax = cx, ay = s.y + SIZE; // anchor point that stays put when squashing
  if (s.stuck === "left") { ax = s.x; ay = s.y + SIZE / 2; }
  else if (s.stuck === "right") { ax = s.x + SIZE; ay = s.y + SIZE / 2; }
  else if (s.stuck === "ceil") { ax = cx; ay = s.y; }
  const r = SIZE / 2 + 3;
  const grip = s.grip;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.scale(s.sx, s.sy);
  if (look === "bouncy") { const b = Math.sin(t * 10) * 0.06; ctx.scale(1 + b, 1 - b); } // BOUNCY: always going boing-boing
  const ox = cx - ax, oy = s.y + SIZE / 2 - ay;
  // body: a lumpy, boiling blob
  ctx.beginPath();
  for (let k = 0; k <= 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const rr = r * (1 + 0.07 * Math.sin(a * 3 + t * 7) + 0.05 * Math.sin(a * 5 - t * 5) + (rnd(k, boil) - 0.5) * 0.06);
    const px = ox + Math.cos(a) * rr, py = oy + Math.sin(a) * rr;
    k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
  // the slime goes pale and sickly as its grip runs out
  const g1 = Math.round(170 + 50 * grip), r1 = Math.round(150 - 60 * grip), b1 = Math.round(60 - 20 * grip);
  if (look === "rubbery") { // RUBBERY: shiny pink rubber, like a squeaky toy
    ctx.fillStyle = "#f2709e"; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#7a1d3a"; ctx.stroke();
    ctx.strokeStyle = "rgba(122, 29, 58, 0.5)"; ctx.lineWidth = 2; // a rubber seam around the middle
    ctx.beginPath(); ctx.ellipse(ox, oy + 2, r * 0.95, r * 0.35, 0, 0.15, Math.PI - 0.15); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath(); ctx.ellipse(ox - 6, oy - 8, 6, 3.5, -0.5, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(ox + 7, oy - 9, 1.8, 0, 7); ctx.fill();
  } else if (look === "bouncy") { // BOUNCY: a shiny green bouncy ball, with stripes like a rubber ball
    ctx.fillStyle = `rgb(${r1 - 20}, ${Math.min(255, g1 + 15)}, ${b1})`; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#2f4a0c"; ctx.stroke();
    ctx.save(); ctx.clip();
    ctx.strokeStyle = "rgba(47, 100, 12, 0.75)"; ctx.lineWidth = 3.5; // two curved stripes around the ball
    ctx.beginPath(); ctx.ellipse(ox, oy + 3, r * 1.05, r * 0.45, 0, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = "rgba(200, 245, 120, 0.8)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(ox, oy + 7, r * 1.05, r * 0.45, 0, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "rgba(255, 255, 240, 0.9)"; // a big glossy shine
    ctx.beginPath(); ctx.ellipse(ox - 6, oy - 8, 5.5, 3.2, -0.5, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(ox + 6, oy - 10, 1.6, 0, 7); ctx.fill();
  } else {
    // EXTRA STICKY: a darker, gloopier green
    ctx.fillStyle = look === "sticky" ? `rgb(${r1 - 50}, ${g1 - 45}, ${b1})` : `rgb(${r1}, ${g1}, ${b1})`;
    ctx.fill();
    ctx.lineWidth = look === "sticky" ? 4 : 3; ctx.strokeStyle = "#2f4a0c"; ctx.stroke();
    // blotches and a shine
    ctx.fillStyle = "rgba(60, 110, 10, 0.45)";
    ctx.beginPath(); ctx.arc(ox - 6, oy + 6, 4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(ox + 7, oy + 8, 2.5, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,255,230,0.6)";
    ctx.beginPath(); ctx.ellipse(ox - 5, oy - 8, 4, 2.5, -0.5, 0, 7); ctx.fill();
  }
  if (look === "sticky") { // ...with thick goo strands dripping off the bottom
    ctx.fillStyle = `rgb(${r1 - 50}, ${g1 - 45}, ${b1})`; ctx.strokeStyle = "#2f4a0c"; ctx.lineWidth = 2;
    for (const [dx, sp] of [[-7, 3.1], [1, 2.3], [8, 3.7]]) {
      const len = 5 + (Math.sin(t * sp + dx) + 1) * 4;
      ctx.beginPath(); ctx.moveTo(ox + dx - 3, oy + r - 4); ctx.lineTo(ox + dx - 1.5, oy + r + len);
      ctx.arc(ox + dx, oy + r + len, 2.6, Math.PI, 0, true); ctx.lineTo(ox + dx + 3, oy + r - 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  ctx.restore();

  // the face: mismatched googly eyes and a mouth that show how he feels
  const mood = s === slime && game.state === "playing" ? s.mood : null;
  drawFace(t, s, cx, look, grip, mood);
  if (tip && s.idleTip) drawTongue();
  const my = s.y + SIZE / 2 + 6 * s.sy;
  if (look === "tongue" && !tip && !s.bit && mood !== "yawn" && mood !== "panting" && mood !== "asleep") {
    // LONG TONGUE: like a lizard, his tongue slides out... wiggles... and slurps back in, over and over
    const c = (t * 0.9) % 1; // one in-and-out every ~1.1 seconds
    const out = c < 0.2 ? c / 0.2 : c < 0.45 ? 1 : c < 0.6 ? 1 - (c - 0.45) / 0.15 : 0;
    if (out > 0) {
      const len = out * 16, wig = c > 0.2 && c < 0.45 ? Math.sin(t * 40) * 2 : 0;
      const x0 = cx + s.face * 3, y0 = my + 1, x1 = x0 + s.face * len, y1 = y0 + len * 0.25 + wig;
      ctx.lineCap = "round";
      ctx.strokeStyle = "#2f4a0c"; ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, y0 + 2 - wig, x1, y1); ctx.stroke();
      ctx.strokeStyle = "#8fd13a"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, y0 + 2 - wig, x1, y1); ctx.stroke();
      ctx.lineCap = "butt";
      ctx.fillStyle = "#8fd13a"; ctx.strokeStyle = "#2f4a0c"; ctx.lineWidth = 1.5; // a gloopy tip
      ctx.beginPath(); ctx.arc(x1, y1, 2.2 + out, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(230, 255, 180, 0.7)"; ctx.beginPath(); ctx.arc(x1 - 0.8, y1 - 1, 0.9, 0, 7); ctx.fill();
    }
  }
  if (look === "bouncy" && !s.stuck) { // ...and green "boing" lines under him
    const k = (Math.sin(t * 10) + 1) / 2, by = s.y + SIZE + 3;
    ctx.strokeStyle = `rgba(143, 209, 58, ${0.35 + k * 0.5})`; ctx.lineWidth = 2; ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(cx + side * (13 + k * 3), by - 4, 5 + k * 2, side < 0 ? Math.PI * 0.55 : Math.PI * 0.05, side < 0 ? Math.PI * 0.95 : Math.PI * 0.45); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + side * (5 + k * 2), by + 1); ctx.lineTo(cx + side * (9 + k * 4), by + 4); ctx.stroke();
    }
    ctx.lineCap = "butt";
  }
  if (look === "life") { // EXTRA LIFE: a floating heart
    const hx = cx, hy = s.y - 10 + Math.sin(t * 3) * 2, k = 1.1;
    ctx.fillStyle = "#e8405a"; ctx.strokeStyle = "#5a1020"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(hx, hy + 6 * k);
    ctx.bezierCurveTo(hx - 9 * k, hy, hx - 6 * k, hy - 7 * k, hx, hy - 3 * k);
    ctx.bezierCurveTo(hx + 6 * k, hy - 7 * k, hx + 9 * k, hy, hx, hy + 6 * k);
    ctx.fill(); ctx.stroke();
  }

  // grip meter, only while hanging on (or recovering)
  if (!s.ghost && (s.stuck || grip < 1)) {
    const bw = 34, bx = cx - bw / 2, by = s.y - 16;
    ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.fillRect(bx - 2, by - 2, bw + 4, 8);
    ctx.fillStyle = grip > 0.5 ? "#7ee03a" : grip > 0.25 ? "#e8c832" : (Math.floor(t * 10) % 2 ? "#e03a3a" : "#ff9a9a");
    ctx.fillRect(bx, by, bw * grip, 4);
  }
}

// the slime's face. mood: null | "scared" | "dizzy" | "panting" | "smug" | "asleep"
// or one of the gross things he does while waiting: "pick" | "eat" | "puddle" | "screen" | "wall" | "burp" | "yawn"
function drawFace(t, s, cx, look, grip, mood) {
  const ey = s.y + SIZE / 2 - 4 * s.sy, my = s.y + SIZE / 2 + 6 * s.sy;
  const bp = s.bit && mood === s.bit.id ? s.bit.p : 0; // how far into the bit he is
  const happyEyes = mood === "smug" || (mood === "eat" && bp > 2.5) || (mood === "puddle" && bp > 2.05) || (mood === "screen" && (s.screenLick > 0.2 || bp > 2.1)) || (mood === "burp" && bp > 0.75);
  const squeezed = mood === "yawn" || (mood === "wall" && bp > 1.35);
  const dark = "#2f4a0c", body = look === "rubbery" ? "#f2709e" : "#8fd13a";
  let lookX = Math.max(-2.5, Math.min(2.5, s.vx / 80 + (s.stuck ? 0 : s.face))), lookY = Math.max(-2.5, Math.min(2.5, s.vy / 200));
  s.blink = (t % 3.7 < 0.12);
  const closedLine = (ex, rad, up) => { // a closed eye: a curved line (up = happy ^)
    ctx.strokeStyle = dark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ex, ey + (up ? 2 : -2), rad * 0.8, up ? Math.PI * 1.15 : 0.15 * Math.PI, up ? Math.PI * 1.85 : 0.85 * Math.PI); ctx.stroke();
  };
  for (const [dx, rad0] of [[-5, 5.5], [5, 4]]) {
    const ex = cx + dx * s.sx;
    let rad = rad0;
    if (mood === "asleep") { closedLine(ex, rad, false); continue; }
    if (happyEyes) { closedLine(ex, rad, true); continue; }
    if (squeezed) { // squeezed shut: > <
      ctx.strokeStyle = dark; ctx.lineWidth = 2; const k = dx < 0 ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(ex - k * 3, ey - 3); ctx.lineTo(ex + k * 2, ey); ctx.lineTo(ex - k * 3, ey + 3); ctx.stroke();
      continue;
    }
    if (mood === "scared" || (mood === "burp" && bp < 0.75)) rad *= mood === "burp" ? 1.15 : 1.3;
    ctx.fillStyle = "#fffef0"; ctx.strokeStyle = dark; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(ex, ey, rad, 0, 7); ctx.fill(); ctx.stroke();
    if (mood === "dizzy") { // spinning spiral eyes
      ctx.strokeStyle = "#111"; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let k = 0; k <= 20; k++) { const a = k * 0.7 + t * 14 * (dx < 0 ? 1 : -1), rr = (k / 20) * rad * 0.85; k ? ctx.lineTo(ex + Math.cos(a) * rr, ey + Math.sin(a) * rr) : ctx.moveTo(ex, ey); }
      ctx.stroke(); continue;
    }
    if (s.blink && mood !== "scared") { ctx.fillStyle = dark; ctx.fillRect(ex - rad, ey - 1, rad * 2, 2); continue; }
    let px = lookX * (rad / 5.5), py = lookY * (rad / 5.5), pr = rad * 0.45;
    if (mood === "scared") { pr = rad * 0.22; px += (Math.random() - 0.5) * 1.2; py += (Math.random() - 0.5) * 1.2; } // tiny trembling pupils
    if (mood === "pick" || mood === "eat") { px = -Math.sign(dx) * rad * 0.4 + s.face * 0.5; py = mood === "eat" && bp > 1.6 ? -rad * 0.1 : rad * 0.3; } // cross-eyed, looking at the finger (and the booger)
    if (mood === "puddle") { px = s.face * rad * 0.4; py = rad * 0.45; } // looking down at the goo
    if (mood === "wall") { px = s.face * rad * 0.5; py = 0; }
    if (mood === "screen") { px = 0; py = 0; pr = rad * 0.55; } // looking right at YOU
    if (mood === "burp") { px = 0; py = 0; pr = rad * 0.3; }
    if (mood === "panting") py = rad * 0.35;
    ctx.fillStyle = "#111";
    ctx.beginPath(); ctx.arc(ex + px, ey + py, pr, 0, 7); ctx.fill();
    if (mood === "panting") { // heavy, tired eyelids
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(ex, ey, rad, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = dark; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ex - rad, ey); ctx.lineTo(ex + rad, ey); ctx.stroke();
    }
  }
  // the mouth
  ctx.strokeStyle = dark; ctx.lineWidth = 2; ctx.fillStyle = "#3a1a10";
  ctx.beginPath();
  if (mood === "scared") { // a wobbly, scared zigzag
    for (let k = 0; k <= 6; k++) { const x = cx - 6 + k * 2, y = my + 1 + (k % 2 ? -1.6 : 1.6) + Math.sin(t * 40) * 0.5; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
  } else if (mood === "dizzy") { // a woozy wavy line
    for (let k = 0; k <= 10; k++) { const x = cx - 6 + k * 1.2, y = my + 1 + Math.sin(k * 1.2 + t * 8) * 1.8; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
  } else if (mood === "panting") { // open, gasping, tongue out
    const open = 2.5 + (Math.sin(t * 16) + 1) * 1.8;
    ctx.ellipse(cx, my + 1, 4, open, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e86a8a"; ctx.beginPath(); ctx.ellipse(cx + 1, my + 1 + open * 0.6, 2.6, 2, 0, 0, 7); ctx.fill();
  } else if (mood === "yawn") { // a huuuge yawn
    const open = 3 + Math.min(1, bp * 2) * 4 * Math.min(1, (BITS.yawn - bp) * 3);
    ctx.ellipse(cx, my + 1, 5, open, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else if (mood === "eat" && bp > 2.15 && bp < 2.5) { // open wide...
    ctx.ellipse(cx + s.face, my + 1, 4.5, 4.5, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else if (mood === "eat" && bp >= 2.5) { // ...chew chew
    const ch = Math.sin(bp * 22) * 1.5;
    ctx.moveTo(cx - 5, my); ctx.quadraticCurveTo(cx + 1, my + 4 + ch, cx + 6, my - 1); ctx.stroke();
  } else if ((mood === "puddle" && bp < 2.05) || (mood === "wall" && bp < 1.3) || (mood === "screen" && s.screenLick > 0)) { // tongue out
    ctx.ellipse(cx + s.face * 1.5, my + 1, 3, 2.5, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else if (mood === "wall") { // BLEH: mouth open, tongue hanging out, shaking his head
    const shake = Math.sin(t * 40) * 1.2;
    ctx.ellipse(cx + shake, my + 1, 4.5, 3, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#8fd13a"; ctx.strokeStyle = dark; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(cx + shake + 1, my + 6, 2.8, 4.5, 0.2, 0, 7); ctx.fill(); ctx.stroke();
  } else if (mood === "burp" && bp < 0.65) { // cheeks full of burp
    ctx.moveTo(cx - 3, my + 1); ctx.lineTo(cx + 4, my + 1); ctx.stroke();
    ctx.fillStyle = body; ctx.lineWidth = 1.5;
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + side * 8, my - 1, 2 + bp * 4, 0, 7); ctx.fill(); ctx.stroke(); }
  } else if (mood === "burp" && bp < 1.05) { // BUUURP
    ctx.ellipse(cx, my + 1, 5, 5, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else if (mood === "asleep") { // a little "o", breathing
    ctx.arc(cx + 1, my + 1, 1.6 + Math.sin(t * 2) * 0.5, 0, 7); ctx.stroke();
  } else if (mood === "smug" || happyEyes || mood === "screen") { // a big lopsided grin with one tooth
    ctx.moveTo(cx - 7, my - 2); ctx.quadraticCurveTo(cx, my + 7, cx + 8, my - 4); ctx.quadraticCurveTo(cx + 1, my + 2, cx - 7, my - 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fffef0"; ctx.fillRect(cx - 1, my - 0.5, 3, 3);
  } else if (s.stuck && grip < 0.35) {
    ctx.moveTo(cx - 5, my + 2); ctx.quadraticCurveTo(cx, my - 3, cx + 5, my + 2); ctx.stroke();
  } else { ctx.moveTo(cx - 5, my); ctx.quadraticCurveTo(cx + 1, my + 5, cx + 6, my - 1); ctx.stroke(); }

  // extras around the head
  const top = s.y + SIZE / 2 - (SIZE / 2 + 3) * s.sy;
  if (mood === "dizzy") { // little stars going round
    for (let k = 0; k < 3; k++) {
      const a = t * 6 + k * 2.1, x = cx + Math.cos(a) * 14, y = top - 3 + Math.sin(a) * 4;
      ctx.fillStyle = "#f4e04a"; ctx.strokeStyle = "#5a4a10"; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const b = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? 1.5 : 3.5; i ? ctx.lineTo(x + Math.cos(b) * rr, y + Math.sin(b) * rr) : ctx.moveTo(x + Math.cos(b) * rr, y + Math.sin(b) * rr); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  if (mood === "scared" || mood === "panting") { // he sweats slime: gloopy green drops, stretching as they fall
    for (let k = 0; k < 2; k++) {
      const ph = (t * 1.4 + k * 0.5) % 1, x = cx + (k ? 1 : -1) * (18 + ph * 5), y = top + 4 + ph * 14, st = 1 + ph * 0.8;
      ctx.globalAlpha = Math.min(1, (1 - ph) * 2);
      ctx.fillStyle = body; ctx.strokeStyle = dark; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(x, y - 5 * st); ctx.quadraticCurveTo(x + 4, y + 1, x, y + 3.5); ctx.quadraticCurveTo(x - 4, y + 1, x, y - 5 * st); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(240, 255, 200, 0.8)"; ctx.beginPath(); ctx.arc(x - 1, y, 1, 0, 7); ctx.fill(); // wet shine
    }
    ctx.globalAlpha = 1;
  }
  const pulled = mood === "pick" ? 2.2 : 1.6; // when the booger comes out
  const fingerGone = mood === "pick" ? bp > 2.7 : bp > 2.5;
  if ((mood === "pick" || mood === "eat") && !fingerGone) { // a little slime finger digging between the eyes
    const dig = bp < pulled ? Math.sin(bp * 9) * 1.5 : 0, out = bp > pulled ? Math.min(1, (bp - pulled) * 5) : 0;
    let fx = cx + s.face * 1, fy = ey + 4 + dig - out * 4;
    if (mood === "eat" && bp > pulled) { // hold it up and look at it... then into the mouth
      const toMouth = Math.max(0, Math.min(1, (bp - 2.3) / 0.2));
      fx = cx + s.face * (9 - toMouth * 8); fy = ey - 3 + toMouth * (my - ey + 3);
    }
    const bx = cx + s.face * 12, by = s.y + SIZE - 4;
    ctx.lineCap = "round";
    ctx.strokeStyle = dark; ctx.lineWidth = 5.5; ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + s.face * 6, fy + 6, fx, fy); ctx.stroke();
    ctx.strokeStyle = body; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + s.face * 6, fy + 6, fx, fy); ctx.stroke();
    ctx.lineCap = "butt";
    if (out > 0 && !(mood === "pick" && bp > 2.5)) { ctx.fillStyle = "#b6e04a"; ctx.strokeStyle = dark; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(fx, fy - 2, 2.2, 0, 7); ctx.fill(); ctx.stroke(); } // got one
  }
  if (mood === "asleep") {
    // a snot bubble that grows... and pops
    const ph = ((s.idle - (s.sleptAt || IDLE_SLEEP)) % BUBBLE) / BUBBLE, r = 2 + ph * ph * 10;
    const bx = cx + s.face * (3 + r * 0.7), by = ey + 4;
    ctx.fillStyle = "rgba(190, 240, 120, 0.45)"; ctx.strokeStyle = "rgba(60, 110, 10, 0.8)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(bx, by, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.beginPath(); ctx.arc(bx - r * 0.35, by - r * 0.35, r * 0.22, 0, 7); ctx.fill();
    // Z z z floating up
    for (let k = 0; k < 3; k++) {
      const ph2 = ((s.idle - (s.sleptAt || IDLE_SLEEP)) * 0.6 + k / 3) % 1;
      ctx.globalAlpha = Math.min(1, (1 - ph2) * 2);
      uglyText("Z", cx - s.face * (8 + ph2 * 14), top - 4 - ph2 * 26, 9 + ph2 * 8, "#fffbe0", "center", -0.2);
    }
    ctx.globalAlpha = 1;
  }
}

// a bored spiky ball: half-asleep eyes; it whistles a little tune (♪) or does a big yawn
function drawBoredBall(m, x, y, dark) {
  const since = game.time - (m.boredAt || -9), yawner = movers.indexOf(m) % 2 === 1, yawning = yawner && since < 1.1;
  for (const side of [-1, 1]) {
    const ex = x + side * 5, ey = y - 3;
    if (yawning) { ctx.strokeStyle = dark; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ex - 3, ey); ctx.lineTo(ex + 3, ey); ctx.stroke(); continue; }
    ctx.fillStyle = "#f4f0d0"; ctx.strokeStyle = dark; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(ex, ey, 3.6, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#9a1d1d"; ctx.beginPath(); ctx.arc(ex + 0.5, ey - (yawner ? 0 : 1.5), 1.7, 0, 7); ctx.fill(); // rolling its eyes up
    ctx.fillStyle = "#6e5a3a"; ctx.beginPath(); ctx.arc(ex, ey, 3.8, Math.PI, 0); ctx.fill(); // heavy, bored eyelids
    ctx.strokeStyle = dark; ctx.beginPath(); ctx.moveTo(ex - 3.8, ey); ctx.lineTo(ex + 3.8, ey); ctx.stroke();
  }
  ctx.strokeStyle = dark; ctx.lineWidth = 1.5; ctx.fillStyle = "#3a0a0a";
  if (yawning) { // a big slow yawn
    const open = Math.sin(Math.min(1, since / 1.1) * Math.PI) * 5 + 1;
    ctx.beginPath(); ctx.ellipse(x, y + 5, 4, open, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else if (!yawner) { // pursed lips, whistling
    ctx.beginPath(); ctx.arc(x + 2, y + 5, 1.8, 0, 7); ctx.fill(); ctx.stroke();
    if (since < 1.4) for (let k = 0; k < 3; k++) { // little music notes floating away
      const ph = since / 1.4 - k * 0.2;
      if (ph < 0 || ph > 1) continue;
      ctx.globalAlpha = 1 - ph;
      uglyText(k % 2 ? "♫" : "♪", x + 12 + ph * 16 + k * 4, y - 6 - ph * 22, 12, "#fffbe0", "center", 0.2);
    }
    ctx.globalAlpha = 1;
  } else { ctx.beginPath(); ctx.moveTo(x - 4, y + 5); ctx.lineTo(x + 4, y + 5); ctx.stroke(); } // a flat, bored mouth
}

// he licks the screen: a huge slimy tongue squished flat against the glass, wiping side to side
function drawScreenLick(t, k, sx, sy) {
  const w = 70 * k + 10, h = 95 * k + 10, x = sx + Math.sin(t * 9) * 26 * k, y = sy - 30 - 40 * k;
  ctx.save();
  ctx.globalAlpha = Math.min(1, k * 1.5);
  ctx.fillStyle = "#8fd13a"; ctx.strokeStyle = "#2f4a0c"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(sx - 12, sy + 10);
  ctx.quadraticCurveTo(x - w, y + h * 0.3, x - w * 0.8, y - h * 0.4);
  ctx.quadraticCurveTo(x, y - h * 0.9, x + w * 0.8, y - h * 0.4);
  ctx.quadraticCurveTo(x + w, y + h * 0.3, sx + 12, sy + 10);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "rgba(47, 74, 12, 0.6)"; ctx.lineWidth = 4; // the groove down the middle
  ctx.beginPath(); ctx.moveTo(x, y - h * 0.55); ctx.quadraticCurveTo(x + 4, y, sx, sy); ctx.stroke();
  ctx.fillStyle = "rgba(240, 255, 200, 0.7)"; // wet shine and bumps
  ctx.beginPath(); ctx.ellipse(x - w * 0.4, y - h * 0.35, w * 0.18, h * 0.08, -0.6, 0, 7); ctx.fill();
  for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.arc(x + (rnd(i, 5) - 0.5) * w * 1.1, y - h * 0.3 + rnd(i, 6) * h * 0.5, 2.5, 0, 7); ctx.fill(); }
  ctx.restore();
}

function drawGoo() {
  for (const st of stains) {
    ctx.fillStyle = `rgba(110, 170, 40, ${st.a || 0.5})`;
    ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, 7); ctx.fill();
  }
  // shiny highlights on the fresh, thick goo
  ctx.fillStyle = "rgba(230, 255, 180, 0.35)";
  for (const st of stains) if (st.a && st.r > 8) { ctx.beginPath(); ctx.arc(st.x - st.r * 0.3, st.y - st.r * 0.3, st.r * 0.25, 0, 7); ctx.fill(); }
  // stretchy hanging goo
  ctx.fillStyle = "#8fd13a"; ctx.strokeStyle = "#8fd13a";
  for (const h of hangers) {
    ctx.lineWidth = h.r * 0.8;
    ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(h.x, h.y + h.len); ctx.stroke();
    ctx.beginPath(); ctx.arc(h.x, h.y + h.len, h.r * 0.7 + h.len * 0.06, 0, 7); ctx.fill();
  }
  // flying goo, stretched along its path
  for (const p of goo) {
    ctx.globalAlpha = Math.min(1, p.life * 2);
    ctx.lineWidth = p.r * 1.6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(p.px, p.py); ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1; ctx.lineCap = "butt";
  for (const d of drips) { ctx.beginPath(); ctx.ellipse(d.x, d.y, 2.5, 4 + Math.min(6, d.vy / 60), 0, 0, 7); ctx.fill(); }
  // loose eyeballs
  for (const e of eyes) {
    ctx.globalAlpha = Math.min(1, e.life * 2);
    ctx.fillStyle = "#fffef0"; ctx.strokeStyle = "#2f4a0c"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(200, 40, 40, 0.7)"; ctx.lineWidth = 0.8; // bloodshot!
    for (let k = 0; k < 3; k++) { const a = e.spin + k * 2.1; ctx.beginPath(); ctx.moveTo(e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r); ctx.lineTo(e.x + Math.cos(a + 0.4) * e.r * 0.5, e.y + Math.sin(a + 0.4) * e.r * 0.5); ctx.stroke(); }
    ctx.fillStyle = "#111";
    ctx.beginPath(); ctx.arc(e.x + Math.cos(e.spin) * e.r * 0.45, e.y + Math.sin(e.spin) * e.r * 0.45, e.r * 0.45, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // fart clouds
  for (const p of puffs) {
    ctx.fillStyle = `rgba(160, 190, 70, ${Math.min(0.5, p.life * 0.7)})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
}

// comic words: they pop in big, wobble, then fade
function drawPopups() {
  ctx.textAlign = "center"; ctx.lineJoin = "round";
  for (const p of popups) {
    const max = p.max || 1.2, age = max - p.life, size = p.big ? 30 : 20;
    const pop = age < 0.1 ? 0.3 + age / 0.1 * 1.1 : age < 0.2 ? 1.4 - (age - 0.1) / 0.1 * 0.4 : 1; // overshoot, then settle
    ctx.save();
    ctx.globalAlpha = Math.min(1, p.life * 3);
    ctx.translate(p.x, p.y); ctx.rotate((p.tilt || 0) + Math.sin(age * 16) * 0.05); ctx.scale(pop, pop);
    ctx.font = `bold ${size}px ${FONT}`;
    if (p.big) { // a jagged comic-book burst behind the word
      const w = ctx.measureText(p.text).width / 2 + 16, h = size * 0.95;
      ctx.beginPath();
      for (let k = 0; k <= 22; k++) {
        const a = (k / 22) * Math.PI * 2, rr = k % 2 ? 0.74 : 1 + 0.08 * Math.sin(k * 7.3);
        const px = Math.cos(a) * w * rr, py = Math.sin(a) * h * rr - size * 0.3;
        k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = "#fffbe0"; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = "#2a1a08"; ctx.stroke();
    }
    ctx.lineWidth = size / 4; ctx.strokeStyle = "#2a1a08"; ctx.strokeText(p.text, 0, 0);
    ctx.fillStyle = p.color || "#f4e04a"; ctx.fillText(p.text, 0, 0);
    ctx.restore();
  }
  ctx.globalAlpha = 1; ctx.lineJoin = "miter";
}

function uglyText(str, x, y, size, color = "#f4e04a", align = "center", tilt = 0) {
  if (touch.on) str = str // on phones you tap instead of pressing keys
    .replace("↑ ↓ to choose, SPACE to pick, ESC to keep playing", "tap one, or tap outside to keep playing")
    .replace("← → to choose, SPACE to take it", "tap a card to take it")
    .replace("press SPACE to ", "tap to ").replace("press SPACE", "tap to go on").replace("SPACE to skip", "tap to skip");
  ctx.save();
  ctx.translate(x, y); ctx.rotate(tilt);
  ctx.font = `bold ${size}px ${FONT}`; ctx.textAlign = align;
  ctx.lineWidth = Math.max(3, size / 6); ctx.strokeStyle = "#2a1a08"; ctx.lineJoin = "round";
  ctx.strokeText(str, 0, 0);
  ctx.fillStyle = color; ctx.fillText(str, 0, 0);
  ctx.restore();
}

// ---- replay: every attempt is recorded so you can watch your mistakes ----
const REC_HZ = 30;          // snapshots per second
const REPLAY_MAX = 8;       // the replay never takes longer than this many seconds
let attempts = [], curAttempt = [], recClock = 0, replay = null;
const STUCK_CODES = [null, "left", "right", "ceil"];

function recordFrame(dt, force) {
  recClock += dt;
  if (force) recClock = Math.max(recClock, 1 / REC_HZ);
  while (recClock >= 1 / REC_HZ) {
    recClock -= 1 / REC_HZ;
    const s = slime;
    if (!curAttempt.length) curAttempt.t0 = levelTime - recClock; // when this try started (for the spiky balls in the replay)
    const tip = tongueTip(s);
    curAttempt.push([s.x, s.y, s.sx, s.sy, STUCK_CODES.indexOf(s.stuck), s.face, s.vx, s.vy, tip ? tip.x : -1, tip ? tip.y : -1]);
  }
}
function endAttempt(died) {
  if (curAttempt.length) attempts.push({ frames: curAttempt, died, t0: curAttempt.t0 || 0 });
  curAttempt = []; recClock = 0;
}
function startReplay() {
  const len = Math.max(...attempts.map((a) => a.frames.length)) / REC_HZ; // seconds
  replay = { t: 0, len, speed: Math.max(2, len / REPLAY_MAX), popped: new Set(), after: 0 };
}
// where attempt `a` was at replay time t (smoothly in between snapshots)
function ghostAt(a, t) {
  const f = a.frames, k = Math.min(f.length - 1, t * REC_HZ), i = Math.floor(k), j = Math.min(f.length - 1, i + 1), u = k - i;
  const A = f[i], B = f[j];
  return { x: A[0] + (B[0] - A[0]) * u, y: A[1] + (B[1] - A[1]) * u, sx: A[2], sy: A[3], stuck: STUCK_CODES[A[4]],
    face: A[5], vx: A[6], vy: A[7], grip: 1, dead: false, ghost: true, tip: A[8] >= 0 ? { x: A[8], y: A[9] } : null };
}
function updateReplay(dt) {
  const r = replay;
  r.t += dt * r.speed;
  attempts.forEach((a, n) => {
    if (!a.died || r.popped.has(n) || r.t < a.frames.length / REC_HZ) return;
    r.popped.add(n); // this ghost splats where you died
    const g = ghostAt(a, r.t);
    splat(g.x + SIZE / 2, g.y + SIZE / 2, 25, 300, 2, 6);
    Sound.squelch(0.12, 0.12, 800 + Math.random() * 500);
  });
  if (r.t >= r.len) r.after += dt;
  if (r.after > 0.8 || ((pressed.Space || pressed.Enter) && game.stateTime > 0.3)) endReplay();
}
function endReplay() {
  replay = null;
  game.state = game.mode === "run" || game.index + 1 < LEVELS.length ? "done" : "end";
  game.stateTime = 0;
  if (game.mode === "run") game.offerUpgrades();
}
function drawReplay(t) {
  const r = replay;
  attempts.forEach((a, n) => {
    const g = ghostAt(a, r.t);
    if (a.died && r.popped.has(n)) { // a red X where this try went splat
      const cx = g.x + SIZE / 2, cy = g.y + SIZE / 2;
      ctx.strokeStyle = "rgba(200, 30, 30, 0.85)"; ctx.lineWidth = 4; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(cx - 7, cy - 7); ctx.lineTo(cx + 7, cy + 7); ctx.moveTo(cx + 7, cy - 7); ctx.lineTo(cx - 7, cy + 7); ctx.stroke();
      ctx.lineCap = "butt";
      return;
    }
    if (a.died) { ctx.globalAlpha = 0.45; g.grip = 0.2; } // failed tries: pale and see-through
    drawSlime(t, g);
    ctx.globalAlpha = 1;
  });
}

// ---- the ghost of your best run (story mode) -------------------------------
// every try at a level is recorded from start to finish (splats included). Finish faster
// than ever before and it's saved; next time that run plays alongside you as a see-through ghost.
const GHOST_HZ = 15;
let ghostTrack = [], ghostClock = 0, bestGhost = null, lastResult = null;
const ghostKey = (i) => `slimeball-ghost-${i}`;
function loadBestGhost(i) {
  try { const g = JSON.parse(localStorage.getItem(ghostKey(i))); return g && g.track && g.track.length ? g : null; } catch (e) { return null; }
}
function recordGhost(dt) {
  ghostClock += dt;
  while (ghostClock >= 1 / GHOST_HZ) {
    ghostClock -= 1 / GHOST_HZ;
    const s = slime, tip = tongueTip(s);
    ghostTrack.push(s.dead ? [-1] : [Math.round(s.x), Math.round(s.y), Math.round(s.sx * 100) / 100, Math.round(s.sy * 100) / 100,
      STUCK_CODES.indexOf(s.stuck), s.face, tip ? Math.round(tip.x) : -1, tip ? Math.round(tip.y) : -1]);
  }
}
// where the best run's slime was at time t (null while it was a splat, or after it finished)
function bestGhostAt(t) {
  const f = bestGhost.track, k = t * GHOST_HZ;
  if (k >= f.length - 1) return null;
  const i = Math.floor(k), A = f[i], u = k - i;
  if (A[0] < 0) return null;
  let B = f[i + 1];
  if (B[0] < 0 || Math.hypot(B[0] - A[0], B[1] - A[1]) > 80) B = A; // don't slide across a respawn
  return { x: A[0] + (B[0] - A[0]) * u, y: A[1] + (B[1] - A[1]) * u, sx: A[2], sy: A[3], stuck: STUCK_CODES[A[4]], face: A[5],
    vx: 0, vy: 0, grip: 1, dead: false, ghost: true, tip: A[6] >= 0 ? { x: A[6], y: A[7] } : null };
}
function saveBestRun(time) {
  const prev = bestGhost ? bestGhost.time : null, record = prev === null || time < prev;
  lastResult = { time, prev, record };
  if (record) {
    bestGhost = { time: Math.round(time * 100) / 100, track: ghostTrack };
    try { localStorage.setItem(ghostKey(game.index), JSON.stringify(bestGhost)); } catch (e) { /* storage full: keep it for this session */ }
  }
}
function drawBestGhost(t) {
  const g = bestGhostAt(levelTime);
  if (!g) return;
  ctx.globalAlpha = 0.38;
  drawSlime(t, g);
  ctx.globalAlpha = 0.7;
  uglyText("BEST", g.x + SIZE / 2, g.y - 10, 12, "#fffbe0", "center", 0);
  ctx.globalAlpha = 1;
}
const secs = (x) => x.toFixed(1) + "s";

// ---- the game -----------------------------------------------------------
const BEST_KEY = "slimeball-best-depth";
const PAUSE_MENU = ["continue", "sound", "title"];
const game = {
  state: "click", // click | title | playing | paused | replay | done | end | gameover | pick
  clicked: false, pauseChoice: 0, pausedFrom: 0,
  mode: "story",  // story (the 7 levels) | run (random floors, 3 lives)
  menu: 0,        // which mode is picked on the title screen
  index: 0, deaths: 0, time: 0, stateTime: 0, shake: 0,
  depth: 1, lives: 3, best: Number(localStorage.getItem(BEST_KEY)) || 0, newBest: false,
  start(i) {
    this.mode = "story"; this.twist = null;
    this.index = i;
    loadLevel(i);
    ghostTrack = []; ghostClock = 0; bestGhost = loadBestGhost(i); lastResult = null;
    this.state = "playing"; this.stateTime = 0;
  },
  startRun() {
    this.mode = "run"; this.depth = 1; this.lives = 3; this.deaths = 0; this.newBest = false; this.perks = {}; this.nextPerk = null; this.twist = null;
    this.startFloor();
  },
  startFloor() {
    // the upgrade you just picked is for this floor only
    this.activePerk = this.nextPerk; this.nextPerk = null;
    this.perks = this.activePerk ? { [this.activePerk]: 1 } : {};
    this.shield = this.perks.rubbery || 0;
    // a surprise twist from depth 2 on (never the same twice in a row)
    const ids = Object.keys(TWISTS).filter((id) => id !== this.twist);
    this.twist = this.depth >= 2 ? ids[Math.floor(Math.random() * ids.length)] : null;
    this.floor = buildFloor(this.depth);
    if (this.twist === "balls") angryBalls(this.floor);
    loadLevel(this.floor);
    if (this.twist === "goo") {
      // the goo starts below the floor and reaches the floor level after about
      // 2x the time it takes to just run straight through, plus a few seconds
      this.gooY = rows * T + 30;
      this.gooSpeed = (this.gooY - 300) / ((cols * T) / RUN * 2 + 6);
    }
    this.state = "playing"; this.stateTime = 0;
  },
  // 3 random upgrades you can still take
  offerUpgrades() {
    const can = Object.keys(UPGRADES).filter((id) => !(id === "life" && this.lives >= 5));
    for (let i = can.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [can[i], can[j]] = [can[j], can[i]]; }
    this.choices = can.slice(0, 3); this.choice = 1 % this.choices.length;
    this.state = "pick"; this.stateTime = 0;
  },
  takeUpgrade(id) {
    if (id === "life") this.lives = Math.min(5, this.lives + 1);
    else this.nextPerk = id;
    Sound.squelch(0.3, 0.15, 1200); Sound.tone(300, 900, 0.2, "triangle", 0.12);
    this.depth++; this.startFloor();
  },
  runOver() {
    // the deepest floor you got to counts (even if you didn't finish it)
    if (this.depth > this.best) { this.best = this.depth; this.newBest = true; localStorage.setItem(BEST_KEY, String(this.best)); }
    this.state = "gameover"; this.stateTime = 0;
  },
  pause() {
    this.pausedFrom = this.stateTime; this.pauseChoice = 0;
    this.state = "paused"; this.stateTime = 0;
    for (const k in keys) keys[k] = false; // forget keys that were held down
  },
  resume() { this.state = "playing"; this.stateTime = this.pausedFrom || 0; },
  quitToTitle() {
    // giving up a run still counts how deep you got
    if (this.mode === "run" && this.depth > this.best) { this.best = this.depth; localStorage.setItem(BEST_KEY, String(this.best)); }
    this.twist = null; this.state = "title"; this.stateTime = 0;
  },
  finishLevel() {
    if (this.state !== "playing") return;
    Sound.win();
    if (this.mode === "story") saveBestRun(levelTime);
    comic(slime.x + SIZE / 2, slime.y - 16, ["WHEEE!", "BLUB BLUB!", "FLUSH!", "SEE YA!"], true);
    recordFrame(0, true); endAttempt(false);
    startReplay();
    this.state = "replay";
    this.stateTime = 0;
  },
};

let camX = 0, camY = 0;
function update(dt) {
  if (touch.on) syncTouchKeys();
  game.time += dt; game.stateTime += dt;
  boil = Math.floor(game.time * 7) % 3;
  game.shake = Math.max(0, game.shake - dt);
  const go = pressed.Space || pressed.Enter;
  if (pressed.KeyM) { Sound.muted = !Sound.muted; }
  if ((pressed.Escape || pressed.KeyP) && game.state === "playing") { game.pause(); for (const k in pressed) delete pressed[k]; return; }

  if (game.state === "click") { // waiting for the first click (on itch.io the game sits in a box that needs a click first)
    if (game.clicked || Object.keys(pressed).length) { game.state = "title"; game.stateTime = 0; }
  }
  else if (game.state === "paused") {
    const n = PAUSE_MENU.length;
    if (pressed.ArrowUp || pressed.KeyW) game.pauseChoice = (game.pauseChoice + n - 1) % n;
    if (pressed.ArrowDown || pressed.KeyS) game.pauseChoice = (game.pauseChoice + 1) % n;
    if (pressed.Escape || pressed.KeyP) game.resume();
    else if (go) {
      const pickd = PAUSE_MENU[game.pauseChoice];
      if (pickd === "continue") game.resume();
      else if (pickd === "sound") Sound.muted = !Sound.muted;
      else if (pickd === "title") game.quitToTitle();
    }
  }
  else if (game.state === "title") {
    if (pressed.ArrowUp || pressed.KeyW || pressed.ArrowDown || pressed.KeyS || pressed.ArrowLeft || pressed.KeyA || pressed.ArrowRight || pressed.KeyD) {
      game.menu = 1 - game.menu;
      if (Sound.on() && !Sound.muted) Sound.bloop(0, 400 + game.menu * 200, 0.08, 0.05);
    }
    if (go) { game.deaths = 0; if (game.menu === 0) game.start(0); else game.startRun(); }
  }
  else if (game.state === "done") {
    if (go && game.stateTime > 0.5) { if (game.mode === "run") { game.depth++; game.startFloor(); } else game.start(game.index + 1); }
  }
  else if (game.state === "pick") {
    const n = game.choices.length;
    if (pressed.ArrowLeft || pressed.KeyA) game.choice = (game.choice + n - 1) % n;
    if (pressed.ArrowRight || pressed.KeyD) game.choice = (game.choice + 1) % n;
    if (go && game.stateTime > 0.4) game.takeUpgrade(game.choices[game.choice]);
  }
  else if (game.state === "gameover") { if (go && game.stateTime > 1) game.state = "title"; }
  else if (game.state === "end") { if (go && game.stateTime > 0.8) game.state = "title"; }
  else if (game.state === "replay") { updateReplay(dt); updateGoo(dt); }
  else {
    if (pressed.KeyR) die();
    const pdt = twist("hyper") ? dt * 1.35 : dt; // HYPER SEWER: the whole floor runs fast
    levelTime += pdt;
    if (twist("goo") && !slime.dead) game.gooY -= game.gooSpeed * pdt;
    updateSlime(pdt);
    if (game.mode === "story") recordGhost(pdt);
    updateGoo(pdt);
  }
  for (const k in pressed) delete pressed[k];
}

function draw() {
  const t = game.time;
  ctx.fillStyle = "#2b2416"; ctx.fillRect(0, 0, W, H);
  if (game.state === "title") return drawTitle(t);
  if (game.state === "click") return drawClickToPlay(t);

  // camera follows the slime; small levels sit in the middle
  const lw = cols * T, lh = rows * T;
  const focus = replay ? ghostAt(attempts[attempts.length - 1], replay.t) : slime;
  const tx = lw <= W ? (lw - W) / 2 : Math.max(0, Math.min(lw - W, focus.x + SIZE / 2 - W / 2));
  const ty = lh <= H ? (lh - H) / 2 : Math.max(0, Math.min(lh - H, focus.y + SIZE / 2 - H / 2));
  camX += (tx - camX) * 0.12; camY += (ty - camY) * 0.12;
  const shx = game.shake > 0 ? (Math.random() - 0.5) * 10 : 0, shy = game.shake > 0 ? (Math.random() - 0.5) * 10 : 0;

  ctx.save();
  ctx.translate(Math.round(-camX + shx), Math.round(-camY + shy));
  ctx.drawImage(bgCanvas, 0, 0);
  drawExit(t);
  drawTiles(camX, camY);
  drawGoo();
  // in the replay the spiky balls move along with the try that made it
  drawMovers(replay ? attempts[attempts.length - 1].t0 + replay.t : levelTime);
  if (!replay && game.mode === "story" && bestGhost && game.state === "playing") drawBestGhost(t);
  if (replay) drawReplay(t); else if (!(slime.invuln > 0 && Math.floor(t * 16) % 2)) drawSlime(t);
  if (twist("goo") && !replay) drawRisingGoo(t);
  drawPopups();
  ctx.restore();

  // goo splattered on the screen
  for (const g of screenGoo) {
    ctx.globalAlpha = Math.min(0.85, g.life * 0.6);
    ctx.fillStyle = "#7cc22e";
    ctx.beginPath();
    for (let k = 0; k <= 16; k++) {
      const a = (k / 16) * Math.PI * 2, rr = g.r * (0.7 + rnd(g.seed, k) * 0.5);
      k ? ctx.lineTo(g.x + Math.cos(a) * rr, g.y + Math.sin(a) * rr) : ctx.moveTo(g.x + Math.cos(a) * rr, g.y + Math.sin(a) * rr);
    }
    ctx.fill();
    for (let k = 0; k < 3; k++) { // drips running down
      const dx = g.x + (rnd(g.seed, k + 30) - 0.5) * g.r, len = g.drip * (0.5 + rnd(g.seed, k + 40));
      ctx.fillRect(dx - 3, g.y, 6, g.r * 0.5 + len);
      ctx.beginPath(); ctx.arc(dx, g.y + g.r * 0.5 + len, 4.5, 0, 7); ctx.fill();
    }
    ctx.fillStyle = "rgba(240, 255, 200, 0.5)";
    ctx.beginPath(); ctx.ellipse(g.x - g.r * 0.3, g.y - g.r * 0.35, g.r * 0.25, g.r * 0.12, -0.5, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (slime.screenLick > 0 && game.state === "playing") drawScreenLick(t, slime.screenLick, slime.x + SIZE / 2 - camX, slime.y + SIZE / 2 - camY);

  // HUD
  const L = game.mode === "run" ? game.floor : LEVELS[game.index];
  if (game.mode === "run") {
    uglyText(`DEPTH ${game.depth}`, 16, 34, 24, "#f4e04a", "left", -0.02);
    // lives: little slimes, grey when lost
    const slots = Math.max(3, game.lives);
    for (let i = 0; i < slots; i++) {
      const lx = W - 30 - i * 30, ly = 28, alive = i < game.lives;
      ctx.fillStyle = alive ? "#8fd13a" : "rgba(80, 80, 70, 0.6)"; ctx.strokeStyle = "#2f4a0c"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(lx, ly, 11, 9, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fffef0";
      ctx.beginPath(); ctx.arc(lx - 4, ly - 2, 3, 0, 7); ctx.arc(lx + 4, ly - 2, 2.3, 0, 7); ctx.fill();
      if (alive) { ctx.fillStyle = "#111"; ctx.beginPath(); ctx.arc(lx - 3.5, ly - 2, 1.3, 0, 7); ctx.arc(lx + 4.5, ly - 2, 1, 0, 7); ctx.fill(); }
    }
    uglyText(`best: ${game.best}`, W - 52 - slots * 30, 34, 16, "#fffbe0", "right", 0.02);
    // your upgrades, small, under the depth
    let hy = 58;
    if (game.twist) { uglyText(`twist: ${TWISTS[game.twist].name.toLowerCase()}`, 16, hy, 14, "#ffcf6a", "left", 0); hy += 20; }
    if (game.activePerk) { uglyText(`upgrade: ${UPGRADES[game.activePerk].name.toLowerCase()}`, 16, hy, 14, "#c8f08a", "left", 0); hy += 20; }
    if (game.shield > 0) uglyText(`rubbery bounces left: ${game.shield}`, 16, hy, 14, "#ffb0d0", "left", 0);
  } else {
    uglyText(`LEVEL ${game.index + 1}: ${L.name}`, 16, 34, 22, "#f4e04a", "left", -0.02);
    uglyText(`splats: ${game.deaths}`, W - 16, 32, 18, "#ff9a7a", "right", 0.03);
    // the clock, racing your best run: green while you're ahead, red once the ghost has finished
    if (game.state === "playing") {
      const behind = bestGhost && levelTime > bestGhost.time;
      uglyText(`time ${secs(levelTime)}`, 16, 60, 18, behind ? "#ff7a5a" : bestGhost ? "#9be03a" : "#fffbe0", "left", 0);
      if (bestGhost) uglyText(`best ${secs(bestGhost.time)}`, 120, 60, 16, "#d8d0a0", "left", 0);
    }
  }
  if (Sound.muted) uglyText("MUTED (press M)", W - 16, 56, 16, "#fffbe0", "right", -0.02);
  else if (!Sound.on()) uglyText("no sound? click the game", W - 16, 56, 16, "#fffbe0", "right", -0.02);
  if (game.stateTime < 6 && game.state === "playing" && L.hint) {
    ctx.globalAlpha = Math.min(1, 6 - game.stateTime);
    uglyText(L.hint, W / 2, H - 22, 17, "#fffbe0", "center", 0.01);
    ctx.globalAlpha = 1;
  }
  // the TWIST! banner at the start of a floor
  if (game.mode === "run" && game.twist && game.state === "playing" && game.stateTime < 3.2) {
    const a = Math.min(1, (3.2 - game.stateTime) * 2), pop = Math.max(0, 0.4 - game.stateTime) * 2;
    ctx.globalAlpha = a;
    ctx.fillStyle = "rgba(30, 20, 5, 0.6)"; ctx.fillRect(0, H / 2 - 85, W, 150);
    uglyText("TWIST!", W / 2, H / 2 - 35, 40 + pop * 30, "#ff9a4a", "center", -0.06 + Math.sin(t * 8) * 0.03);
    uglyText(TWISTS[game.twist].name, W / 2, H / 2 + 15, 44, "#f4e04a", "center", 0.03);
    uglyText(TWISTS[game.twist].text, W / 2, H / 2 + 50, 20, "#fffbe0", "center", 0);
    ctx.globalAlpha = 1;
  }
  if (replay) {
    if (Math.floor(t * 3) % 2) { ctx.fillStyle = "#e03a3a"; ctx.beginPath(); ctx.arc(W / 2 - 78, 66, 8, 0, 7); ctx.fill(); }
    uglyText(`REPLAY  x${Math.round(replay.speed)}`, W / 2 + 6, 76, 26, "#fffbe0", "center", -0.02);
    const fails = attempts.filter((a) => a.died).length;
    uglyText(fails ? `${fails} splat${fails > 1 ? "s" : ""} before you made it` : "no splats! perfectly disgusting", W / 2, H - 46, 20, "#ff9a7a", "center", 0.02);
    uglyText("SPACE to skip", W / 2, H - 18, 16, "#fffbe0");
  }
  if (game.state === "pick") {
    ctx.fillStyle = "rgba(30, 40, 10, 0.75)"; ctx.fillRect(0, 0, W, H);
    uglyText(`DEPTH ${game.depth} CLEARED!`, W / 2, 110, 46, "#9be03a", "center", -0.04);
    uglyText("pick a gross upgrade", W / 2, 155, 26, "#f4e04a", "center", 0.02);
    const n = game.choices.length, cw = 250, gap = 30, x0 = W / 2 - (n * cw + (n - 1) * gap) / 2;
    game.choices.forEach((id, i) => {
      const u = UPGRADES[id], on = i === game.choice, x = x0 + i * (cw + gap), y = on ? 178 : 188;
      ctx.fillStyle = on ? "#5d7a2a" : "#3d4a1e"; ctx.strokeStyle = on ? "#c8f08a" : "#2a1a08"; ctx.lineWidth = on ? 5 : 3;
      wobblyRect(x, y, cw, 240, i * 7 + 3, 4); ctx.fill(); ctx.stroke();
      // the slime wearing this upgrade's look, bobbing on the card
      const sq = Math.sin(t * 5 + i * 2);
      const card = { x: 0, y: 0, vx: 0, vy: 0, sx: 1 + sq * 0.06, sy: 1 - sq * 0.06, stuck: null, grip: 1, dead: false, face: 1, ghost: true, look: id };
      ctx.save(); ctx.translate(x + cw / 2, y + 82); ctx.scale(2.6, 2.6); ctx.translate(-SIZE / 2, -SIZE / 2);
      drawSlime(t, card);
      ctx.restore();
      uglyText(u.name, x + cw / 2, y + 162, 24, on ? "#f4e04a" : "#d8d0a0", "center", 0);
      uglyText(u.text, x + cw / 2, y + 192, 15, "#fffbe0", "center", 0);
      uglyText(id === "life" ? "keeps for the whole run" : "for the next floor", x + cw / 2, y + 220, 14, id === "life" ? "#ffb0c0" : "#c8f08a", "center", 0);
    });
    if (Math.floor(t * 2) % 2) uglyText("← → to choose, SPACE to take it", W / 2, 470, 22, "#fffbe0", "center", 0.02);
    uglyText(`lives: ${game.lives}`, W / 2, 505, 20, "#f4e04a", "center", 0);
  } else if (game.state === "done" && game.mode === "run") {
    ctx.fillStyle = "rgba(30, 40, 10, 0.6)"; ctx.fillRect(0, 0, W, H);
    uglyText(`DEPTH ${game.depth} CLEARED!`, W / 2, 220, 52, "#9be03a", "center", -0.05);
    uglyText(`lives left: ${game.lives}`, W / 2, 285, 26, "#f4e04a");
    if (Math.floor(t * 2) % 2) uglyText("press SPACE to go deeper", W / 2, 360, 24, "#fffbe0", "center", 0.03);
  } else if (game.state === "done") {
    ctx.fillStyle = "rgba(30, 40, 10, 0.6)"; ctx.fillRect(0, 0, W, H);
    uglyText(pick2(["SPLENDIDLY GROSS!", "DISGUSTING! WELL DONE!"], game.index), W / 2, 220, 52, "#9be03a", "center", -0.05);
    uglyText(`splats so far: ${game.deaths}`, W / 2, 275, 24, "#f4e04a");
    drawResult(320);
    if (Math.floor(t * 2) % 2) uglyText("press SPACE to slither on", W / 2, 420, 24, "#fffbe0", "center", 0.03);
  }
  if (touch.on && game.state === "playing") drawTouchControls();
  if (game.state === "paused") {
    ctx.fillStyle = "rgba(25, 20, 8, 0.72)"; ctx.fillRect(0, 0, W, H);
    uglyText("PAUSED", W / 2, 170, 64, "#8fd13a", "center", -0.05 + Math.sin(t * 2) * 0.02);
    const labels = { continue: "CONTINUE", sound: Sound.muted ? "SOUND: OFF" : "SOUND: ON", title: "BACK TO TITLE" };
    PAUSE_MENU.forEach((id, i) => {
      const on = i === game.pauseChoice;
      uglyText((on ? "▶ " : "") + labels[id], W / 2, 260 + i * 52, on ? 34 : 26, on ? "#9be03a" : "rgba(255,251,224,0.7)", "center", on ? -0.03 : 0);
    });
    uglyText("↑ ↓ to choose, SPACE to pick, ESC to keep playing", W / 2, 450, 18, "#fffbe0", "center", 0);
  }
  if (game.state === "gameover") {
    ctx.fillStyle = "rgba(40, 10, 10, 0.7)"; ctx.fillRect(0, 0, W, H);
    uglyText("OUT OF SLIME", W / 2, 190, 64, "#ff7a5a", "center", -0.05);
    uglyText(`you reached depth ${game.depth}`, W / 2, 260, 30, "#f4e04a", "center", 0.02);
    uglyText(game.newBest ? "NEW BEST! gross." : `best: depth ${game.best}`, W / 2, 310, 24, game.newBest ? "#9be03a" : "#fffbe0", "center", -0.02);
    if (game.stateTime > 1 && Math.floor(t * 2) % 2) uglyText("press SPACE", W / 2, 390, 24, "#fffbe0");
  }
  if (game.state === "end") {
    ctx.fillStyle = "rgba(30, 40, 10, 0.7)"; ctx.fillRect(0, 0, W, H);
    uglyText("YOU MADE IT DOWN THE DRAIN", W / 2, 200, 44, "#9be03a", "center", -0.04);
    uglyText("a true champion of filth", W / 2, 255, 26, "#f4e04a", "center", 0.03);
    uglyText(`total splats: ${game.deaths}`, W / 2, 300, 22, "#ff9a7a");
    drawResult(345);
    if (game.stateTime > 0.8 && Math.floor(t * 2) % 2) uglyText("press SPACE", W / 2, 430, 24, "#fffbe0");
  }
}
// your time, and how it went against your ghost
function drawResult(y) {
  const r = lastResult;
  if (!r) return;
  uglyText(`time: ${secs(r.time)}`, W / 2, y, 26, "#fffbe0", "center", 0.02);
  const msg = r.prev === null ? ["your ghost will race you next time", "#d8d0a0"]
    : r.record ? [`NEW RECORD! ${secs(r.prev - r.time)} faster than your ghost`, "#9be03a"]
    : [`your ghost was ${secs(r.time - r.prev)} faster`, "#ff9a7a"];
  uglyText(msg[0], W / 2, y + 32, r.record && r.prev !== null ? 24 : 20, msg[1], "center", r.record ? -0.03 : 0);
}
function pick2(a, i) { return a[i % a.length]; }

function drawClickToPlay(t) {
  ctx.fillStyle = "#b5ad44"; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(80, 60, 20, ${0.1 + rnd(i, 1) * 0.15})`;
    ctx.beginPath(); ctx.arc(rnd(i, 2) * W, rnd(i, 3) * H, 10 + rnd(i, 4) * 60, 0, 7); ctx.fill();
  }
  uglyText("SLIME BALL", W / 2, 190, 96, "#8fd13a", "center", -0.06 + Math.sin(t * 2) * 0.02);
  const pop = 1 + Math.sin(t * 5) * 0.06;
  ctx.save(); ctx.translate(W / 2, 330); ctx.scale(pop, pop);
  ctx.fillStyle = "#3d4a1e"; ctx.strokeStyle = "#2a1a08"; ctx.lineWidth = 5;
  wobblyRect(-190, -48, 380, 90, 11, 5); ctx.fill(); ctx.stroke();
  uglyText(touch.on ? "TAP TO PLAY" : "CLICK TO PLAY", 0, 14, 44, "#f4e04a", "center", -0.02);
  ctx.restore();
  uglyText("(it turns the sound on too)", W / 2, 420, 18, "#fffbe0", "center", 0.02);
}

function drawTitle(t) {
  ctx.fillStyle = "#b5ad44"; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(80, 60, 20, ${0.1 + rnd(i, 1) * 0.15})`;
    ctx.beginPath(); ctx.arc(rnd(i, 2) * W, rnd(i, 3) * H, 10 + rnd(i, 4) * 60, 0, 7); ctx.fill();
  }
  uglyText("SLIME BALL", W / 2 + Math.sin(t * 3) * 4, 150, 96, "#8fd13a", "center", -0.06 + Math.sin(t * 2) * 0.02);
  uglyText("you are a slime. that's it. that's the game.", W / 2, 205, 22, "#fffbe0", "center", 0.02);
  // a big demo slime bouncing on the title
  const by = 360 - SIZE - Math.abs(Math.sin(t * 3)) * 30;
  Object.assign(slime, { x: W / 2 - SIZE / 2, y: by, vx: 0, vy: 0, sx: 1 + (by > 330 ? 0.3 : 0), sy: 1 - (by > 330 ? 0.25 : 0), stuck: null, grip: 1, dead: false, face: Math.sin(t) > 0 ? 1 : -1 });
  ctx.save(); ctx.translate(W / 2, 360); ctx.scale(2.2, 2.2); ctx.translate(-W / 2, -360);
  drawSlime(t);
  ctx.restore();
  if (touch.on) {
    uglyText("left pad: move (and crawl when stuck)     JUMP: jump     LICK: tongue", W / 2, 430, 18, "#f4e04a");
    uglyText("jump into walls & ceilings to stick", W / 2, 458, 16, "#f4e04a");
  } else {
    uglyText("← → move     SPACE / ↑ jump     jump into walls & ceilings to stick", W / 2, 430, 18, "#f4e04a");
    uglyText("↑ ↓ / ← → crawl while stuck     X = tongue     R = give up     M = mute     ESC / P = pause", W / 2, 458, 16, "#f4e04a");
  }
  // pick a mode with ↑ ↓, start with SPACE
  const opts = ["STORY MODE", "RUN MODE"];
  opts.forEach((o, i) => {
    const on = game.menu === i, ox = i === 0 ? W / 2 - 150 : W / 2 + 150;
    uglyText((on ? "▶ " : "") + o, ox, 505, on ? 30 : 22, on ? "#9be03a" : "rgba(255,251,224,0.6)", "center", on ? -0.03 : 0);
  });
  uglyText(game.menu === 0 ? "the 7 levels" : `random floors, 3 lives${game.best ? "  -  best: depth " + game.best : ""}`, W / 2, 532, 15, "#fffbe0", "center", 0);
  if (Math.floor(t * 2) % 2) uglyText(touch.on ? "tap the LEFT side for story, the RIGHT side for run" : "← → to pick, SPACE (or click) to start oozing", W / 2, 248, 18, "#fffbe0", "center", 0.02);
  uglyText(Sound.muted ? "sound: MUTED (press M)" : Sound.on() ? "sound: ON" : "sound: OFF - click here to turn it on", 16, 30, 20, Sound.on() && !Sound.muted ? "#9be03a" : "#ff9a7a", "left", 0);
}

let last = performance.now();
// add ?debug to the address to see how the sound is doing (bottom left)
const DEBUG = location.search.includes("debug");
const dbg = { frames: 0, fps: 0, t0: performance.now(), clock: null, started: 0, ended: 0 };
function drawDebug(now) {
  dbg.frames++;
  if (now - dbg.t0 > 1000) { dbg.fps = dbg.frames; dbg.frames = 0; dbg.t0 = now; }
  const ac = Sound.ac;
  let line = `fps ${dbg.fps}   sound: ${ac ? ac.state : "not started"}`;
  if (ac && ac.state === "running") {
    const behind = Sound.behind();
    const ms = (x) => (x === undefined ? "?" : Math.round(x * 1000));
    line += `   behind: ${behind.toFixed(1)}s   latency: ${ms(ac.baseLatency)}+${ms(ac.outputLatency)} ms   playing: ${dbg.started - dbg.ended}   restarts: ${Sound.restarts || 0}`;
  }
  ctx.fillStyle = "rgba(0,0,0,0.7)"; ctx.fillRect(0, H - 26, W, 26);
  ctx.font = "15px monospace"; ctx.textAlign = "left"; ctx.fillStyle = "#7fff7f"; ctx.fillText(line, 8, H - 8);
}
if (DEBUG) { // count sounds that start and finish
  const unlock = Sound.unlock.bind(Sound);
  Sound.unlock = () => {
    const old = Sound.ac;
    unlock();
    if (!Sound.ac || Sound.ac === old) return;
    dbg.started = dbg.ended = 0;
    for (const fn of ["createOscillator", "createBufferSource"]) {
      const make = Sound.ac[fn].bind(Sound.ac);
      Sound.ac[fn] = (...a) => {
        const n = make(...a), start = n.start.bind(n);
        n.start = (...b) => { dbg.started++; n.addEventListener("ended", () => dbg.ended++); return start(...b); };
        return n;
      };
    }
  };
}
function loop(now) {
  const dt = Math.min(1 / 30, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  if (DEBUG) drawDebug(now);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

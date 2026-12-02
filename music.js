// Music for SLIME BALL: a goofy, bouncy oom-pah loop played by a wobbly tuba,
// a kazoo and a plonky toy piano. All made with Web Audio, no files needed.
// It starts on the first key press (browsers only allow sound after you press something).

const Music = {
  ac: null, out: null, playing: false, step: 0, nextTime: 0, timer: null,
  BPM: 112,
  VOLUME: 0.55,

  // one chord per bar: [bass root, notes for the piano plonks] (MIDI note numbers)
  CHORDS: [
    [36, [60, 64, 67]], // C
    [33, [57, 60, 64]], // Am
    [41, [57, 60, 65]], // F
    [43, [59, 62, 67]], // G
    [36, [60, 64, 67]], // C
    [33, [57, 60, 64]], // Am
    [38, [57, 62, 65]], // Dm
    [43, [59, 62, 65]], // G7
  ],
  // the kazoo tune, 8 eighth notes per bar (null = rest)
  MELODY: [
    72, null, 76, 79, 81, 79, 76, null,
    76, null, 72, 69, 72, null, null, 71,
    69, null, 72, 77, 76, 74, 72, null,
    74, null, 71, 67, 71, 74, 73, 74,
    79, null, 79, 76, 81, null, 79, 76,
    72, null, 76, 74, 72, 69, null, null,
    74, 74, null, 77, 76, null, 74, 72,
    71, null, 67, null, 71, 72, 74, null,
  ],

  start(ac) {
    if (this.playing) return;
    this.ac = ac;
    this.out = ac.createGain();
    this.out.gain.value = this.VOLUME;
    this.out.connect(ac.destination);
    this.playing = true;
    this.step = 0;
    this.nextTime = ac.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 25);
  },

  setMuted(m) {
    if (this.out) this.out.gain.setTargetAtTime(m ? 0 : this.VOLUME, this.ac.currentTime, 0.05);
  },

  schedule() {
    const eighth = 60 / this.BPM / 2;
    while (this.nextTime < this.ac.currentTime + 0.15) {
      this.playStep(this.step, this.nextTime, eighth);
      this.step = (this.step + 1) % this.MELODY.length;
      this.nextTime += eighth;
    }
  },

  playStep(step, t, eighth) {
    const bar = Math.floor(step / 8), beat = step % 8;
    const [root, chord] = this.CHORDS[bar];
    if (beat === 0) this.tuba(root, t, eighth * 1.8);
    if (beat === 4) this.tuba(root + 7, t, eighth * 1.8);
    if (beat === 2 || beat === 6) for (const n of chord) this.plonk(n, t, 0.035);
    if (beat % 2 === 1) this.squish(t);
    const m = this.MELODY[step];
    if (m) {
      // hold the note until the next one starts
      let len = 1;
      while (len < 3 && this.MELODY[(step + len) % this.MELODY.length] === null) len++;
      this.kazoo(m, t, eighth * len * 0.9);
    }
  },

  freq(m) { return 440 * Math.pow(2, (m - 69) / 12); },

  // a wobbly tuba: square wave through a low filter, the pitch sags a bit
  tuba(m, t, dur) {
    const ac = this.ac, o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = "square";
    o.frequency.setValueAtTime(this.freq(m) * 1.03, t);
    o.frequency.exponentialRampToValueAtTime(this.freq(m) * 0.985, t + dur);
    f.type = "lowpass"; f.frequency.value = 420; f.Q.value = 6;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.out);
    o.start(t); o.stop(t + dur + 0.05);
  },

  // a kazoo: buzzy sawtooth, nasal filter, wobbly vibrato
  kazoo(m, t, dur) {
    const ac = this.ac, o = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain();
    const f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(this.freq(m) * 0.97, t);
    o.frequency.exponentialRampToValueAtTime(this.freq(m), t + 0.05); // scoop up into the note
    lfo.frequency.value = 6.5; lg.gain.value = this.freq(m) * 0.012;
    lfo.connect(lg).connect(o.frequency);
    f.type = "bandpass"; f.frequency.value = 1300; f.Q.value = 2.5;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.075, t + 0.03);
    g.gain.setValueAtTime(0.06, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.out);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  },

  // a short toy-piano plonk
  plonk(m, t, vol) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain();
    o.type = "triangle";
    o.frequency.value = this.freq(m);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(this.out);
    o.start(t); o.stop(t + 0.2);
  },

  // a tiny wet "tss" on the off-beats
  squish(t) {
    const ac = this.ac, n = Math.floor(ac.sampleRate * 0.05);
    if (!this.noise) {
      this.noise = ac.createBuffer(1, n, ac.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    }
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = this.noise;
    f.type = "bandpass"; f.frequency.value = 3500; f.Q.value = 1.5;
    g.gain.value = 0.05;
    src.connect(f).connect(g).connect(this.out);
    src.start(t);
  },
};

// Tideglass Maze — synthesized WebAudio sound effects and ambient pad.
// No audio files and no network requests: every sound below is generated
// with oscillators (and one short noise burst for footsteps).

export class TideglassAudio {
  constructor() {
    this.context = null;
    this.muted = false;
    this.ambientNodes = null;
    this.ambientGain = null;
  }

  ensureStarted() {
    if (!this.context) {
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      this.context = new AudioContextClass();
    }

    if (this.context.state === "suspended") {
      // resume() returns a promise; a rejection (e.g. no user gesture yet)
      // must never break gameplay, so it is deliberately swallowed.
      this.context.resume().catch(() => {});
    }

    this.startAmbient();

    // Keep the already-running pad in sync if `muted` was toggled after it
    // started, ramping instead of stepping so the change never clicks.
    if (this.ambientGain) {
      const target = this.muted ? 0.0001 : 0.014;
      this.ambientGain.gain.cancelScheduledValues(this.context.currentTime);
      this.ambientGain.gain.setTargetAtTime(
        target,
        this.context.currentTime,
        0.15,
      );
    }
  }

  startAmbient() {
    if (!this.context || this.ambientNodes) return;

    const ctx = this.context;
    const gain = ctx.createGain();
    // Fade the pad in over ~1.2s rather than switching it on at full
    // level, which would produce an audible click on the first gesture.
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(
      this.muted ? 0.0001 : 0.014,
      ctx.currentTime + 1.2,
    );

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    filter.Q.value = 0.4;

    // A soft open fifth (A2 + E3), slightly detuned against itself so the
    // pad slowly breathes instead of sitting perfectly still.
    const root = ctx.createOscillator();
    root.type = "sine";
    root.frequency.value = 110;
    root.detune.value = -4;

    const fifth = ctx.createOscillator();
    fifth.type = "sine";
    fifth.frequency.value = 164.81;
    fifth.detune.value = 5;

    root.connect(filter);
    fifth.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    root.start();
    fifth.start();

    this.ambientNodes = [root, fifth];
    this.ambientGain = gain;
  }

  // Single enveloped oscillator note. `slideTo` glides the pitch to a
  // target frequency across the note; `delay` offsets the start in seconds.
  tone(frequency, seconds, type = "sine", gain = 0.1, slideTo = null, delay = 0) {
    if (!this.context || this.muted) return;

    const ctx = this.context;
    const start = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const envelope = ctx.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slideTo !== null) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(1, slideTo),
        start + seconds,
      );
    }

    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + seconds);

    oscillator.connect(envelope);
    envelope.connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.02);
  }

  // Short filtered noise burst, used for footsteps and wall bumps so they
  // read as physical contact rather than electronic beeps.
  noise(seconds, gain = 0.05, filterFrequency = 900, delay = 0) {
    if (!this.context || this.muted) return;

    const ctx = this.context;
    const start = ctx.currentTime + delay;
    const frameCount = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = filterFrequency;

    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(gain, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + seconds);

    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(ctx.destination);
    source.start(start);
  }

  step(sprinting) {
    if (sprinting) {
      this.noise(0.07, 0.045, 1400);
      this.tone(150, 0.06, "triangle", 0.02, 110);
    } else {
      this.noise(0.09, 0.03, 900);
      this.tone(115, 0.07, "triangle", 0.014, 88);
    }
  }

  bump() {
    this.noise(0.1, 0.06, 500);
    this.tone(92, 0.16, "triangle", 0.09, 54);
  }

  prism(count) {
    // Each collected prism extends the arpeggio and lifts its register,
    // so a streak sounds progressively brighter. Capped to stay musical.
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
    const total = Math.min(scale.length, Math.max(2, count + 1));
    const offset = Math.min(3, Math.max(0, count - 1));
    for (let i = 0; i < total; i += 1) {
      const note = scale[Math.min(scale.length - 1, i + offset)];
      this.tone(note, 0.22, "sine", 0.07, null, i * 0.055);
      this.tone(note * 2, 0.12, "sine", 0.018, null, i * 0.055);
    }
  }

  gateOpen() {
    const notes = [261.63, 329.63, 392, 523.25, 659.25];
    notes.forEach((note, i) => {
      this.tone(note, 0.34, "triangle", 0.075, null, i * 0.09);
    });
    this.tone(130.81, 0.55, "sine", 0.06, 196, 0);
    this.noise(0.4, 0.018, 2400, 0.05);
  }

  wardenNear() {
    // Three low, pulsing warnings — felt as much as heard.
    for (let i = 0; i < 3; i += 1) {
      this.tone(55, 0.18, "sawtooth", 0.05, 49, i * 0.22);
      this.tone(110, 0.18, "sine", 0.035, 98, i * 0.22);
    }
  }

  caught() {
    this.tone(440, 0.65, "sawtooth", 0.08, 65);
    this.tone(466.16, 0.5, "triangle", 0.05, 69.3, 0.05);
    this.noise(0.35, 0.05, 700, 0.02);
    this.tone(55, 0.5, "sine", 0.09, 36, 0.18);
  }

  levelClear() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((note, i) => {
      this.tone(note, 0.4, "triangle", 0.08, null, i * 0.11);
      this.tone(note / 2, 0.4, "sine", 0.03, null, i * 0.11);
    });
    this.tone(1318.51, 0.6, "sine", 0.06, null, notes.length * 0.11);
  }
}

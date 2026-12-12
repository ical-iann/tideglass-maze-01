// Tiny WebAudio synth: footsteps on glass, prism chimes, warden warnings.
// No audio files, nothing loads over the network.

export class TideglassAudio {
  constructor() {
    this.context = null;
    this.muted = false;
  }

  ensureStarted() {
    if (!this.context) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor) this.context = new AudioCtor();
    }
    if (this.context && this.context.state === "suspended") this.context.resume();
  }

  tone(frequency, seconds, type, gain, slideTo) {
    if (this.muted) return;
    this.ensureStarted();
    if (!this.context) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, now + seconds);
    envelope.gain.setValueAtTime(gain, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    oscillator.connect(envelope).connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + seconds);
  }

  step(sprinting) {
    this.tone(sprinting ? 340 : 260, 0.07, "triangle", 0.035, 180);
  }

  bump() {
    this.tone(120, 0.09, "square", 0.03, 80);
  }

  prism(count) {
    const base = 620 + count * 140;
    this.tone(base, 0.22, "sine", 0.09);
    setTimeout(() => this.tone(base * 1.5, 0.3, "sine", 0.08), 90);
  }

  gateOpen() {
    [440, 554, 659, 880].forEach((note, index) => {
      setTimeout(() => this.tone(note, 0.34, "sine", 0.09), index * 110);
    });
  }

  wardenNear() {
    this.tone(196, 0.16, "sawtooth", 0.028, 147);
  }

  caught() {
    this.tone(392, 0.4, "sawtooth", 0.07, 98);
  }

  levelClear() {
    [523, 659, 784, 1047].forEach((note, index) => {
      setTimeout(() => this.tone(note, 0.36, "triangle", 0.09), index * 120);
    });
  }
}

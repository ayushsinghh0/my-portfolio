// The sound of the sky pages, made in the browser: a breeze of filtered noise, a soft chord that
// changes with the time of day, and small bells when the sky is played with. Nothing is fetched.
// It only ever starts from a click on the sound switch, because browsers refuse sound before that.

const DAY_CHORDS = [
  [130.81, 196.0, 246.94, 293.66], // C maj9, dawn
  [174.61, 220.0, 261.63, 329.63], // F maj7, morning
  [110.0, 164.81, 220.0, 261.63], // A min7, afternoon
  [98.0, 146.83, 196.0, 293.66], // G sus2, golden hour
];
const NIGHT_CHORDS = [
  [110.0, 164.81, 196.0, 246.94], // A min7, blue hour
  [87.31, 130.81, 164.81, 220.0], // F maj7, night
  [98.0, 146.83, 174.61, 220.0], // G, aurora
  [82.41, 123.47, 146.83, 196.0], // E min7, before dawn
];
// pentatonic, so any run of bells sounds kind
const DAY_BELLS = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
const NIGHT_BELLS = [440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

type Ctor = typeof AudioContext;

export class AmbientSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private voices: OscillatorNode[][] = [];
  private reverb: ConvolverNode | null = null;
  private bells: GainNode | null = null;
  private mood = -1;
  private night = false;
  private wanted = false;

  get playing() {
    return this.wanted;
  }

  async start() {
    this.wanted = true;
    if (!this.ctx) this.build();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    await ctx.resume();
    const t = ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0.6, t, 0.7);
  }

  stop() {
    this.wanted = false;
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0, t, 0.25);
    window.setTimeout(() => {
      if (!this.wanted) void ctx.suspend();
    }, 1400);
  }

  close() {
    this.wanted = false;
    void this.ctx?.close();
    this.ctx = null;
  }

  /** The chord of this time of day: it glides over from the last one. */
  setMood(index: number, night: boolean) {
    if (index === this.mood && night === this.night) return;
    this.mood = index;
    this.night = night;
    const ctx = this.ctx;
    if (!ctx || !this.padFilter) return;
    const chord = (night ? NIGHT_CHORDS : DAY_CHORDS)[index] ?? DAY_CHORDS[0];
    const t = ctx.currentTime;
    this.voices.forEach((pair, i) => {
      pair.forEach((osc) => osc.frequency.setTargetAtTime(chord[i], t, 1.1));
    });
    this.padFilter.frequency.setTargetAtTime(night ? 560 : 900, t, 1.2);
  }

  /** How hard the breeze blows, 0 to 1: louder and brighter as it rises. */
  setBreeze(strength: number) {
    const ctx = this.ctx;
    if (!ctx || !this.windGain || !this.windFilter || !this.wanted) return;
    const t = ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.03 + strength * 0.15, t, 0.3);
    this.windFilter.frequency.setTargetAtTime(360 + strength * 1500, t, 0.35);
  }

  /** One small bell. where runs 0 to 1, low to high; strength sets how loud. */
  chime(where: number, strength = 0.6) {
    const ctx = this.ctx;
    if (!ctx || !this.bells || !this.wanted) return;
    const scale = this.night ? NIGHT_BELLS : DAY_BELLS;
    const freq = scale[Math.max(0, Math.min(scale.length - 1, Math.round(where * (scale.length - 1))))];
    this.bell(freq, ctx.currentTime, 0.05 + strength * 0.1);
  }

  /** A rising run of bells, for a touch on the sun or the moon. */
  flourish() {
    const ctx = this.ctx;
    if (!ctx || !this.wanted) return;
    const scale = this.night ? NIGHT_BELLS : DAY_BELLS;
    [0, 2, 4, 7].forEach((step, i) => this.bell(scale[step], ctx.currentTime + i * 0.11, 0.12));
  }

  private bell(freq: number, at: number, level: number) {
    const ctx = this.ctx;
    if (!ctx || !this.bells) return;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const depth = ctx.createGain();
    const env = ctx.createGain();
    carrier.frequency.value = freq;
    mod.frequency.value = freq * 2.76;
    depth.gain.setValueAtTime(freq * 1.4, at);
    depth.gain.exponentialRampToValueAtTime(1, at + 1.6);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(level, at + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 2.6);
    mod.connect(depth).connect(carrier.frequency);
    carrier.connect(env).connect(this.bells);
    carrier.start(at);
    mod.start(at);
    carrier.stop(at + 2.7);
    mod.stop(at + 2.7);
  }

  private build() {
    const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
    if (!Audio) return;
    const ctx = new Audio();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    master.connect(limiter).connect(ctx.destination);
    this.master = master;

    // a hall made of decaying noise: room for everything to ring in
    const reverb = ctx.createConvolver();
    const seconds = 3.4;
    const room = ctx.createBuffer(2, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = room.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.6);
    }
    reverb.buffer = room;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    reverb.connect(wet).connect(master);
    this.reverb = reverb;

    // the breeze: noise through a soft band that opens as the wind rises
    const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < nd.length; i++) {
      brown = (brown + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      nd[i] = brown * 3.5;
    }
    const air = ctx.createBufferSource();
    air.buffer = noise;
    air.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 420;
    windFilter.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.03;
    air.connect(windFilter).connect(windGain);
    windGain.connect(master);
    windGain.connect(reverb);
    air.start();
    this.windFilter = windFilter;
    this.windGain = windGain;

    // the chord: four voices, each a sine and a slightly sharp triangle, under a low filter, breathing slowly
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.value = 900;
    padFilter.Q.value = 0.4;
    const padGain = ctx.createGain();
    padGain.gain.value = 0.1;
    padFilter.connect(padGain);
    padGain.connect(master);
    padGain.connect(reverb);
    const breath = ctx.createOscillator();
    const breathDepth = ctx.createGain();
    breath.frequency.value = 0.06;
    breathDepth.gain.value = 0.035;
    breath.connect(breathDepth).connect(padGain.gain);
    breath.start();
    this.padFilter = padFilter;
    this.voices = DAY_CHORDS[0].map((freq) => {
      const pair = [ctx.createOscillator(), ctx.createOscillator()];
      pair[0].type = "sine";
      pair[1].type = "triangle";
      pair[1].detune.value = 7;
      const voice = ctx.createGain();
      voice.gain.value = 0.22;
      pair.forEach((osc) => {
        osc.frequency.value = freq;
        osc.connect(voice);
        osc.start();
      });
      voice.connect(padFilter);
      return pair;
    });

    // the bells: dry, an echo that fades, and the hall
    const bells = ctx.createGain();
    bells.gain.value = 0.9;
    bells.connect(master);
    bells.connect(reverb);
    const echo = ctx.createDelay(1);
    echo.delayTime.value = 0.36;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.3;
    const echoOut = ctx.createGain();
    echoOut.gain.value = 0.35;
    bells.connect(echo);
    echo.connect(feedback).connect(echo);
    echo.connect(echoOut).connect(master);
    this.bells = bells;

    const mood = this.mood < 0 ? 0 : this.mood;
    this.mood = -1;
    this.setMood(mood, this.night);
  }
}

// sound-synth.js — every sound is synthesised with WebAudio, no audio files:
// a puttering radial engine whose note follows the throttle, wind that rises
// with airspeed, a bright chime when a ring or delivery lands, a soft thump
// for a touchdown and a sad descending buzz when the hull gives up. The
// context only starts on the first key or click, as browsers require.

export function createSoundSynth() {
  let ctx = null, engineOsc = null, engineGain = null, windGain = null, windFilter = null;

  function ensureStarted() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    ctx = new AudioCtor();

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    // Wind: looped filtered noise, gain tied to airspeed in update().
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const windSource = ctx.createBufferSource();
    windSource.buffer = noise;
    windSource.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter).connect(windGain).connect(ctx.destination);
    windSource.start();
  }

  function update(plane, flying) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const putter = 52 + plane.throttle * 74 + Math.sin(t * 31) * 3;
    engineOsc.frequency.setTargetAtTime(putter, t, 0.08);
    engineGain.gain.setTargetAtTime(flying ? 0.028 + plane.throttle * 0.05 : 0.008, t, 0.12);
    windGain.gain.setTargetAtTime(flying ? Math.max(0, (plane.speed - 55)) * 0.00045 : 0, t, 0.2);
    windFilter.frequency.setTargetAtTime(420 + plane.speed * 5, t, 0.2);
  }

  function tone(freq, seconds, type = 'sine', gain = 0.12, delay = 0) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const start = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(g).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  return {
    ensureStarted,
    update,
    ringChime() { tone(880, 0.35); tone(1318, 0.5, 'sine', 0.1, 0.09); },
    dropWhistle() { tone(720, 0.4, 'sine', 0.05); },
    touchdown() { tone(96, 0.4, 'triangle', 0.22); tone(64, 0.55, 'sine', 0.18, 0.05); },
    crashBuzz() { tone(220, 0.8, 'sawtooth', 0.14); tone(147, 1.0, 'sawtooth', 0.12, 0.12); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.55, 'triangle', 0.13, i * 0.13)); },
  };
}

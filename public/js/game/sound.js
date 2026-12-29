// Synthesised table tennis sounds: a short filtered click for the celluloid ball, tones for points.
let audio, noise;
const CLICK = { hit: [3200, 0.28], wall: [2100, 0.16] };
const TONES = { score: [440, 660, 0.25], powerup: [400, 900, 0.22] };

export function play(type) {
  try {
    audio ??= new AudioContext();
    const t = audio.currentTime, gain = audio.createGain();
    gain.connect(audio.destination);
    if (CLICK[type]) {
      const [freq, level] = CLICK[type];
      if (!noise) {
        noise = audio.createBuffer(1, audio.sampleRate * 0.05, audio.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audio.sampleRate * 0.006));
      }
      const src = audio.createBufferSource(), band = audio.createBiquadFilter();
      src.buffer = noise;
      band.type = 'bandpass'; band.frequency.value = freq; band.Q.value = 4;
      gain.gain.value = level * 3;
      src.connect(band).connect(gain);
      src.start(t);
    } else {
      const [from, to, length] = TONES[type];
      const osc = audio.createOscillator();
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + length);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + length);
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + length);
    }
  } catch { /* audio is optional */ }
}

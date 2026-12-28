let audio;
const TONES = { hit: [520, 300, 0.07, 'square'], wall: [240, 180, 0.06, 'sine'], score: [300, 700, 0.3, 'sine'], powerup: [400, 900, 0.22, 'sine'] };
export function play(type) {
  try {
    audio ??= new AudioContext();
    const [from, to, length, wave] = TONES[type];
    const t = audio.currentTime, osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + length);
  } catch { /* audio is optional */ }
}

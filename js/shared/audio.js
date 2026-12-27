// Som 100% sintetizado (WebAudio): efeitos curtos e ambiente contínuo que reage a hora, lago e altitude.
import { save } from './state.js';
import { clamp, rand } from './math.js';

let ac = null, master = null, noiseBuf = null, amb = null;
export function unlockAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = save.muted ? 0 : 1; master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, freq, q) => {
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
      s.connect(f).connect(g).connect(master); s.start(0, Math.random() * 2);
      return { f, g };
    };
    amb = { wind: loop('lowpass', 380, .4), water: loop('bandpass', 620, .7), under: loop('lowpass', 170, .6), cricket: 0, bird: 2 };
  } catch { ac = null; }
}
export const syncMute = () => { if (master) master.gain.value = save.muted ? 0 : 1; };

function tone(f0, f1, dur, type = 'sine', vol = .12, delay = 0) {
  if (!ac || save.muted) return;
  const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(.015, dur * .3)); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  o.connect(g).connect(master); o.start(t0); o.stop(t0 + dur + .03);
}
function hiss(freq, dur, vol, type = 'bandpass', q = 1, to = freq, delay = 0) {
  if (!ac || save.muted) return;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t0 = ac.currentTime + delay;
  s.buffer = noiseBuf; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t0); f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + dur * .12); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  s.connect(f).connect(g).connect(master); s.start(t0, Math.random() * 2.5, dur + .05);
}
// passo e escavação soam conforme o material
const SURF = { grama: [900, .09], terra: [420, .1], areia: [1500, .06], pedra: [2300, .07], madeira: [320, .15], neve: [2600, .07], folhas: [3200, .06] };
export const surfaceOf = key => /tabua|tronco|pier/.test(key) ? 'madeira' : /folha|palha|capim/.test(key) ? 'folhas' : /neve/.test(key) ? 'neve' : /areia|cascalho/.test(key) ? 'areia' : /pedr|fossil|telha|parede|osso|vidro|lanterna/.test(key) ? 'pedra' : /terra|trilha|argila/.test(key) ? 'terra' : 'grama';

export const Sfx = {
  bark() { for (const d of [0, .19]) { tone(520, 210, .12, 'sawtooth', .07, d); hiss(900, .1, .08, 'bandpass', 1.2, 500, d); } },
  coin() { tone(880, 1500, .12, 'sine', .08); },
  chomp() { for (const d of [0, .14]) hiss(1300, .07, .16, 'bandpass', 1.4, 700, d); },
  bad() { tone(320, 90, .45, 'triangle', .14); },
  good() { tone(520, 780, .14); tone(780, 1040, .16, 'sine', .1, .12); },
  toss() { hiss(700, .18, .1, 'bandpass', 1.5, 1900); },
  drink() { for (const d of [0, .13, .27]) tone(420, 760, .07, 'sine', .06, d); },
  step(key, k = 1) { const [f, v] = SURF[surfaceOf(key)]; hiss(f * rand(.85, 1.15), .09, v * k, 'bandpass', .9, f * .6); },
  dig(key) { const [f, v] = SURF[surfaceOf(key)]; hiss(f, .1, v * 1.6, 'bandpass', 1.1, f * .5); tone(150, 80, .06, 'triangle', .05); },
  pop(key = 'terra') { const [f, v] = SURF[surfaceOf(key)]; hiss(f * .8, .2, v * 2.4, 'bandpass', .8, f * .35); },
  place(key = 'terra') { const [f, v] = SURF[surfaceOf(key)]; hiss(f, .08, v * 1.8, 'bandpass', 1, f * .7); tone(130, 95, .07, 'triangle', .1); },
  splash(k = 1) { hiss(1100, .5 * k + .15, .22 * k, 'bandpass', .6, 320); hiss(3000, .3, .07 * k, 'highpass', .5, 1800, .04); },
  paddle() { hiss(700, .28, .06, 'bandpass', .9, 380); },
  shake() { for (let i = 0; i < 7; i++) hiss(1700, .07, .08, 'bandpass', 1, 1100, i * .09); },
  crash() { hiss(500, 1, .3, 'lowpass', .5, 140); for (let i = 0; i < 6; i++) hiss(2600, .12, .1, 'bandpass', 1, 1200, .1 + i * .11); tone(90, 40, .5, 'triangle', .2, .55); },
  quack() { for (const d of [0, .17]) tone(430, 330, .11, 'sawtooth', .035, d); },
};

// env: { dt, dayK, night, lake (0..1 proximidade), height, under, cave (0..1) }
export function ambience(e) {
  if (!amb || save.muted) return;
  const t = ac.currentTime, set = (p, v) => p.setTargetAtTime(v, t, .5), open = 1 - e.cave;
  set(amb.wind.g.gain, e.under ? 0 : (.012 + clamp((e.height - 36) / 40, 0, 1) * .06) * (.75 + .25 * Math.sin(t * .37)) * open);
  set(amb.water.g.gain, e.under ? 0 : e.lake * .035 * (.7 + .3 * Math.sin(t * 1.4)) * open);
  set(amb.under.g.gain, e.under ? .3 : 0);
  if (e.under || e.cave > .6) return;
  if ((amb.bird -= e.dt) < 0) {
    amb.bird = rand(1.5, 6);
    if (e.dayK > .6) { const f = rand(2200, 4200), n = 2 + Math.floor(Math.random() * 4), v = rand(.006, .02); for (let i = 0; i < n; i++) tone(f * rand(.9, 1.15), f * rand(.8, 1.3), rand(.05, .12), 'sine', v, i * rand(.09, .14)); }
  }
  if ((amb.cricket -= e.dt) < 0) { amb.cricket = rand(.5, .9); if (e.night) for (let i = 0; i < 3; i++) tone(4300, 4250, .035, 'triangle', .008, i * .055); }
}

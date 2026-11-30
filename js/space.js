// Shared pieces for the pages that place sounds in space: a safe output
// stage and a synthetic room.

// Everything goes through here on its way to the speakers: a level control,
// a compressor that turns down sudden peaks, and a soft clipper that can
// never pass a sample louder than full scale. Returns the node to connect to
// and two analysers (left, right) for looking at the result.
export function makeOutput(ctx, gain = 1) {
  const input = ctx.createGain();
  input.gain.value = gain;
  const comp = new DynamicsCompressorNode(ctx, { threshold: -18, knee: 12, ratio: 12, attack: 0.002, release: 0.25 });
  // The compressor adds make-up gain of its own, so trim before the clipper.
  const trim = ctx.createGain();
  trim.gain.value = 0.55;
  const clip = ctx.createWaveShaper();
  const curve = new Float32Array(1025);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / 512) - 1) * 1.6) * 0.95;
  clip.curve = curve;
  clip.oversample = '2x';
  input.connect(comp);
  comp.connect(trim);
  trim.connect(clip);
  clip.connect(ctx.destination);
  const split = ctx.createChannelSplitter(2);
  clip.connect(split);
  const anL = ctx.createAnalyser();
  const anR = ctx.createAnalyser();
  split.connect(anL, 0);
  split.connect(anR, 1);
  return { input, anL, anR };
}

// A room's echo as an impulse response: noise that fades by 60 dB over the
// given time and loses its top end as it goes.
export function makeIR(ctx, seconds) {
  const n = Math.max(1, Math.floor(seconds * ctx.sampleRate));
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      lp += (Math.random() * 2 - 1 - lp) * (0.6 - 0.45 * t);
      d[i] = lp * Math.pow(10, -3 * t) * (i < 200 ? i / 200 : 1);
    }
  }
  return buf;
}

// A unit vector for the Web Audio listener's frame (x right, y up, -z ahead)
// from an azimuth (0 ahead, positive to the right) and elevation in radians.
export const dirFrom = (az, el) => [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];

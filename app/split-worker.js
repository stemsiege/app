// STEMSIEGE — stem split worker (pure DSP, no model download)
// Method: STFT of the stereo mix, then
//  • harmonic/percussive separation by median filtering (Fitzgerald 2010)
//  • a "centre-ness" score per bin (how alike L and R are) to pick out centred vocals
//  • a low band for bass
// Masks always add up to 1, so the four stems sum back to the original mix.

const N = 4096, HOP = 1024, HALF = N / 2;
const OFFSET = N - HOP;          // first frame starts this far before sample 0
const OLA_NORM = (2 * HOP) / N;  // Hann sums to N/(2·HOP) at this overlap
const T_MED = 17, F_MED = 17; // median kernel sizes (frames, bins)

// ---------- FFT (in-place, radix-2) ----------
const rev = new Uint32Array(N);
for (let i = 0, bits = Math.log2(N); i < N; i++) {
  let r = 0;
  for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
  rev[i] = r;
}
const cosT = new Float64Array(N / 2), sinT = new Float64Array(N / 2);
for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos((2 * Math.PI * i) / N); sinT[i] = Math.sin((2 * Math.PI * i) / N); }

function fft(re, im, inverse) {
  for (let i = 0; i < N; i++) {
    const j = rev[i];
    if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  const sgn = inverse ? 1 : -1;
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1, step = N / size;
    for (let start = 0; start < N; start += size) {
      for (let k = 0, t = 0; k < half; k++, t += step) {
        const wr = cosT[t], wi = sgn * sinT[t];
        const a = start + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
  if (inverse) for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; }
}

// sqrt-Hann: analysis × synthesis = Hann (normalised by OLA_NORM)
const win = new Float64Array(N);
for (let i = 0; i < N; i++) win[i] = Math.sqrt(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));

const scratch = new Float64Array(32);
function median(vals, n) {
  for (let i = 0; i < n; i++) scratch[i] = vals[i];
  for (let i = 1; i < n; i++) { const v = scratch[i]; let j = i - 1; while (j >= 0 && scratch[j] > v) { scratch[j + 1] = scratch[j]; j--; } scratch[j + 1] = v; }
  return n & 1 ? scratch[n >> 1] : 0.5 * (scratch[(n >> 1) - 1] + scratch[n >> 1]);
}

function taperDown(f, a, b) { // 1 below a, 0 above b, cosine in between
  if (f <= a) return 1;
  if (f >= b) return 0;
  return 0.5 + 0.5 * Math.cos((Math.PI * (f - a)) / (b - a));
}

function splitStems(L, R, sr, opts = {}, onProgress = () => {}) {
  const vocalFocus = opts.vocalFocus ?? 3;
  const bassCut = opts.bassCut ?? 160;
  const len = L.length;
  const F = Math.ceil((len + OFFSET) / HOP);
  const K = T_MED, H = (T_MED - 1) / 2;
  const bins = HALF + 1;

  // per-bin static weights
  const low = new Float64Array(bins), hi = new Float64Array(bins);
  for (let k = 0; k < bins; k++) {
    const f = (k * sr) / N;
    low[k] = taperDown(f, bassCut * 0.75, bassCut * 1.35);
    hi[k] = taperDown(f, 7000, 12000);
  }

  // ring buffers
  const ring = Array.from({ length: K }, () => ({
    re: new Float64Array(N), im: new Float64Array(N),
    S: new Float64Array(bins), C: new Float64Array(bins), P: new Float64Array(bins),
  }));

  const names = ["vocals", "drums", "bass", "other"];
  const out = {};
  names.forEach((n) => (out[n] = [new Int16Array(len), new Int16Array(len)]));
  const acc = [0, 1, 2].map(() => [new Float64Array(N), new Float64Array(N)]); // vocals, drums, bass
  const masks = [new Float64Array(bins), new Float64Array(bins), new Float64Array(bins)];
  const wr = new Float64Array(N), wi = new Float64Array(N);
  const tvals = new Float64Array(K), fvals = new Float64Array(F_MED);
  const clamp16 = (x) => { const v = Math.round(x * 32767); return v > 32767 ? 32767 : v < -32768 ? -32768 : v; };

  function analyse(t) {
    const slot = ring[t % K];
    const s0 = t * HOP - OFFSET;
    const { re, im, S, C, P } = slot;
    for (let n = 0; n < N; n++) {
      const i = s0 + n;
      const inR = i >= 0 && i < len;
      re[n] = inR ? L[i] * win[n] : 0;
      im[n] = inR ? R[i] * win[n] : 0;
    }
    fft(re, im, false);
    for (let k = 0; k < bins; k++) {
      const nk = (N - k) % N;
      const lr = 0.5 * (re[k] + re[nk]), li = 0.5 * (im[k] - im[nk]);
      const rr = 0.5 * (im[k] + im[nk]), ri = -0.5 * (re[k] - re[nk]);
      const pl = lr * lr + li * li, pr = rr * rr + ri * ri;
      S[k] = Math.sqrt(pl) + Math.sqrt(pr);
      const c = (2 * (lr * rr + li * ri)) / (pl + pr + 1e-12);
      C[k] = c < 0 ? 0 : c > 1 ? 1 : c;
    }
    const fh = (F_MED - 1) / 2;
    for (let k = 0; k < bins; k++) {
      let n = 0;
      for (let j = k - fh; j <= k + fh; j++) if (j >= 0 && j < bins) fvals[n++] = S[j];
      P[k] = median(fvals, n);
    }
  }

  function synth(p) {
    const slot = ring[p % K];
    const lo = Math.max(0, p - H), hiF = Math.min(F - 1, p + H);
    for (let k = 0; k < bins; k++) {
      let n = 0;
      for (let t = lo; t <= hiF; t++) tvals[n++] = ring[t % K].S[k];
      const Hm = median(tvals, n), Pm = slot.P[k];
      const h2 = Hm * Hm, p2 = Pm * Pm;
      const mH = (h2 + 1e-12) / (h2 + p2 + 2e-12);
      const mP = 1 - mH;
      const cen = Math.pow(slot.C[k], vocalFocus);
      masks[0][k] = mH * (1 - low[k]) * hi[k] * cen; // vocals
      masks[1][k] = mP;                              // drums
      masks[2][k] = mH * low[k];                     // bass
    }
    for (let s = 0; s < 3; s++) {
      const m = masks[s];
      for (let k = 0; k < N; k++) {
        const mk = m[k <= HALF ? k : N - k];
        wr[k] = slot.re[k] * mk; wi[k] = slot.im[k] * mk;
      }
      fft(wr, wi, true); // real part = left, imag part = right (masks are real & symmetric)
      const [aL, aR] = acc[s];
      for (let n = 0; n < N; n++) { const g = win[n] * OLA_NORM; aL[n] += wr[n] * g; aR[n] += wi[n] * g; }
    }
    // samples [s0, s0+HOP) are now final
    const s0 = p * HOP - OFFSET;
    for (let n = 0; n < HOP; n++) {
      const i = s0 + n;
      if (i < 0 || i >= len) continue;
      const vl = acc[0][0][n], vr = acc[0][1][n], dl = acc[1][0][n], dr = acc[1][1][n], bl = acc[2][0][n], br = acc[2][1][n];
      out.vocals[0][i] = clamp16(vl); out.vocals[1][i] = clamp16(vr);
      out.drums[0][i] = clamp16(dl); out.drums[1][i] = clamp16(dr);
      out.bass[0][i] = clamp16(bl); out.bass[1][i] = clamp16(br);
      out.other[0][i] = clamp16(L[i] - vl - dl - bl); out.other[1][i] = clamp16(R[i] - vr - dr - br);
    }
    for (const [aL, aR] of acc) {
      aL.copyWithin(0, HOP); aL.fill(0, N - HOP);
      aR.copyWithin(0, HOP); aR.fill(0, N - HOP);
    }
  }

  for (let t = 0; t < F; t++) {
    analyse(t);
    if (t >= H) synth(t - H);
    if (t % 64 === 0) onProgress(t / F);
  }
  for (let p = Math.max(0, F - H); p < F; p++) synth(p);
  onProgress(1);

  // waveform peaks for the UI
  const peaks = {};
  const B = 240;
  for (const n of names) {
    const pk = new Float32Array(B);
    const [a, b] = out[n];
    const step = Math.max(1, Math.floor(len / B));
    for (let i = 0; i < B; i++) {
      let m = 0;
      for (let j = i * step, e = Math.min(len, j + step); j < e; j += 4) { const v = Math.max(Math.abs(a[j]), Math.abs(b[j])); if (v > m) m = v; }
      pk[i] = m / 32768;
    }
    peaks[n] = pk;
  }
  return { out, peaks };
}

if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof module === "undefined") {
  self.onmessage = (e) => {
    const { L, R, sr, opts } = e.data;
    try {
      const { out, peaks } = splitStems(L, R, sr, opts, (p) => self.postMessage({ type: "progress", p }));
      const transfer = [];
      Object.values(out).forEach(([a, b]) => transfer.push(a.buffer, b.buffer));
      self.postMessage({ type: "done", out, peaks }, transfer);
    } catch (err) {
      self.postMessage({ type: "error", message: err.message });
    }
  };
}
if (typeof module !== "undefined") module.exports = { splitStems };

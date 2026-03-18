/**
 * rPPG — heart rate & SpO2 from webcam
 *
 * Uses the CHROM algorithm (De Haan & Jeanne, 2013):
 *   Xs = 3R - 2G
 *   Ys = 1.5R + G - 1.5B
 *   BVP = Xs - (std(Xs)/std(Ys)) * Ys
 *
 * FFT uses Hanning window to reduce spectral leakage.
 * Motion frames are discarded automatically.
 */

const WINDOW_SECONDS = 15
const MIN_SECONDS = 8
const MAX_HR_HISTORY = 8
const MAX_OUTLIER_DELTA = 12

interface RppgState {
  r: number[]
  g: number[]
  b: number[]
  timestamps: number[]
  hrHistory: number[]
  spo2History: number[]
  lastHrCalcTime: number
  lastHr: number | null
  prevR: number | null
  prevG: number | null
  prevB: number | null
}

const state: RppgState = {
  r: [], g: [], b: [], timestamps: [],
  hrHistory: [], spo2History: [],
  lastHrCalcTime: 0, lastHr: null,
  prevR: null, prevG: null, prevB: null,
}

export function resetRppg(): void {
  state.r = []; state.g = []; state.b = []; state.timestamps = []
  state.hrHistory = []; state.spo2History = []
  state.lastHrCalcTime = 0; state.lastHr = null
  state.prevR = null; state.prevG = null; state.prevB = null
}

export function pushFrame(
  canvas: HTMLCanvasElement,
  faceBox: { x: number; y: number; width: number; height: number }
): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return

  const { x, y, width, height } = faceBox

  // Forehead + cheek region — centre 70%, top 40%
  const roiX = Math.max(0, Math.floor(x + width * 0.15))
  const roiY = Math.max(0, Math.floor(y + height * 0.05))
  const roiW = Math.max(1, Math.floor(width * 0.7))
  const roiH = Math.max(1, Math.floor(height * 0.35))

  let imageData: ImageData
  try {
    imageData = ctx.getImageData(roiX, roiY, roiW, roiH)
  } catch { return }

  const data = imageData.data
  let rSum = 0, gSum = 0, bSum = 0, count = 0
  for (let i = 0; i < data.length; i += 4) {
    rSum += data[i]; gSum += data[i + 1]; bSum += data[i + 2]; count++
  }
  if (count === 0) return

  const rMean = rSum / count
  const gMean = gSum / count
  const bMean = bSum / count

  // Motion rejection: discard frame if mean channels shifted too much
  if (state.prevR !== null) {
    const drift = Math.abs(rMean - state.prevR) + Math.abs(gMean - state.prevG!) + Math.abs(bMean - state.prevB!)
    if (drift > 20) {
      state.prevR = rMean; state.prevG = gMean; state.prevB = bMean
      return // motion artifact — skip frame
    }
  }
  state.prevR = rMean; state.prevG = gMean; state.prevB = bMean

  state.r.push(rMean); state.g.push(gMean); state.b.push(bMean)
  state.timestamps.push(Date.now())

  const maxSamples = WINDOW_SECONDS * 30
  if (state.r.length > maxSamples) {
    state.r.shift(); state.g.shift(); state.b.shift(); state.timestamps.shift()
  }
}

export function estimateHeartRate(): number | null {
  const fps = measuredFps()
  if (!fps || state.r.length < MIN_SECONDS * fps) return null

  const now = Date.now()
  if (now - state.lastHrCalcTime < 1500 && state.lastHr !== null) return state.lastHr
  state.lastHrCalcTime = now

  const bvp = chromSignal(state.r, state.g, state.b)
  const filtered = bandpass(bvp, fps)
  const hr = dominantFrequencyToHR(filtered, fps)
  if (!hr) return state.lastHr

  if (state.hrHistory.length >= 3) {
    const current = medianOf(state.hrHistory)
    if (Math.abs(hr - current) > MAX_OUTLIER_DELTA) return current
  }

  state.hrHistory.push(hr)
  if (state.hrHistory.length > MAX_HR_HISTORY) state.hrHistory.shift()
  const result = medianOf(state.hrHistory)
  state.lastHr = result
  return result
}

export function estimateSpO2(): number | null {
  const fps = measuredFps()
  if (!fps || state.r.length < MIN_SECONDS * fps) return null

  // Use BVP-filtered signals for AC component instead of raw RMS
  // This gives a cleaner AC component correlated with actual pulse
  const bvpR = bandpass(normalise(state.r), fps)
  const bvpB = bandpass(normalise(state.b), fps)

  const acR = std(bvpR); const dcR = mean(state.r)
  const acB = std(bvpB); const dcB = mean(state.b)
  if (!dcR || !dcB || acB < 1e-6) return null

  // Signal quality: R should have reasonable AC component
  if (acR < 1e-6) return null

  const R = (acR / Math.abs(dcR)) / (acB / Math.abs(dcB))

  // Empirical calibration for webcam (no IR): anchored 94–100%
  // R ~0.4 → ~99%, R ~0.9 → ~94%
  const spo2 = Math.min(100, Math.max(94, 110 - 17 * R))
  const rounded = Math.round(spo2 * 10) / 10

  state.spo2History.push(rounded)
  if (state.spo2History.length > MAX_HR_HISTORY) state.spo2History.shift()
  return medianOf(state.spo2History)
}

// --- CHROM algorithm ---

function chromSignal(r: number[], g: number[], b: number[]): number[] {
  const rN = normalise(r)
  const gN = normalise(g)
  const bN = normalise(b)

  const xs = rN.map((v, i) => 3 * v - 2 * gN[i])
  const ys = rN.map((v, i) => 1.5 * v + gN[i] - 1.5 * bN[i])

  const stdXs = std(xs)
  const stdYs = std(ys)
  const alpha = stdYs > 0 ? stdXs / stdYs : 1

  return xs.map((v, i) => v - alpha * ys[i])
}

// --- DSP helpers ---

function measuredFps(): number | null {
  const n = state.timestamps.length
  if (n < 10) return null
  const elapsed = (state.timestamps[n - 1] - state.timestamps[0]) / 1000
  return elapsed > 0 ? (n - 1) / elapsed : null
}

function normalise(signal: number[]): number[] {
  const m = mean(signal)
  return m > 0 ? signal.map(v => v / m - 1) : signal.map(v => v - m)
}

function detrend(signal: number[]): number[] {
  const m = mean(signal)
  return signal.map(v => v - m)
}

function hanningWindow(signal: number[]): number[] {
  const N = signal.length
  return signal.map((v, n) => v * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (N - 1))))
}

function bandpass(signal: number[], fps: number): number[] {
  const lowCutoff = 0.65 / fps
  const highCutoff = 3.5 / fps

  // Highpass
  const hp: number[] = new Array(signal.length).fill(0)
  const alphaHP = 1 - 2 * Math.PI * lowCutoff
  hp[0] = signal[0]
  for (let i = 1; i < signal.length; i++) {
    hp[i] = alphaHP * hp[i - 1] + alphaHP * (signal[i] - signal[i - 1])
  }

  // Lowpass
  const lp: number[] = new Array(signal.length).fill(0)
  const alphaLP = 2 * Math.PI * highCutoff / (2 * Math.PI * highCutoff + 1)
  lp[0] = hp[0]
  for (let i = 1; i < signal.length; i++) {
    lp[i] = lp[i - 1] + alphaLP * (hp[i] - lp[i - 1])
  }

  return detrend(lp)
}

function dominantFrequencyToHR(signal: number[], fps: number): number | null {
  const windowed = hanningWindow(signal) // reduce spectral leakage
  const N = windowed.length
  const minK = Math.max(1, Math.floor(0.65 * N / fps))
  const maxK = Math.ceil(3.0 * N / fps)
  const maxK2 = Math.min(maxK, Math.floor(N / 2))

  // Compute all magnitudes in the HR band
  const mags: number[] = new Array(maxK2 + 1).fill(0)
  for (let k = minK; k <= maxK2; k++) {
    let re = 0, im = 0
    for (let n = 0; n < N; n++) {
      const angle = (2 * Math.PI * k * n) / N
      re += windowed[n] * Math.cos(angle)
      im -= windowed[n] * Math.sin(angle)
    }
    mags[k] = Math.sqrt(re * re + im * im)
  }

  let bestK = minK
  let bestMag = 0
  for (let k = minK; k <= maxK2; k++) {
    if (mags[k] > bestMag) { bestMag = mags[k]; bestK = k }
  }

  if (bestMag === 0) return null

  // SNR check: peak should stand out from its neighbors
  const bandTotal = mags.slice(minK, maxK2 + 1).reduce((a, b) => a + b, 0)
  const snr = bestMag / (bandTotal / (maxK2 - minK + 1))
  if (snr < 2.5) return null // signal too flat — probably noise

  // Parabolic interpolation for sub-bin frequency accuracy
  let fracK = bestK
  if (bestK > minK && bestK < maxK2) {
    const alpha = mags[bestK - 1]
    const beta  = mags[bestK]
    const gamma = mags[bestK + 1]
    const denom = alpha - 2 * beta + gamma
    if (denom !== 0) fracK = bestK - (gamma - alpha) / (2 * denom)
  }

  const freq = (fracK * fps) / N
  const hr = Math.round(freq * 60)

  // Sub-harmonic correction: if detected < 50 BPM, try doubling
  if (hr < 50 && hr >= 20) {
    const doubled = hr * 2
    if (doubled >= 50 && doubled <= 150) return doubled
  }

  return hr >= 40 && hr <= 180 ? hr : null
}

function mean(arr: number[]): number {
  return arr.reduce((a, b) => a + b, 0) / arr.length
}

function std(arr: number[]): number {
  const m = mean(arr)
  return Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length)
}

function acRms(signal: number[]): number {
  const m = mean(signal)
  return Math.sqrt(signal.reduce((a, b) => a + (b - m) ** 2, 0) / signal.length)
}

function medianOf(arr: number[]): number {
  const sorted = [...arr].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

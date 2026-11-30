// Canvas-generated map images: colored category badges, cluster bubbles and name labels.
// MapLibre draws these on the GPU, so they stay smooth at any zoom.

const PR = 2 // device pixel ratio the images are drawn at

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src })
}


/** Game-style pin: white rounded tile with a dark glyph and a small pointer underneath. */
export async function makeBadge(color: string, icon: string | null): Promise<ImageData> {
  const W = 26 * PR, T = 24 * PR, P = 5 * PR, r = 6 * PR, x0 = PR, y0 = PR, w = W - 2 * PR
  const cv = document.createElement('canvas'); cv.width = W; cv.height = T + P + 2 * PR
  const g = cv.getContext('2d')!
  const shape = (dy: number) => {
    g.beginPath(); g.moveTo(x0 + r, y0 + dy); g.lineTo(x0 + w - r, y0 + dy); g.arcTo(x0 + w, y0 + dy, x0 + w, y0 + r + dy, r)
    g.lineTo(x0 + w, y0 + T - r + dy); g.arcTo(x0 + w, y0 + T + dy, x0 + w - r, y0 + T + dy, r)
    g.lineTo(W / 2 + P, y0 + T + dy); g.lineTo(W / 2, y0 + T + P + dy); g.lineTo(W / 2 - P, y0 + T + dy)
    g.lineTo(x0 + r, y0 + T + dy); g.arcTo(x0, y0 + T + dy, x0, y0 + T - r + dy, r)
    g.lineTo(x0, y0 + r + dy); g.arcTo(x0, y0 + dy, x0 + r, y0 + dy, r); g.closePath()
  }
  shape(PR); g.fillStyle = 'rgba(0,0,0,.5)'; g.fill()
  shape(0); g.fillStyle = '#f5f5f7'; g.fill(); g.lineWidth = 1.6 * PR; g.strokeStyle = '#1b1d24'; g.stroke()
  g.fillStyle = color; g.fillRect(x0 + 4 * PR, y0 + T - 3 * PR, w - 8 * PR, 1.6 * PR) // thin type color line
  if (icon) {
    try {
      const im = await loadImg(icon)
      const q = Math.round(T * 0.66)
      const t = document.createElement('canvas'); t.width = t.height = q
      const tg = t.getContext('2d')!
      tg.drawImage(im, 0, 0, q, q); tg.globalCompositeOperation = 'source-in'; tg.fillStyle = '#16171c'; tg.fillRect(0, 0, q, q)
      g.drawImage(t, (W - q) / 2, y0 + (T - q) / 2 - PR)
    } catch { /* plain pin */ }
  } else { g.beginPath(); g.arc(W / 2, y0 + T / 2, T * 0.16, 0, 7); g.fillStyle = color; g.fill() }
  return g.getImageData(0, 0, cv.width, cv.height)
}

/** Cluster bubble showing how many markers are grouped there. */
export function makeCluster(label: string): ImageData {
  const n = parseFloat(label) * (label.endsWith('k') ? 1000 : 1)
  const d = (n < 10 ? 30 : n < 50 ? 36 : n < 200 ? 42 : n < 1000 ? 48 : 54) * PR
  const cv = document.createElement('canvas'); cv.width = cv.height = d
  const g = cv.getContext('2d')!
  const r = d / 2
  g.beginPath(); g.arc(r, r, r - PR, 0, 7); g.fillStyle = 'rgba(20,21,26,.35)'; g.fill()
  g.beginPath(); g.arc(r, r, r - 5 * PR, 0, 7); g.fillStyle = '#14151a'; g.fill()
  g.lineWidth = 2.5 * PR; g.strokeStyle = '#fff'; g.stroke()
  g.fillStyle = '#fff'; g.font = `700 ${13 * PR}px Barlow, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(label, r, r + PR)
  return g.getImageData(0, 0, d, d)
}

/** Small name label shown under markers when zoomed in close. */
export function makeLabel(text: string): ImageData {
  const fs = 12 * PR, pad = 6 * PR
  const t = text.length > 28 ? text.slice(0, 27) + '…' : text
  const m = document.createElement('canvas').getContext('2d')!
  m.font = `600 ${fs}px Barlow, system-ui, sans-serif`
  const w = Math.ceil(m.measureText(t).width) + pad * 2, h = fs + pad * 1.4
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const g = cv.getContext('2d')!
  g.fillStyle = 'rgba(14,15,19,.86)'
  const rr = h / 2
  g.beginPath(); g.moveTo(rr, 0); g.arcTo(w, 0, w, h, rr); g.arcTo(w, h, 0, h, rr); g.arcTo(0, h, 0, 0, rr); g.arcTo(0, 0, w, 0, rr); g.fill()
  g.fillStyle = '#fff'; g.font = `600 ${fs}px Barlow, system-ui, sans-serif`; g.textBaseline = 'middle'; g.fillText(t, pad, h / 2 + PR * 0.5)
  return g.getImageData(0, 0, w, h)
}

export const IMAGE_PIXEL_RATIO = PR

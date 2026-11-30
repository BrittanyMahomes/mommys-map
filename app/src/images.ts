// Canvas-generated map images: colored category badges, cluster bubbles and name labels.
// MapLibre draws these on the GPU, so they stay smooth at any zoom.

const PR = 2 // device pixel ratio the images are drawn at

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src })
}

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

/** Round badge in the section color with the category's icon on top. */
export async function makeBadge(color: string, icon: string | null): Promise<ImageData> {
  const S = 30 * PR
  const cv = document.createElement('canvas'); cv.width = cv.height = S
  const g = cv.getContext('2d')!
  const r = S / 2
  g.beginPath(); g.arc(r, r + PR, r - 3 * PR, 0, 7); g.fillStyle = 'rgba(0,0,0,.45)'; g.fill() // shadow
  g.beginPath(); g.arc(r, r, r - 3 * PR, 0, 7); g.fillStyle = color; g.fill()
  g.lineWidth = 2 * PR; g.strokeStyle = '#fff'; g.stroke()
  const dark = lum(color) > 0.62
  if (icon) {
    try {
      const im = await loadImg(icon)
      const q = S * 0.56
      const t = document.createElement('canvas'); t.width = t.height = q
      const tg = t.getContext('2d')!
      tg.drawImage(im, 0, 0, q, q)
      tg.globalCompositeOperation = 'source-in'; tg.fillStyle = dark ? '#14151a' : '#ffffff'; tg.fillRect(0, 0, q, q)
      g.drawImage(t, r - q / 2, r - q / 2)
    } catch { /* icon failed: plain badge */ }
  } else {
    g.beginPath(); g.arc(r, r, S * 0.12, 0, 7); g.fillStyle = dark ? '#14151a' : '#fff'; g.fill()
  }
  return g.getImageData(0, 0, S, S)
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

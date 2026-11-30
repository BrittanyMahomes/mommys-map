// Data loading, projection and section setup for the Leonida map.

export interface RawCat { k: string; n: string; g: string; gn: string; i: string; c: boolean; col: string }
export interface RawData { cats: RawCat[]; mk: (number | string)[][]; icons: Record<string, string> }

export interface Section { id: string; name: string; color: string; defaultOn: boolean; count: number }
export interface Category {
  ix: number; key: string; name: string; sub: string; section: string;
  icon: string | null; collectible: boolean; markers: Marker[]; search: string
}
export interface Marker {
  i: number; id: string; name: string; desc: string; cat: number; lng: number; lat: number; search: string
}

// Each section gets one clear color so you can tell markers apart at a glance.
const SECTION_STYLE: Record<string, { color: string; on: boolean; order: number }> = {
  'Points of Interest': { color: '#4fb3ff', on: true, order: 1 },
  'Activities':         { color: '#a3e635', on: true, order: 2 },
  'Robberies':          { color: '#3ddc84', on: true, order: 3 },
  'Food & Drink':       { color: '#ff8a3d', on: true, order: 4 },
  'Style':              { color: '#ff6fcf', on: true, order: 5 },
  'Sports':             { color: '#22d3ee', on: true, order: 6 },
  'Racing':             { color: '#fb7185', on: true, order: 7 },
  'Illegal Operations': { color: '#ef4444', on: true, order: 8 },
  'Easter Eggs':        { color: '#f0abfc', on: true, order: 9 },
  'Locations':          { color: '#e2e8f0', on: true, order: 10 },
  'Exploration':        { color: '#2dd4bf', on: true, order: 11 },
  'Collectibles':       { color: '#ffc531', on: false, order: 0 },
  'Random Encounters':  { color: '#b18cff', on: false, order: 12 },
  'Vehicles':           { color: '#94a3b8', on: false, order: 13 },
}

// --- projection ---------------------------------------------------------
// Game coordinates -> poster pixels (5775 x 7900), fitted from known town positions.
// The poster sits inside an 8192px square at zoom 13 of a standard web-mercator tile grid.
const WORLD = 256 * 2 ** 13, OFF_X = 4064 * 256 + 1208, OFF_Y = 4064 * 256 + 146
export const toLngLat = (x: number, y: number): [number, number] => {
  const px = 0.398927 * x - 0.000126 * y + 4338.1
  const py = -0.01216 * x - 0.383237 * y + 4237.6
  return posterToLngLat(px, py)
}
export const posterToLngLat = (px: number, py: number): [number, number] => {
  const X = OFF_X + px, Y = OFF_Y + py
  const lng = (X / WORLD) * 360 - 180
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * Y) / WORLD))) * 180) / Math.PI
  return [lng, lat]
}
export const POSTER_BOUNDS: [[number, number], [number, number]] = [posterToLngLat(0, 7900), posterToLngLat(5775, 0)]

export const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ')

const nice = (k: string) =>
  k.replace(/^native_(vehicle_)?/, '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

function sectionOf(c: RawCat): [string, string] {
  if (c.c || /collect/.test(c.g)) return ['Collectibles', c.gn || nice(c.g || 'collectibles')]
  if (/vehicle/.test(c.g) || /vehicle/.test(c.k)) return ['Vehicles', c.gn || nice(c.g)]
  return [c.gn || nice(c.g || 'other'), '']
}

export interface MapData { sections: Section[]; cats: Category[]; markers: Marker[]; sectionColor: Record<string, string> }

export async function loadData(): Promise<MapData> {
  const raw: RawData = await (await fetch('data.json')).json()
  const cats: Category[] = raw.cats.map((c, ix) => {
    const [section, sub] = sectionOf(c)
    return { ix, key: c.k, name: c.n, sub, section, icon: raw.icons[c.i] || null, collectible: c.c, markers: [], search: norm(c.n) }
  })
  const markers: Marker[] = raw.mk.map((r, i) => {
    const [x, y, ci] = r as number[]
    const cat = cats[ci]
    const name = (r[3] as string) || cat.name
    const [lng, lat] = toLngLat(x, y)
    const m: Marker = { i, id: `${cat.key}|${x}|${y}`, name, desc: (r[4] as string) || '', cat: ci, lng, lat, search: norm(name + ' ' + cat.name) }
    cat.markers.push(m)
    return m
  })
  const counts: Record<string, number> = {}
  for (const c of cats) counts[c.section] = (counts[c.section] || 0) + c.markers.length
  const sections: Section[] = Object.keys(counts)
    .filter((s) => counts[s] > 0)
    .map((s) => ({ id: s, name: s, color: SECTION_STYLE[s]?.color || '#cbd5e1', defaultOn: SECTION_STYLE[s]?.on ?? true, count: counts[s] }))
    .sort((a, b) => (SECTION_STYLE[a.id]?.order ?? 50) - (SECTION_STYLE[b.id]?.order ?? 50))
  const sectionColor = Object.fromEntries(sections.map((s) => [s.id, s.color]))
  // cats keeps its original indexes (markers point at them); empty categories are skipped in the UI
  return { sections, cats, markers, sectionColor }
}

// --- local storage ------------------------------------------------------
export const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v == null ? d : (JSON.parse(v) as T) } catch { return d } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* storage blocked */ } },
}

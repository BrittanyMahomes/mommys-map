import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import maplibregl, { type GeoJSONSource, type MapGeoJSONFeature } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { POSTER_BOUNDS, type MapData, type Marker } from './data'
import { IMAGE_PIXEL_RATIO, makeBadge, makeLabel } from './images'

export interface MapHandle {
  flyTo(m: Marker): void
  fitMarkers(ms: Marker[]): void
  fitAll(): void
  zoomBy(d: number): void
  resize(): void
  project(m: Marker): { x: number; y: number } | null
  onMove(fn: () => void): () => void
}
interface Props {
  data: MapData
  visible: Marker[]
  found: Set<string>
  selected: Marker | null
  onSelect(m: Marker | null): void
  onHover(h: { m: Marker; x: number; y: number } | null): void
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
const panelW = () => (window.innerWidth <= 820 ? 0 : document.querySelector('.panel.closed') ? 110 : (document.querySelector('.panel') as HTMLElement | null)?.offsetWidth ?? 0)
const padFor = () => (window.innerWidth <= 820 ? { top: 70, bottom: 170, left: 30, right: 30 } : { top: 100, bottom: 60, left: panelW() + 60, right: 80 })
const fitPad = () => (window.innerWidth <= 820 ? { top: 60, bottom: 140, left: 10, right: 10 } : { top: 80, bottom: 20, left: panelW() + 20, right: 20 })

const MapView = forwardRef<MapHandle, Props>(function MapView({ data, visible, found, selected, onSelect, onHover }, ref) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const ready = useRef(false)
  const pending = useRef<() => void>(() => {})
  const cb = useRef({ onSelect, onHover }); cb.current = { onSelect, onHover }

  // --- create the map once ---
  useEffect(() => {
    const base = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '')
    const [[w, s], [e, n]] = POSTER_BOUNDS
    const m = new maplibregl.Map({
      container: el.current!,
      style: {
        version: 8,
        sources: {
          poster: { type: 'raster', tiles: [base + 'tiles/{z}/{x}/{y}.webp'], tileSize: 256, minzoom: 8, maxzoom: 13, bounds: [w, s, e, n] },
        },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#121318' } },
          { id: 'poster', type: 'raster', source: 'poster', paint: { 'raster-fade-duration': 180 } },
        ],
      },
      bounds: [w, s, e, n],
      fitBoundsOptions: { padding: fitPad() },
      minZoom: 7.6,
      maxZoom: 14.6,
      maxBounds: [[w - (e - w) * 0.35, s - (n - s) * 0.2], [e + (e - w) * 0.35, n + (n - s) * 0.2]],
      renderWorldCopies: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: false,
      fadeDuration: 150,
    })
    m.touchZoomRotate.disableRotation()
    map.current = m

    // Cluster bubbles and labels are generated on demand.
    m.on('styleimagemissing', (ev) => {
      const id = ev.id
      if (m.hasImage(id)) return
      if (id.startsWith('t:')) {
        const mk = data.markers[+id.slice(2)]
        if (mk) m.addImage(id, makeLabel(mk.name), { pixelRatio: IMAGE_PIXEL_RATIO })
      }
    })

    m.on('load', async () => {
      // one colored badge per category
      await Promise.all(
        data.cats.filter((c) => c.markers.length).map(async (c) => {
          const img = await makeBadge(data.sectionColor[c.section], c.icon)
          if (!m.hasImage('b:' + c.ix)) m.addImage('b:' + c.ix, img, { pixelRatio: IMAGE_PIXEL_RATIO })
        }),
      )
      m.addSource('pts', { type: 'geojson', data: EMPTY, buffer: 64 })
      m.addSource('sel', { type: 'geojson', data: EMPTY })
      m.addLayer({
        id: 'points', type: 'symbol', source: 'pts',
        layout: {
          'icon-image': ['concat', 'b:', ['to-string', ['get', 'c']]],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.78, 11, 0.9, 14, 1.08],
          'icon-allow-overlap': ['step', ['zoom'], false, 13.2, true],
          'icon-padding': 1, 'icon-anchor': 'bottom',
          'symbol-sort-key': ['get', 'p'],
        },
        paint: { 'icon-opacity': ['case', ['==', ['get', 'f'], 1], 0.4, 1] },
      })
      m.addLayer({
        id: 'labels', type: 'symbol', source: 'pts', minzoom: 11.9,
        layout: {
          'icon-image': ['concat', 't:', ['to-string', ['get', 'i']]],
          'icon-anchor': 'top', 'icon-offset': [0, 3], 'icon-padding': 2,
          'symbol-sort-key': ['get', 'p'],
        },
        paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], 11.9, 0, 12.3, 1] },
      })
      m.addLayer({
        id: 'sel', type: 'symbol', source: 'sel',
        layout: { 'icon-image': ['concat', 'b:', ['to-string', ['get', 'c']]], 'icon-size': 1.45, 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
      })
      const pick = (f?: MapGeoJSONFeature) => (f ? data.markers[f.properties.i as number] : undefined)
      m.on('click', 'sel', (ev) => ev.preventDefault())
      m.on('click', 'points', (ev) => { const mk = pick(ev.features?.[0]); if (mk) { ev.preventDefault(); cb.current.onSelect(mk) } })
      m.on('click', (ev) => {
        if (ev.defaultPrevented) return
        if (!m.queryRenderedFeatures(ev.point, { layers: ['points', 'sel'] }).length) cb.current.onSelect(null)
      })
      for (const l of ['points', 'sel']) {
        m.on('mouseenter', l, () => (m.getCanvas().style.cursor = 'pointer'))
        m.on('mouseleave', l, () => { m.getCanvas().style.cursor = ''; cb.current.onHover(null) })
      }
      m.on('mousemove', 'points', (ev) => { const mk = pick(ev.features?.[0]); if (mk) cb.current.onHover({ m: mk, x: ev.point.x, y: ev.point.y }) })
      m.on('movestart', () => cb.current.onHover(null))

      ready.current = true
      pending.current()
    })
    return () => { m.remove(); map.current = null; ready.current = false }
  }, [data])

  // --- push visible markers into the map ---
  useEffect(() => {
    const run = () => {
      const src = map.current?.getSource('pts') as GeoJSONSource | undefined
      if (!src) return
      src.setData({
        type: 'FeatureCollection',
        features: visible.map((mk) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [mk.lng, mk.lat] },
          properties: { i: mk.i, c: mk.cat, f: found.has(mk.id) ? 1 : 0, p: data.cats[mk.cat].collectible ? 0 : 1 },
        })),
      })
    }
    if (ready.current) run(); else pending.current = run
  }, [visible, found, data])

  // --- selection ring ---
  useEffect(() => {
    const src = map.current?.getSource('sel') as GeoJSONSource | undefined
    src?.setData(selected ? { type: 'Feature', geometry: { type: 'Point', coordinates: [selected.lng, selected.lat] }, properties: { c: selected.cat } } : EMPTY)
  }, [selected])

  useImperativeHandle(ref, () => {
    const flyTo = (mk: Marker) => {
      const m = map.current; if (!m) return
      m.flyTo({ center: [mk.lng, mk.lat], zoom: Math.max(m.getZoom(), 12.5), speed: 1.6, curve: 1.3, essential: true, offset: window.innerWidth <= 820 ? [0, -90] : [panelW() / 2 - 120, 0] })
    }
    return {
    flyTo,
    fitMarkers(ms) {
      const m = map.current; if (!m || !ms.length) return
      if (ms.length === 1) return flyTo(ms[0])
      const b = new maplibregl.LngLatBounds()
      ms.forEach((x) => b.extend([x.lng, x.lat]))
      m.fitBounds(b, { padding: padFor(), maxZoom: 12.5, duration: 900 })
    },
    fitAll() { map.current?.fitBounds(POSTER_BOUNDS, { padding: fitPad(), duration: 800 }) },
    zoomBy(d) { const m = map.current; if (m) m.easeTo({ zoom: m.getZoom() + d, duration: 300 }) },
    resize() { map.current?.resize() },
    project(mk) { const m = map.current; if (!m) return null; const p = m.project([mk.lng, mk.lat]); return { x: p.x, y: p.y } },
    onMove(fn) { const m = map.current; if (!m) return () => {}; m.on('move', fn); return () => { m.off('move', fn) } },
  }})

  return <div ref={el} className="map" />
})

export default MapView

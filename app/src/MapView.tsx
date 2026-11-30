import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import maplibregl, { type GeoJSONSource, type MapGeoJSONFeature } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { POSTER_BOUNDS, type MapData, type Marker } from './data'
import { IMAGE_PIXEL_RATIO, makeBadge, makeCluster, makeLabel } from './images'

export interface MapHandle {
  flyTo(m: Marker): void
  fitMarkers(ms: Marker[]): void
  fitAll(): void
  zoomBy(d: number): void
  resize(): void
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
const PAD = { top: 80, bottom: 80, left: 80, right: 80 }
const fitPad = () => (window.innerWidth <= 820 ? { top: 60, bottom: 160, left: 10, right: 10 } : { top: 56, bottom: 20, left: 20, right: 20 })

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
      if (id.startsWith('c:')) m.addImage(id, makeCluster(id.slice(2)), { pixelRatio: IMAGE_PIXEL_RATIO })
      else if (id.startsWith('t:')) {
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
      m.addSource('pts', { type: 'geojson', data: EMPTY, cluster: true, clusterMaxZoom: 11, clusterRadius: 42, buffer: 64 })
      m.addSource('sel', { type: 'geojson', data: EMPTY })
      m.addLayer({ id: 'sel-glow', type: 'circle', source: 'sel', paint: { 'circle-radius': 26, 'circle-color': '#ff5c8a', 'circle-opacity': 0.25, 'circle-blur': 0.6 } })
      m.addLayer({
        id: 'clusters', type: 'symbol', source: 'pts', filter: ['has', 'point_count'],
        layout: { 'icon-image': ['concat', 'c:', ['get', 'point_count_abbreviated']], 'icon-allow-overlap': true, 'icon-ignore-placement': true },
      })
      m.addLayer({
        id: 'points', type: 'symbol', source: 'pts', filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': ['concat', 'b:', ['to-string', ['get', 'c']]],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.72, 12, 0.9, 14.5, 1.1],
          'icon-allow-overlap': true, 'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'p'],
        },
        paint: { 'icon-opacity': ['case', ['==', ['get', 'f'], 1], 0.38, 1] },
      })
      m.addLayer({
        id: 'labels', type: 'symbol', source: 'pts', minzoom: 11.9, filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': ['concat', 't:', ['to-string', ['get', 'i']]],
          'icon-anchor': 'top', 'icon-offset': [0, 14], 'icon-padding': 2,
          'symbol-sort-key': ['get', 'p'],
        },
        paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], 11.9, 0, 12.3, 1] },
      })
      m.addLayer({ id: 'sel-ring', type: 'circle', source: 'sel', paint: { 'circle-radius': 19, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#ff5c8a', 'circle-stroke-width': 3.5 } })

      const pick = (f?: MapGeoJSONFeature) => (f ? data.markers[f.properties.i as number] : undefined)
      m.on('click', 'clusters', async (ev) => {
        const f = ev.features?.[0]; if (!f) return
        const z = await (m.getSource('pts') as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id as number)
        m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: Math.min(z + 0.3, 14), duration: 550 })
      })
      m.on('click', 'points', (ev) => { const mk = pick(ev.features?.[0]); if (mk) { ev.preventDefault(); cb.current.onSelect(mk) } })
      m.on('click', (ev) => {
        if (ev.defaultPrevented) return
        if (!m.queryRenderedFeatures(ev.point, { layers: ['points', 'clusters'] }).length) cb.current.onSelect(null)
      })
      for (const l of ['points', 'clusters']) {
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
    src?.setData(selected ? { type: 'Feature', geometry: { type: 'Point', coordinates: [selected.lng, selected.lat] }, properties: {} } : EMPTY)
  }, [selected])

  useImperativeHandle(ref, () => {
    const flyTo = (mk: Marker) => {
      const m = map.current; if (!m) return
      m.flyTo({ center: [mk.lng, mk.lat], zoom: Math.max(m.getZoom(), 12.5), speed: 1.6, curve: 1.3, essential: true })
    }
    return {
    flyTo,
    fitMarkers(ms) {
      const m = map.current; if (!m || !ms.length) return
      if (ms.length === 1) return flyTo(ms[0])
      const b = new maplibregl.LngLatBounds()
      ms.forEach((x) => b.extend([x.lng, x.lat]))
      m.fitBounds(b, { padding: PAD, maxZoom: 12.5, duration: 900 })
    },
    fitAll() { map.current?.fitBounds(POSTER_BOUNDS, { padding: fitPad(), duration: 800 }) },
    zoomBy(d) { const m = map.current; if (m) m.easeTo({ zoom: m.getZoom() + d, duration: 300 }) },
    resize() { map.current?.resize() },
  }})

  return <div ref={el} className="map" />
})

export default MapView

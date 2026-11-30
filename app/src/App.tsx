import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import MapView, { type MapHandle } from './MapView'
import { loadData, norm, store, type Category, type MapData, type Marker } from './data'

const MOMMY = 'assets/mommy.png'
// Everyday places shown when the page opens, like the game's default map.
const BASICS = new Set(['Gas Station', 'Garage', 'Purchasable Garage', "Pay 'n' Spray", 'Mod shops', 'Car washes', 'Rental Vehicle', 'Banks',
  'Convenience stores', 'Liquor stores', 'Fast food', 'Cafes & takeout', 'Bars', 'Casual & streetwear', 'Sportswear', 'Formal wear',
  'Souvenirs & swimwear', 'Hair & beauty', 'Tattoo parlors', 'Gyms', 'Gun stores', 'Pawn shops', 'Shops', 'Clubs'])

export default function App() {
  const [data, setData] = useState<MapData | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => { loadData().then(setData).catch(() => setErr(true)) }, [])
  if (err) return <div className="splash">Couldn’t load the map data. Refresh to try again.</div>
  if (!data) return <div className="splash"><img src={MOMMY} alt="" /><span>LOADING LEONIDA</span></div>
  return <MapApp data={data} />
}

type View = { kind: 'home' } | { kind: 'section'; sid: string } | { kind: 'cat'; ci: number } | { kind: 'search' }
type Row =
  | { t: 'head'; key: string; label: string }
  | { t: 'row'; key: string; label: string; icon: ReactNode; right?: ReactNode; done?: boolean; chevron?: boolean; go(): void }

function MapApp({ data }: { data: MapData }) {
  const { cats, markers, sections, sectionColor } = data
  const mapRef = useRef<MapHandle>(null)
  const live = useMemo(() => cats.filter((c) => c.markers.length), [cats])
  const bySection = useMemo(() => {
    const out: Record<string, Category[]> = {}
    for (const c of live) (out[c.section] ||= []).push(c)
    for (const k in out) out[k].sort((a, b) => (a.sub ? 1 : 0) - (b.sub ? 1 : 0) || a.sub.localeCompare(b.sub) || a.name.localeCompare(b.name))
    return out
  }, [live])
  const secIcon = (sid: string) => (bySection[sid] || []).find((c) => c.icon)?.icon || null

  // ---------- saved between visits ----------
  const [found, setFound] = useState<Set<string>>(() => {
    const ids = store.get<string[] | null>('lm2_found', null)
    if (ids) return new Set(ids)
    return new Set(store.get<number[]>('lm_found', []).map((i) => markers[i]?.id).filter(Boolean) as string[])
  })
  const [hideFound, setHideFound] = useState(() => store.get('lm2_hide', false))
  const [q, setQ] = useState(() => store.get('lm2_q', ''))
  const [view, setView] = useState<View>(() => {
    const v = store.get<View | null>('lm3_view', null)
    if (v && (v.kind === 'home' || v.kind === 'search' || (v.kind === 'section' && sections.some((s) => s.id === v.sid)) || (v.kind === 'cat' && cats[v.ci]?.markers.length))) return v
    return { kind: 'home' }
  })
  const basics = useMemo(() => live.filter((c) => BASICS.has(c.name)), [live])
  useEffect(() => store.set('lm2_found', [...found]), [found])
  useEffect(() => store.set('lm2_hide', hideFound), [hideFound])
  useEffect(() => store.set('lm2_q', q), [q])
  useEffect(() => store.set('lm3_view', view), [view])

  const [cursor, setCursor] = useState(0) // index into selectable rows
  const [selected, setSelected] = useState<Marker | null>(null)
  const [sheet, setSheet] = useState<'peek' | 'half' | 'full'>('half')
  const [open, setOpen] = useState(() => store.get('lm3_open', true))
  useEffect(() => store.set('lm3_open', open), [open])
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 15000); return () => clearInterval(t) }, [])
  const [toastMsg, setToastMsg] = useState('')
  const tRef = useRef(0)
  const toast = useCallback((t: string) => { setToastMsg(t); clearTimeout(tRef.current); tRef.current = window.setTimeout(() => setToastMsg(''), 1800) }, [])
  const isMobile = () => window.innerWidth <= 820

  // ---------- search ----------
  const dq = useDeferredValue(q)
  const words = useMemo(() => norm(dq).split(/\s+/).filter(Boolean), [dq])
  const hits = useMemo(() => {
    if (!words.length) return { cats: [] as Category[], ms: [] as Marker[] }
    const ok = (s: string) => words.every((w) => s.includes(w))
    return { cats: live.filter((c) => ok(c.search)).slice(0, 6), ms: markers.filter((m) => ok(m.search)).slice(0, 300) }
  }, [words, live, markers])

  // ---------- the map only shows what you're browsing ----------
  const shown = useMemo(() => {
    let ms: Marker[]
    if (view.kind === 'home') ms = basics.flatMap((c) => c.markers)
    else if (view.kind === 'section') ms = (bySection[view.sid] || []).flatMap((c) => c.markers)
    else if (view.kind === 'cat') ms = cats[view.ci].markers
    else ms = hits.cats.flatMap((c) => c.markers).concat(hits.ms)
    if (selected && !ms.includes(selected)) ms = ms.concat(selected)
    return hideFound ? ms.filter((m) => !found.has(m.id) || m === selected) : ms
  }, [view, bySection, cats, hits, hideFound, found, selected, basics])

  // ---------- actions ----------
  const select = useCallback((m: Marker | null, fly = true) => {
    setSelected(m)
    if (m && fly) mapRef.current?.flyTo(m)
    try { history.replaceState(null, '', m ? '#m' + m.i : location.pathname + location.search) } catch { /* sandboxed */ }
  }, [])
  const openSection = (sid: string) => { setOpen(true); setView({ kind: 'section', sid }); setCursor(0); select(null); mapRef.current?.fitMarkers((bySection[sid] || []).flatMap((c) => c.markers)) }
  const openCat = (c: Category) => {
    setView({ kind: 'cat', ci: c.ix }); setCursor(0)
    if (c.markers.length === 1) select(c.markers[0]); else { select(null); mapRef.current?.fitMarkers(c.markers) }
  }
  const back = () => {
    if (selected && view.kind !== 'cat') return select(null, false)
    if (view.kind === 'home') return
    if (view.kind === 'cat') {
      const sid = cats[view.ci].section, list = bySection[sid] || []
      select(null, false); setView({ kind: 'section', sid }); setCursor(Math.max(0, list.findIndex((c) => c.ix === view.ci)))
      mapRef.current?.fitMarkers(list.flatMap((c) => c.markers))
    } else if (view.kind === 'section' || view.kind === 'search') {
      const sid = view.kind === 'section' ? view.sid : ''
      select(null, false); setView({ kind: 'home' }); setCursor(Math.max(0, sections.findIndex((x) => x.id === sid))); mapRef.current?.fitAll()
    }
  }
  const goHome = () => { setOpen(true); select(null, false); setView({ kind: 'home' }); setCursor(0); mapRef.current?.fitAll() }
  const toggleFound = (m: Marker) => setFound((s) => { const n = new Set(s); n.has(m.id) ? n.delete(m.id) : n.add(m.id); return n })
  const goMarker = (m: Marker) => { select(m); if (isMobile()) setSheet('peek') }

  // ---------- rows ----------
  const ico = (c: Category) => <Ico c={c} color={sectionColor[c.section]} />
  const rows: Row[] = useMemo(() => {
    const out: Row[] = []
    if (view.kind === 'home') {
      for (const sc of sections) {
        const first = (bySection[sc.id] || []).find((c) => c.icon) || (bySection[sc.id] || [])[0]
        out.push({ t: 'row', key: 's' + sc.id, label: sc.name, icon: first ? <Ico c={first} color={sc.color} /> : <span className="ico" />, chevron: true,
          right: <span className="cnt">{sc.count.toLocaleString()}</span>, go: () => openSection(sc.id) })
      }
    } else if (view.kind === 'section') {
      let last = '\u0000'
      for (const c of bySection[view.sid] || []) {
        if (c.sub !== last) { if (c.sub) out.push({ t: 'head', key: 'h' + c.sub, label: c.sub }); last = c.sub }
        const f = c.collectible ? c.markers.filter((m) => found.has(m.id)).length : 0
        out.push({
          t: 'row', key: 'c' + c.ix, label: c.name, icon: ico(c), chevron: c.markers.length > 1,
          right: <span className="cnt">{c.collectible ? `${f}/${c.markers.length}` : c.markers.length > 1 ? c.markers.length : ''}</span>,
          done: c.collectible && f === c.markers.length, go: () => openCat(c),
        })
      }
    } else if (view.kind === 'cat') {
      const c = cats[view.ci], seen: Record<string, number> = {}
      for (const m of c.markers) {
        const k = (seen[m.name] = (seen[m.name] || 0) + 1)
        const dup = c.markers.filter((x) => x.name === m.name).length > 1
        out.push({
          t: 'row', key: 'm' + m.i, label: dup ? `${m.name} #${k}` : m.name, icon: ico(c), done: found.has(m.id),
          right: c.collectible ? <Check on={found.has(m.id)} onClick={() => toggleFound(m)} /> : undefined, go: () => goMarker(m),
        })
      }
    } else {
      if (hits.cats.length) out.push({ t: 'head', key: 'hc', label: 'Groups' })
      for (const c of hits.cats) out.push({ t: 'row', key: 'sc' + c.ix, label: c.name, icon: ico(c), chevron: true, right: <span className="cnt">{c.markers.length}</span>, go: () => openCat(c) })
      if (hits.ms.length) out.push({ t: 'head', key: 'hm', label: 'Places' })
      for (const m of hits.ms) {
        const c = cats[m.cat]
        out.push({ t: 'row', key: 'sm' + m.i, label: m.name, icon: ico(c), right: <span className="cnt sm">{c.name === m.name ? c.section : c.name}</span>, done: found.has(m.id), go: () => goMarker(m) })
      }
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, bySection, cats, found, hits])
  const sel = useMemo(() => rows.map((r, i) => (r.t === 'row' ? i : -1)).filter((i) => i >= 0), [rows])
  const cur = Math.min(cursor, Math.max(0, sel.length - 1))

  // keep the white highlight on the selected marker while browsing a list
  useEffect(() => {
    if (!selected || view.kind === 'section') return
    const i = rows.findIndex((r) => r.key === 'm' + selected.i || r.key === 'sm' + selected.i)
    const j = sel.indexOf(i); if (j >= 0) setCursor(j)
  }, [selected, rows, sel, view])

  // ---------- controller-style keys ----------
  const qRef = useRef<HTMLInputElement>(null)
  const ids = sections.map((s) => s.id)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const typing = document.activeElement === qRef.current
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); if (!sel.length) return
        const n = (cur + (e.key === 'ArrowDown' ? 1 : -1) + sel.length) % sel.length
        setCursor(n)
        const r = rows[sel[n]]; if (view.kind === 'cat' || view.kind === 'search') { if (r.t === 'row' && !r.chevron) r.go() }
      } else if ((e.key === 'Enter' || e.key === 'ArrowRight') && !(typing && e.key === 'ArrowRight')) {
        const r = rows[sel[cur]]; if (r && r.t === 'row') { e.preventDefault(); r.go() }
      } else if (e.key === 'Escape' || (!typing && (e.key === 'Backspace' || e.key === 'ArrowLeft'))) { if (typing) qRef.current?.blur(); else back() }
      else if (!typing && 'qQeE'.includes(e.key) && e.key.length === 1) {
        const c = view.kind === 'section' ? view.sid : view.kind === 'cat' ? cats[view.ci].section : ids[ids.length - 1]
        const i = ids.indexOf(c), d = e.key.toLowerCase() === 'e' ? 1 : -1
        openSection(ids[(i + d + ids.length) % ids.length])
      } else if (!typing && e.key === '/') { e.preventDefault(); setView({ kind: 'search' }); setCursor(0); setTimeout(() => qRef.current?.focus(), 0) }
      else if (!typing && 'mM'.includes(e.key) && e.key.length === 1) setOpen((o: boolean) => !o)
      else if (!typing && 'fF'.includes(e.key) && e.key.length === 1) mapRef.current?.fitAll()
      else if (!typing && 'xX'.includes(e.key) && e.key.length === 1 && selected && cats[selected.cat].collectible) toggleFound(selected)
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })

  // deep link #m123
  useEffect(() => {
    const h = location.hash.match(/^#m(\d+)$/)
    if (h && markers[+h[1]]) { const m = markers[+h[1]]; setView({ kind: 'cat', ci: m.cat }); setTimeout(() => select(m), 600) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------- info card anchored beside the marker ----------
  const cardRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!selected) return
    const place = () => {
      const el = cardRef.current, p = mapRef.current?.project(selected); if (!el || !p) return
      if (isMobile()) { el.style.transform = ''; return }
      const W = innerWidth, H = innerHeight, w = el.offsetWidth, h = el.offsetHeight
      let x = p.x + 34, y = p.y - h / 2
      if (x + w > W - 16) x = p.x - 34 - w
      x = Math.max((document.querySelector('.panel.closed') ? 110 : PANEL_W) + 16, Math.min(x, W - w - 16)); y = Math.max(16, Math.min(y, H - h - 16))
      el.style.transform = `translate(${x}px, ${y}px)`
    }
    place()
    const off = mapRef.current?.onMove(place); addEventListener('resize', place)
    return () => { off?.(); removeEventListener('resize', place) }
  }, [selected])

  // ---------- mobile sheet drag ----------
  const sheetRef = useRef<HTMLElement>(null)
  const drag = useRef<{ y: number; start: number } | null>(null)
  const gDown = (e: React.PointerEvent) => {
    if (!isMobile() || !sheetRef.current) return
    drag.current = { y: e.clientY, start: sheetRef.current.getBoundingClientRect().top }
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId); sheetRef.current.style.transition = 'none'
  }
  const gMove = (e: React.PointerEvent) => {
    const d = drag.current, el = sheetRef.current; if (!d || !el) return
    el.style.transform = `translateY(${Math.max(innerHeight * 0.08, d.start + e.clientY - d.y) - (innerHeight - el.offsetHeight)}px)`
  }
  const gUp = (e: React.PointerEvent) => {
    const d = drag.current, el = sheetRef.current; drag.current = null; if (!d || !el) return
    el.style.transition = ''; el.style.transform = ''
    const mv = e.clientY - d.y
    if (Math.abs(mv) < 6) return setSheet((s) => (s === 'peek' ? 'half' : 'peek'))
    const f = (d.start + mv) / innerHeight
    setSheet(f < 0.3 ? 'full' : f < 0.7 ? 'half' : 'peek')
  }

  const curSid = view.kind === 'home' ? '' : view.kind === 'section' ? view.sid : view.kind === 'cat' ? cats[view.ci].section : ''
  const title = view.kind === 'home' ? 'Map' : view.kind === 'search' ? 'Search' : view.kind === 'cat' ? cats[view.ci].name : view.sid
  const selCat = selected ? cats[selected.cat] : null
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => { listRef.current?.querySelector('.row.hl')?.scrollIntoView({ block: 'nearest' }) }, [cur, view])

  return (
    <div className="app">
      <MapView ref={mapRef} data={data} visible={shown} found={found} selected={selected}
        onSelect={(m) => { if (m) { select(m, false); if (view.kind === 'cat' && m.cat !== view.ci) setView({ kind: 'cat', ci: m.cat }) } else select(null, false) }}
        onHover={() => {}} />

      <div className="topbar">
        <span className="time">{clock.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase()}</span>
        <nav className="tabs">
          <span className="bump">Q</span>
          <button className={view.kind !== 'search' && curSid !== 'Collectibles' ? 'on' : ''} onClick={goHome}>Map</button>
          <button className={view.kind === 'search' ? 'on' : ''} onClick={() => { setOpen(true); setView({ kind: 'search' }); setCursor(0); setTimeout(() => qRef.current?.focus(), 0) }}>Search</button>
          <button className={curSid === 'Collectibles' ? 'on' : ''} onClick={() => openSection('Collectibles')}>Progress</button>
          <span className="bump">E</span>
        </nav>
        <span className="brand"><img src={MOMMY} alt="" />Leonida Map</span>
      </div>

      <aside ref={sheetRef} className={'panel sheet-' + sheet + (open ? '' : ' closed')}>
        <div className="grab" onPointerDown={gDown} onPointerMove={gMove} onPointerUp={gUp} onPointerCancel={gUp}><span /></div>
        <header className="ph">
          <h1>{title}</h1>
          <button className="collapse" title="Hide menu (M)" aria-label="Hide menu" onClick={() => setOpen(false)}>‹</button>
        </header>

        <div className="cols">
          <nav className="rail" aria-label="Sections">
            <RailBtn on={view.kind === 'home'} color="#ffffff" title="Everyday places" onClick={goHome}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2 20 21 12 16.5 4 21z" /></svg>
            </RailBtn>
            <RailBtn on={view.kind === 'search'} color="#ff5c8a" title="Search ( / )" onClick={() => { setView({ kind: 'search' }); setCursor(0); setTimeout(() => qRef.current?.focus(), 0) }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8"><circle cx="10.5" cy="10.5" r="6.3" /><path d="m20 20-4.7-4.7" /></svg>
            </RailBtn>
            {sections.map((s) => (
              <RailBtn key={s.id} on={curSid === s.id} color={s.color} title={s.name} onClick={() => openSection(s.id)}>
                {secIcon(s.id) ? <img src={secIcon(s.id)!} alt="" /> : <span className="rd" />}
              </RailBtn>
            ))}
          </nav>

          {!open && <button className="expand" title="Open menu (M)" aria-label="Open menu" onClick={() => setOpen(true)}>+</button>}
          <div className="lists">
            {(view.kind === 'cat' || view.kind === 'section') && (
              <button className="crumb" onClick={back}><span className="plus">‹</span>{view.kind === 'cat' ? cats[view.ci].section : 'All groups'}</button>
            )}
            {view.kind === 'search' && (
              <div className="sbox">
                <input ref={qRef} value={q} onChange={(e) => { setQ(e.target.value); setCursor(0) }} placeholder="Type a place, car, collectible…" spellCheck={false} autoComplete="off" aria-label="Search" />
                {q && <button className="clr" aria-label="Clear search" onClick={() => { setQ(''); qRef.current?.focus() }}>×</button>}
              </div>
            )}
            <div className="list" ref={listRef}>
              {view.kind === 'search' && !words.length && <p className="empty">Search all {markers.length.toLocaleString()} locations by name or type.</p>}
              {view.kind === 'search' && words.length > 0 && !sel.length && <p className="empty">Nothing matches “{q}”.</p>}
              {rows.map((r, i) =>
                r.t === 'head' ? <h3 key={r.key} className="grp">{r.label}</h3> : (
                  <div key={r.key} className={'row' + (sel[cur] === i ? ' hl' : '') + (r.done ? ' done' : '')}
                    onMouseEnter={() => { if (!isMobile()) setCursor(sel.indexOf(i)) }}
                    onClick={(e) => { if ((e.target as Element).closest('.chk')) return; setCursor(sel.indexOf(i)); r.go() }}>
                    {r.icon}
                    <span className="lbl">{view.kind === 'search' ? <Hl text={r.label} words={words} /> : r.label}</span>
                    {r.right}
                    {r.chevron && <span className="chev" aria-hidden>›</span>}
                  </div>
                ),
              )}
            </div>
            <footer className="pf">
              <span className="pos">{sel.length ? <>{cur + 1}<i>/</i>{sel.length}</> : null}</span>
              <button className={'tgl' + (hideFound ? ' on' : '')} onClick={() => setHideFound((v) => !v)}>Hide found</button>
            </footer>
          </div>
        </div>
        <div className="by">Made by Brittany Mahomes</div>
      </aside>

      {selected && selCat && (
        <div className="card" ref={cardRef} key={selected.i} style={{ ['--c' as string]: sectionColor[selCat.section] }}>
          <button className="x" aria-label="Close" onClick={() => select(null, false)}>×</button>
          <h2>{selected.name}</h2>
          {found.has(selected.id) && <p className="status"><span className="tick">✓</span>Found</p>}
          {selected.desc && <p className="d">{selected.desc}</p>}
          <dl>
            <div><dt>Type</dt><dd>{selCat.name === selected.name ? selCat.section : selCat.name}</dd></div>
            {selCat.collectible && <div><dt>Set</dt><dd>{selCat.markers.filter((m) => found.has(m.id)).length} / {selCat.markers.length}</dd></div>}
          </dl>
          <div className="acts">
            {selCat.collectible && <button className={'cb' + (found.has(selected.id) ? '' : ' pri')} onClick={() => toggleFound(selected)}>{found.has(selected.id) ? 'Unmark' : 'Mark found'}</button>}
            <button className="cb" onClick={() => { const u = location.href.split('#')[0] + '#m' + selected.i; navigator.clipboard?.writeText(u).then(() => toast('Link copied'), () => toast(u)) }}>Copy link</button>
          </div>
        </div>
      )}

      <div className="hints">
        <Hint label="Recenter" k="F" onClick={() => mapRef.current?.fitAll()} />
        <Hint label="Zoom in" k="+" onClick={() => mapRef.current?.zoomBy(1)} />
        <Hint label="Zoom out" k="−" onClick={() => mapRef.current?.zoomBy(-1)} />
        {selected && selCat?.collectible && <Hint label={found.has(selected.id) ? 'Unmark' : 'Mark found'} k="X" onClick={() => toggleFound(selected)} />}
        <Hint label={open ? 'Hide menu' : 'Show menu'} k="M" onClick={() => setOpen((o: boolean) => !o)} />
        <Hint label="Back" k="Esc" onClick={back} />
      </div>
      <div className={'toast' + (toastMsg ? ' on' : '')}>{toastMsg}</div>
    </div>
  )
}

const PANEL_W = 470

function RailBtn({ on, color, title, onClick, children }: { on: boolean; color: string; title: string; onClick(): void; children: ReactNode }) {
  return <button className={'rb' + (on ? ' on' : '')} style={{ ['--c' as string]: color }} title={title} aria-label={title} aria-pressed={on} onClick={onClick}>{children}</button>
}
function Hint({ label, k, onClick }: { label: string; k: string; onClick(): void }) {
  return <button className="hint" onClick={onClick}><span>{label}</span><kbd>{k}</kbd></button>
}
function Ico({ c, color }: { c: Category; color: string }) {
  return <span className="ico" style={{ ['--c' as string]: color }}>{c.icon ? <img src={c.icon} alt="" /> : <span className="rd" />}</span>
}
function Check({ on, onClick }: { on: boolean; onClick(): void }) {
  return <button className={'chk' + (on ? ' on' : '')} aria-label={on ? 'Found' : 'Mark found'} onClick={onClick}>{on ? '✓' : ''}</button>
}
function Hl({ text, words }: { text: string; words: string[] }) {
  const n = norm(text); const mk = new Array(text.length).fill(false)
  for (const w of words) { let i = n.indexOf(w); while (i >= 0) { for (let k = i; k < i + w.length; k++) mk[k] = true; i = n.indexOf(w, i + 1) } }
  const out: ReactNode[] = []; let i = 0
  while (i < text.length) { const m = mk[i]; let j = i; while (j < text.length && mk[j] === m) j++; out.push(m ? <mark key={i}>{text.slice(i, j)}</mark> : text.slice(i, j)); i = j }
  return <>{out}</>
}

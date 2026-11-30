import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import MapView, { type MapHandle } from './MapView'
import { loadData, norm, store, type Category, type MapData, type Marker } from './data'

const MOMMY = 'assets/mommy.png'

export default function App() {
  const [data, setData] = useState<MapData | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => { loadData().then(setData).catch(() => setErr(true)) }, [])
  if (err) return <div className="splash">Couldn’t load the map data. Refresh to try again.</div>
  if (!data) return <div className="splash"><img src={MOMMY} alt="" /><span>Loading Leonida…</span></div>
  return <MapApp data={data} />
}

type Hit = { kind: 'cat'; c: Category } | { kind: 'mk'; ms: Marker[] }
type Tab = 'browse' | 'results' | 'collect'

function MapApp({ data }: { data: MapData }) {
  const { cats, markers, sections, sectionColor } = data
  const live = useMemo(() => cats.filter((c) => c.markers.length), [cats])
  const mapRef = useRef<MapHandle>(null)

  // ---------- persistent state ----------
  const [on, setOn] = useState<Set<string>>(() => {
    const def = live.filter((c) => sections.find((s) => s.id === c.section)?.defaultOn).map((c) => c.key)
    return new Set(store.get('lm2_on', def))
  })
  const [found, setFound] = useState<Set<string>>(() => {
    const ids = store.get<string[] | null>('lm2_found', null)
    if (ids) return new Set(ids)
    const old = store.get<number[]>('lm_found', []) // migrate from the first version
    return new Set(old.map((i) => markers[i]?.id).filter(Boolean) as string[])
  })
  const [hideFound, setHideFound] = useState(() => store.get('lm2_hide', false))
  const [openSec, setOpenSec] = useState<Set<string>>(() => new Set(store.get<string[]>('lm2_open', [])))
  const [q, setQ] = useState(() => store.get('lm2_q', ''))
  const [recent, setRecent] = useState<number[]>(() => store.get('lm2_recent', []))
  useEffect(() => store.set('lm2_on', [...on]), [on])
  useEffect(() => store.set('lm2_found', [...found]), [found])
  useEffect(() => store.set('lm2_hide', hideFound), [hideFound])
  useEffect(() => store.set('lm2_open', [...openSec]), [openSec])
  useEffect(() => store.set('lm2_q', q), [q])
  useEffect(() => store.set('lm2_recent', recent), [recent])

  // ---------- UI state ----------
  const [tab, setTab] = useState<Tab>(q ? 'results' : 'browse')
  const [selected, setSelected] = useState<Marker | null>(null)
  const [hover, setHover] = useState<{ m: Marker; x: number; y: number } | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [sheet, setSheet] = useState<'peek' | 'half' | 'full'>('peek')
  const [toastMsg, setToastMsg] = useState('')
  const toast = useCallback((t: string) => { setToastMsg(t); window.clearTimeout((toast as any)._t); (toast as any)._t = window.setTimeout(() => setToastMsg(''), 1800) }, [])

  const visible = useMemo(
    () => markers.filter((m) => on.has(cats[m.cat].key) && !(hideFound && found.has(m.id))),
    [markers, cats, on, hideFound, found],
  )
  const bySection = useMemo(() => {
    const out: Record<string, Category[]> = {}
    for (const c of live) (out[c.section] ||= []).push(c)
    for (const k in out) out[k].sort((a, b) => a.sub.localeCompare(b.sub) || a.name.localeCompare(b.name))
    return out
  }, [live])

  const isMobile = () => window.innerWidth <= 820
  const ensureOn = (keys: string[]) => setOn((s) => (keys.every((k) => s.has(k)) ? s : new Set([...s, ...keys])))

  // ---------- actions ----------
  const select = useCallback((m: Marker | null) => {
    setSelected(m)
    try { history.replaceState(null, '', m ? '#m' + m.i : location.pathname + location.search) } catch { /* sandboxed */ }
  }, [])
  const goTo = useCallback((m: Marker) => {
    ensureOn([cats[m.cat].key])
    if (hideFound && found.has(m.id)) setHideFound(false)
    select(m)
    mapRef.current?.flyTo(m)
    setRecent((r) => [m.i, ...r.filter((x) => x !== m.i)].slice(0, 8))
    if (isMobile()) setSheet('peek')
  }, [cats, hideFound, found, select])
  const showCat = useCallback((c: Category) => {
    ensureOn([c.key]); mapRef.current?.fitMarkers(c.markers); if (isMobile()) setSheet('peek')
  }, [])
  const toggleFound = (m: Marker) => setFound((s) => { const n = new Set(s); n.has(m.id) ? n.delete(m.id) : n.add(m.id); return n })
  const nextUnfound = (m: Marker) => {
    const c = cats[m.cat]
    const rest = c.markers.filter((x) => x !== m && !found.has(x.id))
    if (!rest.length) return toast(`All ${c.name} found`)
    rest.sort((a, b) => (a.lng - m.lng) ** 2 + (a.lat - m.lat) ** 2 - ((b.lng - m.lng) ** 2 + (b.lat - m.lat) ** 2))
    goTo(rest[0])
  }
  const copyLink = (m: Marker) => {
    const u = location.href.split('#')[0] + '#m' + m.i
    navigator.clipboard?.writeText(u).then(() => toast('Link copied'), () => toast(u))
  }

  // section toggles (legend chips + tree headers)
  const secState = (sid: string) => {
    const cs = bySection[sid] || []; const k = cs.filter((c) => on.has(c.key)).length
    return k === 0 ? 'off' : k === cs.length ? 'on' : 'part'
  }
  const toggleSection = (sid: string) => setOn((s) => {
    const cs = bySection[sid] || []; const n = new Set(s); const any = cs.some((c) => n.has(c.key))
    cs.forEach((c) => (any ? n.delete(c.key) : n.add(c.key))); return n
  })
  const onlySection = (sid: string) => setOn(new Set((bySection[sid] || []).map((c) => c.key)))
  const toggleCat = (c: Category) => setOn((s) => { const n = new Set(s); n.has(c.key) ? n.delete(c.key) : n.add(c.key); return n })

  // ---------- search (query is only ever cleared by you) ----------
  const dq = useDeferredValue(q)
  const words = useMemo(() => norm(dq).split(/\s+/).filter(Boolean), [dq])
  const hits: Hit[] = useMemo(() => {
    if (!words.length) return []
    const ok = (s: string) => words.every((w) => s.includes(w))
    const ch: Hit[] = live.filter((c) => ok(c.search)).slice(0, 8).map((c) => ({ kind: 'cat', c }))
    const groups = new Map<string, Marker[]>()
    for (const m of markers) {
      if (!ok(m.search)) continue
      const k = m.name + '|' + m.cat
      const g = groups.get(k); g ? g.push(m) : groups.set(k, [m])
      if (groups.size >= 200) break
    }
    return ch.concat([...groups.values()].map((ms) => ({ kind: 'mk', ms } as Hit)))
  }, [words, live, markers])
  const [sel, setSel] = useState(0)
  useEffect(() => setSel(0), [dq])
  const pickHit = (h: Hit) => {
    if (h.kind === 'cat') return showCat(h.c)
    if (h.ms.length === 1) return goTo(h.ms[0])
    ensureOn([cats[h.ms[0].cat].key]); mapRef.current?.fitMarkers(h.ms); if (isMobile()) setSheet('peek')
  }
  const qRef = useRef<HTMLInputElement>(null)

  // ---------- keyboard ----------
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const typing = document.activeElement === qRef.current
      if (e.key === '/' && !typing) { e.preventDefault(); qRef.current?.focus(); qRef.current?.select() }
      else if (e.key === 'Escape') { if (typing) qRef.current?.blur(); else select(null) }
      else if (!typing && (e.key === '+' || e.key === '=')) mapRef.current?.zoomBy(0.75)
      else if (!typing && e.key === '-') mapRef.current?.zoomBy(-0.75)
      else if (!typing && (e.key === 'f' || e.key === 'F')) mapRef.current?.fitAll()
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [select])

  // deep link #m123
  useEffect(() => {
    const h = location.hash.match(/^#m(\d+)$/)
    if (h && markers[+h[1]]) setTimeout(() => goTo(markers[+h[1]]), 400)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // resize map after the sidebar animates
  useEffect(() => { const t = setTimeout(() => mapRef.current?.resize(), 260); return () => clearTimeout(t) }, [collapsed])

  // ---------- mobile bottom sheet drag ----------
  const sheetRef = useRef<HTMLElement>(null)
  const drag = useRef<{ y: number; start: number; h: number } | null>(null)
  const onGrabDown = (e: React.PointerEvent) => {
    if (!isMobile() || !sheetRef.current) return
    const r = sheetRef.current.getBoundingClientRect()
    drag.current = { y: e.clientY, start: r.top, h: window.innerHeight }
    ;(e.target as Element).setPointerCapture(e.pointerId)
    sheetRef.current.style.transition = 'none'
  }
  const onGrabMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || !sheetRef.current) return
    const top = Math.max(d.h * 0.08, d.start + (e.clientY - d.y))
    sheetRef.current.style.transform = `translateY(${top - (d.h - sheetRef.current.offsetHeight)}px)`
  }
  const onGrabUp = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null; if (!d || !sheetRef.current) return
    sheetRef.current.style.transition = ''; sheetRef.current.style.transform = ''
    const moved = e.clientY - d.y
    if (Math.abs(moved) < 6) return setSheet((s) => (s === 'peek' ? 'half' : 'peek'))
    const top = d.start + moved, f = top / d.h
    setSheet(f < 0.3 ? 'full' : f < 0.7 ? 'half' : 'peek')
  }

  const totalCollect = useMemo(() => live.filter((c) => c.collectible), [live])
  const selCat = selected ? cats[selected.cat] : null

  return (
    <div className={'app' + (collapsed ? ' collapsed' : '')}>
      <aside ref={sheetRef} className={'side sheet-' + sheet}>
        <div className="grab" onPointerDown={onGrabDown} onPointerMove={onGrabMove} onPointerUp={onGrabUp} onPointerCancel={onGrabUp}>
          <span />
        </div>
        <header className="head">
          <img className="avatar" src={MOMMY} alt="" />
          <div><h1>Leonida Map</h1><p>{markers.length.toLocaleString()} GTA VI locations</p></div>
        </header>

        <div className={'search' + (q ? ' has' : '')}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input
            ref={qRef} value={q} placeholder="Search places, cars, collectibles…" aria-label="Search" spellCheck={false} autoComplete="off"
            onChange={(e) => { setQ(e.target.value); if (e.target.value) setTab('results') }}
            onFocus={() => { if (q) setTab('results'); if (isMobile()) setSheet('full') }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) setSel((s) => (s + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length) }
              else if (e.key === 'Enter' && hits[sel]) { e.preventDefault(); pickHit(hits[sel]) }
            }}
          />
          {q && <button className="clear" aria-label="Clear search" onClick={() => { setQ(''); qRef.current?.focus() }}>×</button>}
        </div>

        <nav className="tabs">
          {(['browse', 'results', 'collect'] as Tab[]).map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {t === 'browse' ? 'Browse' : t === 'results' ? <>Results{words.length ? <em>{hits.length >= 200 ? '200+' : hits.length}</em> : null}</> : 'Collectibles'}
            </button>
          ))}
        </nav>

        <div className="pane">
          {tab === 'browse' && (
            <>
              <div className="row-btns">
                <button className="chip" onClick={() => setOn(new Set(live.filter((c) => sections.find((s) => s.id === c.section)?.defaultOn).map((c) => c.key)))}>Reset filters</button>
                <button className="chip" onClick={() => setOn(new Set())}>Hide all</button>
                <button className={'chip' + (hideFound ? ' on' : '')} onClick={() => setHideFound((v) => !v)}>Hide found</button>
              </div>
              {sections.map((s) => {
                const open = openSec.has(s.id), st = secState(s.id)
                let lastSub = ''
                return (
                  <section key={s.id} className={'sec' + (open ? ' open' : '')} style={{ ['--c' as string]: s.color }}>
                    <div className="sec-h">
                      <button className="sec-name" onClick={() => setOpenSec((o) => { const n = new Set(o); n.has(s.id) ? n.delete(s.id) : n.add(s.id); return n })}>
                        <span className="caret">▸</span><span className="dot" />{s.name}<small>{s.count.toLocaleString()}</small>
                      </button>
                      <button className="only" onClick={() => onlySection(s.id)}>Only</button>
                      <Switch state={st} label={s.name} onClick={() => toggleSection(s.id)} />
                    </div>
                    {open && (
                      <div className="sec-b">
                        {(bySection[s.id] || []).map((c) => {
                          const subHead = c.sub && c.sub !== lastSub ? <div className="sub" key={'s' + c.sub}>{c.sub}</div> : null
                          lastSub = c.sub
                          const f = c.collectible ? c.markers.filter((m) => found.has(m.id)).length : 0
                          return (
                            <FragmentRow key={c.ix} head={subHead}>
                              <div className={'cat' + (on.has(c.key) ? '' : ' off')}>
                                <CatIcon c={c} color={s.color} />
                                <button className="cat-name" title={`Show all ${c.name} on the map`} onClick={() => showCat(c)}>{c.name}</button>
                                <span className="cnt">{c.collectible ? `${f}/${c.markers.length}` : c.markers.length}</span>
                                <Switch state={on.has(c.key) ? 'on' : 'off'} label={c.name} onClick={() => toggleCat(c)} />
                              </div>
                            </FragmentRow>
                          )
                        })}
                      </div>
                    )}
                  </section>
                )
              })}
            </>
          )}

          {tab === 'results' && (
            <ul className="results">
              {!words.length && (
                <>
                  <li className="hint">Search by name, category or both, like “vice gun” or “flamingo”.</li>
                  {recent.length > 0 && <li className="sub">Recently viewed</li>}
                  {recent.map((i) => markers[i]).filter(Boolean).map((m) => (
                    <li key={'r' + m.i}><ResultBtn icon={<CatIcon c={cats[m.cat]} color={sectionColor[cats[m.cat].section]} />} title={m.name} sub={cats[m.cat].name} words={[]} onClick={() => goTo(m)} /></li>
                  ))}
                </>
              )}
              {words.length > 0 && !hits.length && <li className="hint">No matches for “{q}”.</li>}
              {hits.map((h, i) => {
                const c = h.kind === 'cat' ? h.c : cats[h.ms[0].cat]
                return (
                  <li key={i}>
                    <ResultBtn
                      active={i === sel}
                      icon={<CatIcon c={c} color={sectionColor[c.section]} />}
                      title={h.kind === 'cat' ? c.name : h.ms[0].name}
                      sub={h.kind === 'cat' ? `Category · ${c.markers.length} on map` : c.name + (h.ms.length > 1 ? ` · ${h.ms.length} locations` : '')}
                      words={words}
                      onClick={() => { setSel(i); pickHit(h) }}
                    />
                  </li>
                )
              })}
            </ul>
          )}

          {tab === 'collect' && (
            <div className="collect">
              {(() => {
                const T = totalCollect.reduce((a, c) => a + c.markers.length, 0)
                const F = totalCollect.reduce((a, c) => a + c.markers.filter((m) => found.has(m.id)).length, 0)
                return <Progress title="All collectibles" f={F} n={T} big />
              })()}
              {totalCollect.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
                <Progress key={c.ix} title={c.name} icon={<CatIcon c={c} color={sectionColor[c.section]} />}
                  f={c.markers.filter((m) => found.has(m.id)).length} n={c.markers.length} onClick={() => showCat(c)} />
              ))}
              <ResetButton onReset={() => { setFound(new Set()); toast('Progress reset') }} />
            </div>
          )}
        </div>
        <footer className="foot">Made by Brittany Mahomes</footer>
      </aside>

      <main className="main">
        <MapView ref={mapRef} data={data} visible={visible} found={found} selected={selected} onSelect={select} onHover={setHover} />

        {/* legend: what every color means, tap to toggle */}
        <div className="legend" role="toolbar" aria-label="Show or hide types of places">
          {sections.map((s) => {
            const st = secState(s.id)
            return (
              <button key={s.id} className={'lg ' + st} style={{ ['--c' as string]: s.color }} onClick={() => toggleSection(s.id)}
                onDoubleClick={() => onlySection(s.id)} title={`${s.name}: tap to show/hide, double-tap for only this`}>
                <span className="dot" />{s.name}
              </button>
            )
          })}
        </div>

        <div className="ctrls">
          <button className="desk" title={collapsed ? 'Show sidebar' : 'Hide sidebar'} onClick={() => setCollapsed((v) => !v)}>{collapsed ? '»' : '«'}</button>
          <button title="Zoom in (+)" onClick={() => mapRef.current?.zoomBy(1)}>+</button>
          <button title="Zoom out (−)" onClick={() => mapRef.current?.zoomBy(-1)}>−</button>
          <button title="Whole map (F)" onClick={() => mapRef.current?.fitAll()}>⤢</button>
        </div>

        <div className="count">{visible.length.toLocaleString()} shown</div>
        <img className="badge" src={MOMMY} alt="" />

        {hover && !selected && (
          <div className="tip" style={{ left: hover.x, top: hover.y }}>
            <b>{hover.m.name}</b><span>{cats[hover.m.cat].name}</span>
          </div>
        )}

        {selected && selCat && (
          <div className="card" style={{ ['--c' as string]: sectionColor[selCat.section] }} key={selected.i}>
            <button className="x" aria-label="Close" onClick={() => select(null)}>×</button>
            <div className="card-top">
              <CatIcon c={selCat} color={sectionColor[selCat.section]} big />
              <div>
                <h2>{selected.name}</h2>
                <p className="meta"><span className="dot" />{selCat.section}{selCat.name !== selected.name ? ` · ${selCat.name}` : ''}</p>
              </div>
            </div>
            {selected.desc && <p className="desc">{selected.desc}</p>}
            <div className="acts">
              {selCat.collectible && (
                <>
                  <button className={'btn' + (found.has(selected.id) ? '' : ' pri')} onClick={() => toggleFound(selected)}>
                    {found.has(selected.id) ? '✓ Found · undo' : 'Mark found'}
                  </button>
                  <button className="btn" onClick={() => nextUnfound(selected)}>Next nearest →</button>
                </>
              )}
              {!selCat.collectible && selCat.markers.length > 1 && <button className="btn" onClick={() => showCat(selCat)}>All {selCat.markers.length}</button>}
              <button className="btn" onClick={() => copyLink(selected)}>Copy link</button>
            </div>
          </div>
        )}
      </main>
      <div className={'toast' + (toastMsg ? ' on' : '')}>{toastMsg}</div>
    </div>
  )
}

// ---------- small components ----------
function FragmentRow({ head, children }: { head: ReactNode; children: ReactNode }) { return <>{head}{children}</> }

function Switch({ state, label, onClick }: { state: 'on' | 'off' | 'part'; label: string; onClick(): void }) {
  return <button className={'sw ' + state} role="switch" aria-checked={state !== 'off'} aria-label={`Show ${label}`} onClick={onClick} />
}

function CatIcon({ c, color, big }: { c: Category; color: string; big?: boolean }) {
  const n = parseInt(color.slice(1), 16), l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return <span className={'ci' + (big ? ' big' : '') + (l > 0.62 ? ' dark' : '')} style={{ background: color }}>{c.icon ? <img src={c.icon} alt="" /> : null}</span>
}

function Highlight({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>
  const n = norm(text); const marks = new Array(text.length).fill(false)
  for (const w of words) { let i = n.indexOf(w); while (i >= 0) { for (let k = i; k < i + w.length; k++) marks[k] = true; i = n.indexOf(w, i + 1) } }
  const out: ReactNode[] = []; let i = 0
  while (i < text.length) { const m = marks[i]; let j = i; while (j < text.length && marks[j] === m) j++; out.push(m ? <mark key={i}>{text.slice(i, j)}</mark> : text.slice(i, j)); i = j }
  return <>{out}</>
}

function ResultBtn({ icon, title, sub, words, onClick, active }: { icon: ReactNode; title: string; sub: string; words: string[]; onClick(): void; active?: boolean }) {
  const r = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (active) r.current?.scrollIntoView({ block: 'nearest' }) }, [active])
  return (
    <button ref={r} className={'res' + (active ? ' active' : '')} onClick={onClick}>
      {icon}<span className="res-t"><b><Highlight text={title} words={words} /></b><span>{sub}</span></span>
    </button>
  )
}

function Progress({ title, f, n, icon, big, onClick }: { title: string; f: number; n: number; icon?: ReactNode; big?: boolean; onClick?(): void }) {
  return (
    <button className={'prog' + (big ? ' big' : '')} onClick={onClick} disabled={!onClick}>
      <span className="prog-top">{icon}<b>{title}</b><span>{f} / {n}</span></span>
      <span className="meter"><i style={{ width: `${n ? (f / n) * 100 : 0}%` }} /></span>
    </button>
  )
}

function ResetButton({ onReset }: { onReset(): void }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t) }, [armed])
  return <button className={'chip reset' + (armed ? ' armed' : '')} onClick={() => (armed ? (onReset(), setArmed(false)) : setArmed(true))}>{armed ? 'Tap again to reset everything' : 'Reset progress'}</button>
}

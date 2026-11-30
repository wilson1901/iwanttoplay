'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { matchSports, SPORTS, type GroupPin } from '@juguemos/shared';
import { GroupsMap } from '@/components/GroupsMap';
import { fetchGroups, formatCost, formatStart, type BBox } from '@/lib/api';

// Recuadro inicial (Miraflores, San Isidro, Surquillo) hasta que el mapa informe el suyo.
const DEFAULT_BBOX: BBox = { minLng: -77.06, minLat: -12.14, maxLng: -77.0, maxLat: -12.09 };

export default function Home() {
  const [query, setQuery] = useState('');
  const [sport, setSport] = useState<string | null>(null);
  const [bbox, setBbox] = useState<BBox>(DEFAULT_BBOX);
  const [pins, setPins] = useState<GroupPin[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSuggest, setShowSuggest] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined);

  // RF-06.3: el filtro vive en la URL para poder compartir la búsqueda.
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get('deporte');
    if (s && SPORTS.some((x) => x.code === s)) {
      setSport(s);
      setQuery(SPORTS.find((x) => x.code === s)!.name);
    }
  }, []);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (sport) url.searchParams.set('deporte', sport);
    else url.searchParams.delete('deporte');
    window.history.replaceState(null, '', url);
  }, [sport]);

  useEffect(() => {
    const ctrl = new AbortController();
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      fetchGroups(bbox, { sport: sport ?? undefined }, ctrl.signal)
        .then((p) => {
          setPins(p);
          setError(null);
        })
        .catch((e) => {
          if (e.name !== 'AbortError') setError('No pudimos cargar los grupos. Intenta de nuevo.');
        });
    }, 250);
    return () => ctrl.abort();
  }, [bbox, sport]);

  const suggestions = useMemo(() => matchSports(query), [query]);
  const applySport = useCallback((code: string | null) => {
    setSport(code);
    setQuery(code ? SPORTS.find((s) => s.code === code)!.name : '');
    setShowSuggest(false);
  }, []);
  const search = () => applySport(suggestions[0]?.code ?? null);

  return (
    <div className="shell">
      <header className="top">
        <div className="logo">⚽ Juguemos</div>
        <div className="searchwrap">
          <div className="search">
            <span aria-hidden>🔍</span>
            <input
              aria-label="¿Qué te gustaría jugar hoy?"
              placeholder="¿Qué te gustaría jugar hoy?"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowSuggest(true);
              }}
              onKeyDown={(e) => e.key === 'Enter' && search()}
            />
            <button className="go" onClick={search}>Buscar</button>
          </div>
          {showSuggest && query.trim() && (
            <div className="suggest" role="listbox">
              {suggestions.length ? (
                suggestions.map((s) => (
                  <button key={s.code} role="option" aria-selected={false} onClick={() => applySport(s.code)}>
                    {s.icon} {s.name}
                  </button>
                ))
              ) : (
                <div className="muted pad">Nadie juega “{query}” cerca. Sé el primero en crear el grupo.</div>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="main">
        <aside className="side">
          <div className="chips">
            {SPORTS.slice(0, 7).map((s) => (
              <button key={s.code} className={`chip ${sport === s.code ? 'on' : ''}`} onClick={() => applySport(sport === s.code ? null : s.code)}>
                {s.icon} {s.name}
              </button>
            ))}
          </div>
          <h2>{sport ? `${pins.length} grupos de ${SPORTS.find((s) => s.code === sport)?.name}` : 'Grupos cerca de ti'}</h2>
          {error && <p className="error">{error}</p>}
          {!error && pins.length === 0 && <p className="muted">Nadie juega cerca todavía. ¡Crea el primer grupo!</p>}
          <ul className="list">
            {pins.map((p) => (
              <li key={p.id}>
                <Link href={`/g/${p.id}`} className={`card ${selected === p.id ? 'sel' : ''}`} onMouseEnter={() => setSelected(p.id)}>
                  <b>{SPORTS.find((s) => s.code === p.sport)?.icon} {p.name}</b>
                  <span className="muted">{formatStart(p.startsAt)} · {p.venueName}</span>
                  <span>
                    {p.rating ? `★ ${p.rating} · ` : 'Nuevo · '}
                    {p.capacity - p.enrolled} cupos · {formatCost(p.costPerPersonCents)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </aside>
        <section className="map">
          <GroupsMap pins={pins} selectedId={selected} onSelect={setSelected} onBoundsChange={setBbox} />
        </section>
      </main>
    </div>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SPORTS } from '@juguemos/shared';
import { fetchGroup, formatCost, formatStart } from '@/lib/api';

type Props = { params: Promise<{ id: string }> };

// RF-07.2: página pública renderizada en el servidor, con vista previa para WhatsApp.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = await fetchGroup((await params).id);
  if (!g) return { title: 'Grupo no encontrado — Juguemos' };
  const sport = SPORTS.find((s) => s.code === g.sport);
  const title = `${sport?.icon ?? ''} ${g.name} — ${formatStart(g.startsAt)}`;
  const description = `${sport?.name} en ${g.venue.name}. ${g.capacity - g.players.length} cupos libres. Únete en Juguemos.`;
  return { title, description, openGraph: { title, description, type: 'website' } };
}

export default async function GroupPage({ params }: Props) {
  const g = await fetchGroup((await params).id);
  if (!g) notFound();
  const sport = SPORTS.find((s) => s.code === g.sport);
  return (
    <main className="detail">
      <Link href="/" className="muted">← Volver al mapa</Link>
      <div className="hero">{sport?.icon}</div>
      <span className="badge">{sport?.icon} {sport?.name}</span>
      <h1>{g.name}</h1>
      <p className="muted">📍 {g.venue.name}{g.venue.district ? `, ${g.venue.district}` : ''}</p>
      <div className="kv">
        <div><small>Cuándo</small><b>{formatStart(g.startsAt)}</b></div>
        <div><small>Cupos</small><b>{g.players.length}/{g.capacity}</b></div>
        <div><small>Nivel</small><b>{g.level}</b></div>
        <div><small>Costo</small><b>{formatCost(g.costPerPersonCents)}</b></div>
      </div>
      {g.paymentNote && <p className="note">💬 {g.paymentNote}: Juguemos no cobra ni maneja el dinero del partido.</p>}
      {g.description && <p>{g.description}</p>}
      <h2>Organizador</h2>
      <p>{g.organizer.name} · ★ {g.organizer.reputation}</p>
      <h2>Jugadores ({g.players.length} de {g.capacity})</h2>
      <ul className="players">{g.players.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
      <h2>Reseñas {g.rating ? `· ★ ${g.rating}` : ''}</h2>
      {g.reviews.length === 0 ? <p className="muted">Aún no hay reseñas.</p> : g.reviews.map((r) => (
        <div key={r.id} className="review"><b>{r.author}</b> {'★'.repeat(r.stars)}<p>{r.body}</p></div>
      ))}
      {/* Unirse exige cuenta verificada (CU-01); el flujo de registro llega en el sprint 2. */}
      <button className="btn primary" disabled title="Disponible en el sprint 2">Unirme al grupo</button>
    </main>
  );
}

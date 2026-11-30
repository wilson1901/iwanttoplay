import type { GroupPin } from '@juguemos/shared';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';

export interface BBox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

export async function fetchGroups(bbox: BBox, filters: { sport?: string } = {}, signal?: AbortSignal): Promise<GroupPin[]> {
  const params = new URLSearchParams({ bbox: [bbox.minLng, bbox.minLat, bbox.maxLng, bbox.maxLat].join(',') });
  if (filters.sport) params.set('sport', filters.sport);
  const res = await fetch(`${API_URL}/groups?${params}`, { signal });
  if (!res.ok) throw new Error(`Error ${res.status} al cargar grupos`);
  return res.json();
}

export interface GroupDetail {
  id: string;
  sport: string;
  name: string;
  description: string | null;
  startsAt: string;
  capacity: number;
  level: string;
  costPerPersonCents: number;
  paymentNote: string | null;
  venue: { name: string; district: string | null; lat: number; lng: number };
  organizer: { id: string; name: string; reputation: number; avatarColor: number };
  players: { id: string; name: string; avatarColor: number; reputation: number }[];
  rating: number | null;
  reviews: { id: string; stars: number; body: string | null; author: string }[];
}

export async function fetchGroup(id: string): Promise<GroupDetail | null> {
  const res = await fetch(`${API_URL}/groups/${id}`, { next: { revalidate: 30 } });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Error ${res.status}`);
  return res.json();
}

export function formatStart(iso: string): string {
  return new Intl.DateTimeFormat('es-PE', {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Lima',
  }).format(new Date(iso));
}

export function formatCost(cents: number): string {
  return cents === 0 ? 'Gratis' : `S/ ${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
}

import type { GroupPin } from '@juguemos/shared';

// En un emulador Android, localhost del PC es 10.0.2.2.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8080';

export type BBox = { minLng: number; minLat: number; maxLng: number; maxLat: number };

export async function fetchGroups(bbox: BBox, sport?: string): Promise<GroupPin[]> {
  const params = new URLSearchParams({ bbox: [bbox.minLng, bbox.minLat, bbox.maxLng, bbox.maxLat].join(',') });
  if (sport) params.set('sport', sport);
  const res = await fetch(`${API_URL}/groups?${params}`);
  if (!res.ok) throw new Error(`Error ${res.status}`);
  return res.json();
}

export async function fetchGroup(id: string) {
  const res = await fetch(`${API_URL}/groups/${id}`);
  if (!res.ok) throw new Error(`Error ${res.status}`);
  return res.json();
}

export function formatStart(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Lima',
  });
}

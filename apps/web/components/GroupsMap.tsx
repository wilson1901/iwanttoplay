'use client';

import { AdvancedMarker, APIProvider, Map, type MapCameraChangedEvent } from '@vis.gl/react-google-maps';
import { SPORTS, type GroupPin } from '@juguemos/shared';
import type { BBox } from '@/lib/api';

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY;
const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAP_ID ?? 'DEMO_MAP_ID';
export const LIMA_MIRAFLORES = { lat: -12.1211, lng: -77.0297 };

const icon = (code: string) => SPORTS.find((s) => s.code === code)?.icon ?? '✨';

interface Props {
  pins: GroupPin[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onBoundsChange: (b: BBox) => void;
}

/** CU-05: el mapa solo informa el recuadro visible; la ubicación del usuario no sale del navegador (RF-05.4). */
export function GroupsMap({ pins, selectedId, onSelect, onBoundsChange }: Props) {
  if (!KEY) {
    return (
      <div className="map-placeholder">
        <p>
          <b>Mapa desactivado</b>
          <br />
          Configura <code>NEXT_PUBLIC_GOOGLE_MAPS_KEY</code> para ver Google Maps. La lista funciona igual.
        </p>
      </div>
    );
  }
  const handleBounds = (e: MapCameraChangedEvent) => {
    const b = e.detail.bounds;
    onBoundsChange({ minLng: b.west, minLat: b.south, maxLng: b.east, maxLat: b.north });
  };
  return (
    <APIProvider apiKey={KEY}>
      <Map
        mapId={MAP_ID}
        defaultCenter={LIMA_MIRAFLORES}
        defaultZoom={14}
        gestureHandling="greedy"
        disableDefaultUI
        onBoundsChanged={handleBounds}
        style={{ width: '100%', height: '100%' }}
      >
        {pins.map((p) => (
          <AdvancedMarker key={p.id} position={{ lat: p.lat, lng: p.lng }} onClick={() => onSelect(p.id)} title={p.name}>
            <div className={`pin ${selectedId === p.id ? 'sel' : ''}`}>
              {icon(p.sport)} {p.enrolled}/{p.capacity}
            </div>
          </AdvancedMarker>
        ))}
      </Map>
    </APIProvider>
  );
}

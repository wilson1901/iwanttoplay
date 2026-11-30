import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, type Region } from 'react-native-maps';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { matchSports, SPORTS, type GroupPin } from '@juguemos/shared';
import { fetchGroups, formatStart, type BBox } from '../lib/api';

const MIRAFLORES: Region = { latitude: -12.1211, longitude: -77.0297, latitudeDelta: 0.05, longitudeDelta: 0.05 };
const toBBox = (r: Region): BBox => ({
  minLng: r.longitude - r.longitudeDelta / 2,
  maxLng: r.longitude + r.longitudeDelta / 2,
  minLat: r.latitude - r.latitudeDelta / 2,
  maxLat: r.latitude + r.latitudeDelta / 2,
});
const icon = (code: string) => SPORTS.find((s) => s.code === code)?.icon ?? '✨';

/** CU-05 + CU-06 en móvil. La ubicación se usa solo para centrar el mapa; no se envía al servidor (RF-05.4). */
export default function Home() {
  const [region, setRegion] = useState<Region>(MIRAFLORES);
  const [query, setQuery] = useState('');
  const [sport, setSport] = useState<string | null>(null);
  const [pins, setPins] = useState<GroupPin[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return; // sin permiso: queda centrado en Miraflores (CU-05 alternativo)
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setRegion((r) => ({ ...r, latitude: pos.coords.latitude, longitude: pos.coords.longitude }));
    })();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      fetchGroups(toBBox(region), sport ?? undefined)
        .then((p) => { setPins(p); setError(null); })
        .catch(() => setError('No pudimos cargar los grupos'));
    }, 300);
    return () => clearTimeout(t);
  }, [region, sport]);

  const suggestions = useMemo(() => (query && !sport ? matchSports(query) : []), [query, sport]);
  const pick = (code: string | null) => {
    setSport(code);
    setQuery(code ? SPORTS.find((s) => s.code === code)!.name : '');
  };

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <View style={s.head}>
        <Text style={s.hello}>¿Qué te gustaría jugar hoy?</Text>
        <View style={s.search}>
          <Text>🔍</Text>
          <TextInput
            style={s.input}
            placeholder="¿Qué te gustaría jugar hoy?"
            value={query}
            onChangeText={(t) => { setQuery(t); if (sport) setSport(null); }}
            onSubmitEditing={() => pick(suggestions[0]?.code ?? null)}
            returnKeyType="search"
          />
          {sport && <Pressable onPress={() => pick(null)}><Text style={s.clear}>✕</Text></Pressable>}
        </View>
        {suggestions.map((x) => (
          <Pressable key={x.code} style={s.sug} onPress={() => pick(x.code)}>
            <Text>{x.icon} {x.name}</Text>
          </Pressable>
        ))}
      </View>

      <MapView style={s.map} provider={PROVIDER_GOOGLE} initialRegion={MIRAFLORES} region={region}
        onRegionChangeComplete={setRegion} showsUserLocation>
        {pins.map((p) => (
          <Marker key={p.id} coordinate={{ latitude: p.lat, longitude: p.lng }} onPress={() => router.push(`/g/${p.id}`)}>
            <View style={s.pin}><Text style={s.pinText}>{icon(p.sport)} {p.enrolled}/{p.capacity}</Text></View>
          </Marker>
        ))}
      </MapView>

      <View style={s.sheet}>
        <Text style={s.sheetTitle}>{error ?? (pins.length ? 'Grupos cerca de ti' : 'Nadie juega cerca todavía')}</Text>
        <FlatList horizontal data={pins} keyExtractor={(p) => p.id} showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}
          renderItem={({ item: p }) => (
            <Pressable style={s.card} onPress={() => router.push(`/g/${p.id}`)}>
              <Text style={s.cardTitle}>{icon(p.sport)} {p.name}</Text>
              <Text style={s.muted}>{formatStart(p.startsAt)} · {p.venueName}</Text>
              <Text>{p.rating ? `★ ${p.rating}` : 'Nuevo'} · {p.capacity - p.enrolled} cupos</Text>
            </Pressable>
          )}
        />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  head: { padding: 16, paddingBottom: 8, gap: 6 },
  hello: { color: '#6b7280', fontSize: 13 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#e3e6eb', borderRadius: 999, paddingHorizontal: 14 },
  input: { flex: 1, paddingVertical: 10, fontSize: 15 },
  clear: { fontSize: 16, padding: 6, color: '#6b7280' },
  sug: { paddingVertical: 10, paddingHorizontal: 14, backgroundColor: '#f5f6f8', borderRadius: 10 },
  map: { flex: 1 },
  pin: { backgroundColor: '#fff', borderColor: '#16a34a', borderWidth: 2, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  pinText: { fontSize: 12, fontWeight: '600' },
  sheet: { paddingVertical: 12, backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  sheetTitle: { fontWeight: '600', paddingHorizontal: 16, marginBottom: 8 },
  card: { width: 240, backgroundColor: '#f5f6f8', borderRadius: 14, padding: 12, gap: 3 },
  cardTitle: { fontWeight: '700' },
  muted: { color: '#6b7280', fontSize: 12 },
});

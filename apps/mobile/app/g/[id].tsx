import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SPORTS } from '@juguemos/shared';
import { fetchGroup, formatStart } from '../../lib/api';

/** CU-07: detalle del grupo. "Unirme" llega con el registro verificado (sprint 2). */
export default function GroupDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [g, setG] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchGroup(id).then(setG).catch(() => setError('No pudimos cargar el grupo'));
  }, [id]);

  if (error) return <Text style={s.pad}>{error}</Text>;
  if (!g) return <Text style={s.pad}>Cargando…</Text>;
  const sport = SPORTS.find((x) => x.code === g.sport);
  return (
    <ScrollView contentContainerStyle={s.pad}>
      <View style={s.hero}><Text style={{ fontSize: 56 }}>{sport?.icon}</Text></View>
      <Text style={s.title}>{g.name}</Text>
      <Text style={s.muted}>📍 {g.venue.name}</Text>
      <Text>🕒 {formatStart(g.startsAt)} · {g.players.length}/{g.capacity} jugadores · {g.level}</Text>
      {g.paymentNote && <Text style={s.note}>💬 {g.paymentNote}</Text>}
      <Text style={s.h2}>Organizador</Text>
      <Text>{g.organizer.name} · ★ {g.organizer.reputation}</Text>
      <Text style={s.h2}>Jugadores</Text>
      {g.players.map((p: { id: string; name: string }) => <Text key={p.id}>• {p.name}</Text>)}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  pad: { padding: 16, gap: 8 },
  hero: { height: 130, borderRadius: 16, backgroundColor: '#dcfce7', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700' },
  muted: { color: '#6b7280' },
  note: { backgroundColor: '#f5f6f8', padding: 10, borderRadius: 12 },
  h2: { fontWeight: '700', marginTop: 10 },
});

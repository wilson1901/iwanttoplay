-- Datos SINTÉTICOS para desarrollo (nunca datos reales de personas).
INSERT INTO sports (code, name, icon, synonyms) VALUES
  ('futbol', 'Fútbol', '⚽', ARRAY['pichanga','fulbito','futsal','soccer','fulbo']),
  ('voley', 'Vóley', '🏐', ARRAY['voleibol','volley','voley playa']),
  ('basquet', 'Básquet', '🏀', ARRAY['basket','baloncesto','basketball']),
  ('tenis', 'Tenis', '🎾', ARRAY['tennis']),
  ('padel', 'Pádel', '🏓', ARRAY['paddle']),
  ('running', 'Running', '🏃', ARRAY['correr','trote','carrera']),
  ('ciclismo', 'Ciclismo', '🚴', ARRAY['bici','bicicleta','mtb']),
  ('otro', 'Otro', '✨', '{}')
ON CONFLICT (code) DO NOTHING;

INSERT INTO users (id, firebase_uid, display_name, avatar_color, verified_at, terms_version, terms_accepted_at) VALUES
  ('00000000-0000-4000-8000-000000000001', 'dev-carlos', 'Carlos Prueba', 0, now(), 'v1', now()),
  ('00000000-0000-4000-8000-000000000002', 'dev-lucia',  'Lucía Prueba',  7, now(), 'v1', now()),
  ('00000000-0000-4000-8000-000000000003', 'dev-diego',  'Diego Prueba',  5, now(), 'v1', now()),
  ('00000000-0000-4000-8000-000000000004', 'dev-andrea', 'Andrea Prueba', 4, now(), 'v1', now())
ON CONFLICT DO NOTHING;

INSERT INTO venues (id, name, kind, location, district) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Losa Parque Reducto',       'cancha', ST_MakePoint(-77.0263, -12.1275)::geography, 'Miraflores'),
  ('10000000-0000-4000-8000-000000000002', 'Losa Parque Kennedy',       'parque', ST_MakePoint(-77.0306, -12.1219)::geography, 'Miraflores'),
  ('10000000-0000-4000-8000-000000000003', 'Cancha sintética Angamos',  'cancha', ST_MakePoint(-77.0160, -12.1130)::geography, 'Surquillo'),
  ('10000000-0000-4000-8000-000000000004', 'Complejo El Olivar',        'cancha', ST_MakePoint(-77.0360, -12.1010)::geography, 'San Isidro'),
  ('10000000-0000-4000-8000-000000000005', 'Playa Agua Dulce',          'playa',  ST_MakePoint(-77.0300, -12.1640)::geography, 'Chorrillos')
ON CONFLICT DO NOTHING;

-- Grupos relativos a "ahora" para que siempre haya partidos futuros en desarrollo.
INSERT INTO groups (id, organizer_id, sport, venue_id, name, starts_at, capacity, level, cost_per_person_cents) VALUES
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'futbol',  '10000000-0000-4000-8000-000000000001', 'Pichanga Miraflores',        now() + interval '5 hours', 10, 'intermedio', 1000),
  ('20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', 'futbol',  '10000000-0000-4000-8000-000000000003', 'Fulbito nocturno Surquillo', now() + interval '1 day',   14, 'todos',      1200),
  ('20000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'voley',   '10000000-0000-4000-8000-000000000005', 'Vóley playa Agua Dulce',     now() + interval '3 days',   8, 'principiante', 0),
  ('20000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000003', 'basquet', '10000000-0000-4000-8000-000000000002', '3x3 Parque Kennedy',         now() + interval '4 hours',  6, 'intermedio', 0),
  ('20000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000004', 'futbol',  '10000000-0000-4000-8000-000000000004', 'Fútbol 7 San Isidro',        now() + interval '2 days',  14, 'avanzado',   1500)
ON CONFLICT DO NOTHING;

INSERT INTO memberships (group_id, user_id, status) VALUES
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'enrolled'),
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'enrolled'),
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', 'enrolled'),
  ('20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', 'enrolled'),
  ('20000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'enrolled'),
  ('20000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000003', 'enrolled'),
  ('20000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000004', 'enrolled')
ON CONFLICT DO NOTHING;

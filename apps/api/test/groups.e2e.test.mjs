// Pruebas de punta a punta contra una PostGIS real (en CI: servicio postgis/postgis).
// Requiere DATABASE_URL con migraciones + seed aplicados.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createApp } = require('../dist/main.js');
const { loadConfig } = require('../dist/config.js');

const MIRAFLORES = '-77.06,-12.14,-77.00,-12.09';
const CARLOS = 'dev-carlos';
const ANDREA = 'dev-andrea';
let app;
let base;

const api = (path, { user, method = 'GET', body } = {}) =>
  fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(user ? { 'x-dev-user-id': user } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

before(async () => {
  app = await createApp(loadConfig({ ...process.env, NODE_ENV: 'test', DEV_AUTH: 'true' }));
  await app.listen(0);
  base = await app.getUrl();
  base = base.replace('[::1]', '127.0.0.1');
});
// Borra lo que crean estas pruebas para poder repetirlas sobre la misma base.
const cleanup = async () => {
  const pg = require('pg');
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query(`DELETE FROM groups WHERE name IN ('Prueba e2e', 'Carrera por el cupo', 'Límite')`);
  await c.end();
};
before(cleanup);
after(async () => {
  await app?.close();
  await cleanup();
});

describe('CU-05/06 mapa y búsqueda', () => {
  it('lista grupos futuros dentro del recuadro', async () => {
    const res = await api(`/groups?bbox=${MIRAFLORES}`);
    assert.equal(res.status, 200);
    const pins = await res.json();
    assert.ok(pins.length >= 3, 'esperaba los grupos de prueba de Miraflores/Surquillo/San Isidro');
    assert.ok(pins.every((p) => typeof p.lat === 'number' && p.capacity >= 2));
    assert.ok(!pins.some((p) => p.name.includes('Agua Dulce')), 'Agua Dulce está fuera del recuadro');
  });

  it('filtra por deporte', async () => {
    const pins = await (await api(`/groups?bbox=${MIRAFLORES}&sport=futbol`)).json();
    assert.ok(pins.length > 0 && pins.every((p) => p.sport === 'futbol'));
  });

  it('rechaza un recuadro inválido', async () => {
    assert.equal((await api('/groups?bbox=1,2,3')).status, 400);
  });
});

describe('CU-07 detalle', () => {
  it('muestra jugadores y aviso de pago entre ustedes', async () => {
    const res = await api('/groups/20000000-0000-4000-8000-000000000001');
    assert.equal(res.status, 200);
    const g = await res.json();
    assert.equal(g.paymentNote, 'El pago es entre ustedes');
    assert.ok(g.players.length >= 1);
  });
});

describe('CU-08/10/12 crear, unirse, bajarse', () => {
  it('un visitante no puede crear grupos', async () => {
    assert.equal((await api('/groups', { method: 'POST', body: {} })).status, 401);
  });

  it('crea un grupo, otro jugador se une y se baja sin falta', async () => {
    const startsAt = new Date(Date.now() + 48 * 3600_000).toISOString();
    const created = await api('/groups', {
      method: 'POST',
      user: ANDREA,
      body: {
        sport: 'futbol', name: 'Prueba e2e', venueId: '10000000-0000-4000-8000-000000000002',
        startsAt, capacity: 2, level: 'todos', costPerPersonCents: 0,
      },
    });
    assert.equal(created.status, 201, await created.clone().text());
    const { id } = await created.json();

    const joined = await (await api(`/groups/${id}/join`, { method: 'POST', user: CARLOS })).json();
    assert.equal(joined.status, 'enrolled');

    // Cupo 2 lleno (organizadora + Carlos): el siguiente va a lista de espera.
    const third = await (await api(`/groups/${id}/join`, { method: 'POST', user: 'dev-lucia' })).json();
    assert.equal(third.status, 'waitlisted');

    const left = await (await api(`/groups/${id}/leave`, { method: 'POST', user: CARLOS })).json();
    assert.equal(left.penalty, 'none');
  });

  it('dos jugadores por el último cupo: solo uno entra', async () => {
    const startsAt = new Date(Date.now() + 72 * 3600_000).toISOString();
    const { id } = await (await api('/groups', {
      method: 'POST', user: CARLOS,
      body: { sport: 'voley', name: 'Carrera por el cupo', venueId: '10000000-0000-4000-8000-000000000001',
              startsAt, capacity: 2, level: 'todos', costPerPersonCents: 0 },
    })).json();
    const [a, b] = await Promise.all([
      api(`/groups/${id}/join`, { method: 'POST', user: 'dev-lucia' }).then((r) => r.json()),
      api(`/groups/${id}/join`, { method: 'POST', user: 'dev-diego' }).then((r) => r.json()),
    ]);
    assert.deepEqual([a.status, b.status].sort(), ['enrolled', 'waitlisted']);
  });

  it('máximo 3 grupos activos por organizador', async () => {
    const startsAt = new Date(Date.now() + 96 * 3600_000).toISOString();
    const body = { sport: 'tenis', name: 'Límite', venueId: '10000000-0000-4000-8000-000000000004', startsAt,
                   capacity: 4, level: 'todos', costPerPersonCents: 0 };
    let last;
    for (let i = 0; i < 4; i++) last = await api('/groups', { method: 'POST', user: 'dev-lucia', body });
    assert.equal(last.status, 409);
  });
});

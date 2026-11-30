import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  attendanceRestricted,
  canCreateGroup,
  displayRating,
  leavePenalty,
  RULES,
  validateStartsAt,
  type CreateGroupInput,
  type GroupPin,
  type GroupsQuery,
} from '@juguemos/shared';
import type { Pool, PoolClient } from 'pg';
import { PG_POOL } from '../db/db.module';

const ACTIVE = `('open','full')`;

@Injectable()
export class GroupsService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  /** CU-05 / CU-06: grupos futuros dentro del recuadro visible, con filtros. */
  async search(q: GroupsQuery, viewerId: string | null, now = new Date()): Promise<GroupPin[]> {
    const params: unknown[] = [q.bbox.minLng, q.bbox.minLat, q.bbox.maxLng, q.bbox.maxLat, now];
    const where: string[] = [
      `g.location && ST_MakeEnvelope($1, $2, $3, $4, 4326)::geography`,
      `g.status IN ${ACTIVE}`,
      `g.starts_at > $5`,
      `g.join_mode <> 'link'`, // RF-07.4: los "solo con link" no salen en el mapa
      `NOT g.paused`,
    ];
    if (q.sport) {
      params.push(q.sport);
      where.push(`g.sport = $${params.length}`);
    }
    if (q.level) {
      params.push(q.level);
      where.push(`(g.level = $${params.length} OR g.level = 'todos')`);
    }
    if (q.day) {
      // Días en hora de Lima (RNF-08).
      const lima = `(g.starts_at AT TIME ZONE 'America/Lima')`;
      const today = `($5::timestamptz AT TIME ZONE 'America/Lima')::date`;
      if (q.day === 'hoy') where.push(`${lima}::date = ${today}`);
      if (q.day === 'semana') where.push(`${lima}::date < ${today} + 7`);
      if (q.day === 'finde') where.push(`EXTRACT(ISODOW FROM ${lima}) IN (6, 7) AND ${lima}::date < ${today} + 7`);
    }
    if (q.withSlots) where.push(`g.status = 'open'`);
    if (viewerId) {
      // RF-05.3: bloqueos en ambos sentidos.
      params.push(viewerId);
      const v = `$${params.length}`;
      where.push(`NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ${v} AND b.blocked_id = g.organizer_id)
                                                     OR (b.blocked_id = ${v} AND b.blocker_id = g.organizer_id))`);
    }

    const { rows } = await this.pool.query(
      `SELECT g.id, g.sport, g.name, g.starts_at, g.capacity, g.cost_per_person_cents,
              ST_Y(g.location::geometry) AS lat, ST_X(g.location::geometry) AS lng,
              v.name AS venue_name,
              (SELECT count(*) FROM memberships m WHERE m.group_id = g.id AND m.status = 'enrolled')::int AS enrolled,
              COALESCE((SELECT array_agg(r.stars) FROM reviews r WHERE r.group_id = g.id AND NOT r.hidden), '{}') AS stars
         FROM groups g JOIN venues v ON v.id = g.venue_id
        WHERE ${where.join(' AND ')}
        ORDER BY g.starts_at
        LIMIT 300`,
      params,
    );
    return rows.map((r) => ({
      id: r.id,
      sport: r.sport,
      name: r.name,
      startsAt: r.starts_at.toISOString(),
      lat: Number(r.lat),
      lng: Number(r.lng),
      capacity: r.capacity,
      enrolled: r.enrolled,
      rating: displayRating(r.stars),
      reviewCount: r.stars.length,
      venueName: r.venue_name,
      costPerPersonCents: r.cost_per_person_cents,
    }));
  }

  /** CU-07: detalle público de un grupo. */
  async detail(id: string) {
    const { rows } = await this.pool.query(
      `SELECT g.*, ST_Y(g.location::geometry) AS lat, ST_X(g.location::geometry) AS lng,
              v.name AS venue_name, v.district,
              o.display_name AS organizer_name, o.reputation AS organizer_reputation, o.avatar_color AS organizer_color
         FROM groups g JOIN venues v ON v.id = g.venue_id JOIN users o ON o.id = g.organizer_id
        WHERE g.id = $1 AND g.status <> 'archived'`,
      [id],
    );
    const g = rows[0];
    if (!g) throw new NotFoundException('Grupo no encontrado');
    const players = await this.pool.query(
      `SELECT u.id, u.display_name, u.avatar_color, u.reputation
         FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.group_id = $1 AND m.status = 'enrolled' ORDER BY m.joined_at`,
      [id],
    );
    const reviews = await this.pool.query(
      `SELECT r.id, r.stars, r.tags, r.body, r.organizer_reply, r.created_at, u.display_name AS author
         FROM reviews r JOIN users u ON u.id = r.author_id
        WHERE r.group_id = $1 AND NOT r.hidden ORDER BY r.created_at DESC LIMIT 20`,
      [id],
    );
    return {
      id: g.id,
      sport: g.sport,
      name: g.name,
      description: g.description,
      startsAt: g.starts_at.toISOString(),
      durationMinutes: g.duration_minutes,
      capacity: g.capacity,
      level: g.level,
      costPerPersonCents: g.cost_per_person_cents,
      paymentNote: g.cost_per_person_cents > 0 ? 'El pago es entre ustedes' : null, // RF-07.5
      joinMode: g.join_mode,
      status: g.status,
      venue: { name: g.venue_name, district: g.district, lat: Number(g.lat), lng: Number(g.lng) },
      organizer: { id: g.organizer_id, name: g.organizer_name, reputation: Number(g.organizer_reputation), avatarColor: g.organizer_color },
      players: players.rows.map((p) => ({ id: p.id, name: p.display_name, avatarColor: p.avatar_color, reputation: Number(p.reputation) })),
      rating: displayRating(reviews.rows.map((r) => r.stars)),
      reviews: reviews.rows,
    };
  }

  /** CU-08: crear grupo. */
  async create(organizerId: string, input: CreateGroupInput, now = new Date()) {
    const dateError = validateStartsAt(input.startsAt, now);
    if (dateError) throw new BadRequestException(dateError);
    return this.tx(async (c) => {
      // Bloquea la fila del organizador para que dos creaciones simultáneas no superen el límite.
      await c.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [organizerId]);
      const active = await c.query(
        `SELECT count(*)::int AS n FROM groups WHERE organizer_id = $1 AND status IN ${ACTIVE} AND starts_at > $2`,
        [organizerId, now],
      );
      if (!canCreateGroup(active.rows[0].n)) {
        throw new ConflictException(`Ya tienes ${RULES.MAX_ACTIVE_GROUPS_PER_ORGANIZER} grupos activos`);
      }
      const venue = await c.query('SELECT id FROM venues WHERE id = $1', [input.venueId]);
      if (!venue.rowCount) throw new BadRequestException('Lugar no válido');
      const { rows } = await c.query(
        `INSERT INTO groups (organizer_id, sport, venue_id, name, description, starts_at, duration_minutes,
                             capacity, level, cost_per_person_cents, join_mode, weekly)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [organizerId, input.sport, input.venueId, input.name, input.description ?? null, input.startsAt,
         input.durationMinutes, input.capacity, input.level, input.costPerPersonCents, input.joinMode, input.weekly],
      );
      await c.query(`INSERT INTO memberships (group_id, user_id, status) VALUES ($1, $2, 'enrolled')`, [rows[0].id, organizerId]);
      return { id: rows[0].id as string };
    });
  }

  /** CU-10 / CU-11: unirse; inscripción atómica, si no hay cupo pasa a lista de espera. */
  async join(groupId: string, userId: string, now = new Date()) {
    return this.tx(async (c) => {
      const g = (await c.query('SELECT * FROM groups WHERE id = $1 FOR UPDATE', [groupId])).rows[0];
      if (!g) throw new NotFoundException('Grupo no encontrado');
      if (!['open', 'full'].includes(g.status) || g.starts_at <= now || g.paused) {
        throw new ConflictException('Este grupo ya no acepta jugadores');
      }
      const blocked = await c.query(
        `SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)`,
        [userId, g.organizer_id],
      );
      if (blocked.rowCount) throw new ForbiddenException('No puedes unirte a este grupo');

      const existing = (await c.query('SELECT status FROM memberships WHERE group_id = $1 AND user_id = $2', [groupId, userId])).rows[0];
      if (existing && ['enrolled', 'waitlisted', 'requested'].includes(existing.status)) {
        return { status: existing.status as string };
      }
      if (existing?.status === 'expelled') throw new ForbiddenException('El organizador te retiró de este grupo');

      // RF: no más de 2 partidos que se crucen de horario.
      const overlaps = await c.query(
        `SELECT count(*)::int AS n FROM memberships m JOIN groups o ON o.id = m.group_id
          WHERE m.user_id = $1 AND m.status = 'enrolled' AND o.status IN ${ACTIVE}
            AND tstzrange(o.starts_at, o.starts_at + make_interval(mins => o.duration_minutes))
             && tstzrange($2::timestamptz, $2::timestamptz + make_interval(mins => $3::int))`,
        [userId, g.starts_at, g.duration_minutes],
      );
      if (overlaps.rows[0].n >= 2) throw new ConflictException('Ya tienes 2 partidos en ese horario');

      // CU-10: asistencia baja → solo grupos con aprobación.
      const history = await c.query(
        `SELECT attended FROM attendance a JOIN groups o ON o.id = a.group_id
          WHERE a.user_id = $1 AND a.attended IS NOT NULL ORDER BY o.starts_at DESC LIMIT $2`,
        [userId, RULES.ATTENDANCE_SAMPLE],
      );
      const restricted = attendanceRestricted(history.rows.map((r) => r.attended).reverse());

      let status: 'enrolled' | 'waitlisted' | 'requested';
      if (g.join_mode === 'approval' || restricted) {
        status = 'requested';
      } else {
        const enrolled = (await c.query(
          `SELECT count(*)::int AS n FROM memberships WHERE group_id = $1 AND status = 'enrolled'`, [groupId],
        )).rows[0].n;
        status = enrolled < g.capacity ? 'enrolled' : 'waitlisted';
      }
      let position: number | null = null;
      if (status === 'waitlisted') {
        position = (await c.query(
          `SELECT COALESCE(max(waitlist_position), 0) + 1 AS p FROM memberships WHERE group_id = $1`, [groupId],
        )).rows[0].p;
      }
      await c.query(
        `INSERT INTO memberships (group_id, user_id, status, waitlist_position, joined_at, left_at)
         VALUES ($1, $2, $3, $4, $5, NULL)
         ON CONFLICT (group_id, user_id) DO UPDATE SET status = EXCLUDED.status, waitlist_position = EXCLUDED.waitlist_position,
                                                      joined_at = EXCLUDED.joined_at, left_at = NULL`,
        [groupId, userId, status, position, now],
      );
      await this.refreshFull(c, groupId);
      return { status, restricted };
    });
  }

  /** CU-12: bajarse; con menos de 3 h cuenta como falta. */
  async leave(groupId: string, userId: string, now = new Date()) {
    return this.tx(async (c) => {
      const g = (await c.query('SELECT * FROM groups WHERE id = $1 FOR UPDATE', [groupId])).rows[0];
      if (!g) throw new NotFoundException('Grupo no encontrado');
      if (g.organizer_id === userId) {
        throw new ConflictException('Como organizador, cancela el grupo o pasa el rol a otro jugador');
      }
      const m = (await c.query(
        `SELECT status FROM memberships WHERE group_id = $1 AND user_id = $2 FOR UPDATE`, [groupId, userId],
      )).rows[0];
      if (!m || !['enrolled', 'waitlisted', 'requested'].includes(m.status)) {
        throw new NotFoundException('No estás inscrito en este grupo');
      }
      const penalty = m.status === 'enrolled' ? leavePenalty(g.starts_at, now) : 'none';
      await c.query(`UPDATE memberships SET status = 'left', left_at = $3 WHERE group_id = $1 AND user_id = $2`, [groupId, userId, now]);
      if (penalty === 'absence') {
        await c.query(
          `INSERT INTO attendance (group_id, user_id, attended) VALUES ($1, $2, false)
           ON CONFLICT (group_id, user_id) DO UPDATE SET attended = false`,
          [groupId, userId],
        );
      }
      // El aviso al siguiente de la lista de espera lo hace el proceso automático (sprint 3).
      await this.refreshFull(c, groupId);
      return { penalty };
    });
  }

  private async refreshFull(c: PoolClient, groupId: string) {
    await c.query(
      `UPDATE groups g SET status = CASE
          WHEN (SELECT count(*) FROM memberships m WHERE m.group_id = g.id AND m.status = 'enrolled') >= g.capacity THEN 'full'::group_status
          ELSE 'open'::group_status END
        WHERE g.id = $1 AND g.status IN ${ACTIVE}`,
      [groupId],
    );
  }

  private async tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const out = await fn(c);
      await c.query('COMMIT');
      return out;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
  }
}

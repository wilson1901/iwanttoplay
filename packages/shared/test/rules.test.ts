import { describe, expect, it } from 'vitest';
import {
  attendanceRestricted,
  BBoxSchema,
  canCheckIn,
  canCreateGroup,
  canReview,
  CreateGroupSchema,
  displayRating,
  distanceMeters,
  isMatchConfirmed,
  leavePenalty,
  matchSports,
  nextSanction,
  reputation,
  shouldSuspendPreventively,
  validateStartsAt,
  waitlistDeadline,
} from '../src';

const H = 3600_000;
const now = new Date('2026-12-03T15:00:00-05:00');

describe('búsqueda (CU-06)', () => {
  it('"pichanga" encuentra Fútbol', () => expect(matchSports('pichanga').map((s) => s.code)).toEqual(['futbol']));
  it('sin tildes ni mayúsculas', () => expect(matchSports('FUTBOL')[0]?.code).toBe('futbol'));
  it('"volei" no rompe y "voley" encuentra Vóley', () => expect(matchSports('voley')[0]?.code).toBe('voley'));
  it('texto vacío no devuelve nada', () => expect(matchSports('  ')).toEqual([]));
});

describe('crear grupo (CU-08)', () => {
  it('máximo 3 grupos activos', () => {
    expect(canCreateGroup(2)).toBe(true);
    expect(canCreateGroup(3)).toBe(false);
  });
  it('fecha pasada o a más de 60 días es inválida', () => {
    expect(validateStartsAt(new Date(now.getTime() - 1), now)).toMatch(/futura/);
    expect(validateStartsAt(new Date(now.getTime() + 61 * 24 * H), now)).toMatch(/60/);
    expect(validateStartsAt(new Date(now.getTime() + 24 * H), now)).toBeNull();
  });
  it('el esquema rechaza cupos fuera de 2–30', () => {
    const base = {
      sport: 'futbol',
      name: 'Pichanga jueves',
      venueId: '0b0e5f3e-3a39-4a39-9d8e-1a2b3c4d5e6f',
      startsAt: '2026-12-04T19:00:00-05:00',
      level: 'todos',
      costPerPersonCents: 1000,
    };
    expect(CreateGroupSchema.safeParse({ ...base, capacity: 10 }).success).toBe(true);
    expect(CreateGroupSchema.safeParse({ ...base, capacity: 1 }).success).toBe(false);
    expect(CreateGroupSchema.safeParse({ ...base, capacity: 31 }).success).toBe(false);
  });
});

describe('mapa (CU-05)', () => {
  it('bbox válido', () => expect(BBoxSchema.parse('-77.06,-12.14,-77.0,-12.09').minLng).toBe(-77.06));
  it('bbox mal formado o enorme se rechaza', () => {
    expect(BBoxSchema.safeParse('1,2,3').success).toBe(false);
    expect(BBoxSchema.safeParse('-80,-15,-70,-5').success).toBe(false);
  });
});

describe('bajarse y lista de espera (CU-11, CU-12)', () => {
  it('3 horas o más antes: sin falta; menos: falta', () => {
    expect(leavePenalty(new Date(now.getTime() + 3 * H), now)).toBe('none');
    expect(leavePenalty(new Date(now.getTime() + 2.9 * H), now)).toBe('absence');
  });
  it('plazo de lista de espera: 2 h o hasta 1 h antes, lo que ocurra primero', () => {
    expect(waitlistDeadline(new Date(now.getTime() + 10 * H), now).getTime()).toBe(now.getTime() + 2 * H);
    expect(waitlistDeadline(new Date(now.getTime() + 2.5 * H), now).getTime()).toBe(now.getTime() + 1.5 * H);
  });
});

describe('check-in y asistencia (CU-13, CU-14)', () => {
  const start = new Date(now.getTime() + 10 * 60_000);
  it('dentro de la ventana y a menos de 150 m', () => expect(canCheckIn(start, now, 120)).toBe(true));
  it('lejos de la cancha', () => expect(canCheckIn(start, now, 400)).toBe(false));
  it('fuera de la ventana', () => expect(canCheckIn(new Date(now.getTime() + 2 * H), now, 10)).toBe(false));
  it('haversine razonable: ~1.1 km entre dos puntos de Miraflores', () => {
    const d = distanceMeters({ lat: -12.1211, lng: -77.0297 }, { lat: -12.1111, lng: -77.0297 });
    expect(d).toBeGreaterThan(1100);
    expect(d).toBeLessThan(1120);
  });
  it('confirmado con organizador + la mitad', () => {
    expect(isMatchConfirmed({ organizerCheckedIn: true, checkedIn: 5, enrolled: 10 })).toBe(true);
    expect(isMatchConfirmed({ organizerCheckedIn: true, checkedIn: 4, enrolled: 10 })).toBe(false);
    expect(isMatchConfirmed({ organizerCheckedIn: false, checkedIn: 10, enrolled: 10 })).toBe(false);
  });
  it('restricción por asistencia bajo 70% en 10 partidos', () => {
    expect(attendanceRestricted([true, true, true, true, true, true, false, false, false, false])).toBe(true);
    expect(attendanceRestricted([true, true, true, true, true, true, true, false, false, false])).toBe(false);
    expect(attendanceRestricted([false, false])).toBe(false); // sin historial suficiente
  });
});

describe('reseñas y reputación (CU-16, CU-18)', () => {
  const ended = new Date(now.getTime() - 2 * 24 * H);
  it('solo asistentes, una vez, dentro de 7 días', () => {
    expect(canReview({ attended: true, matchEndedAt: ended, now, alreadyReviewed: false })).toBe(true);
    expect(canReview({ attended: false, matchEndedAt: ended, now, alreadyReviewed: false })).toBe(false);
    expect(canReview({ attended: true, matchEndedAt: ended, now, alreadyReviewed: true })).toBe(false);
  });
  it('calificación visible desde 3 reseñas', () => {
    expect(displayRating([5, 4])).toBeNull();
    expect(displayRating([5, 4, 4])).toBe(4.3);
  });
  it('usuario nuevo empieza en 5; faltas y sanciones bajan', () => {
    expect(reputation({ attended: 0, absences: 0, kudosReceived: 0, organizerRating: null, warnings: 0, suspensions: 0 })).toBe(5);
    const good = reputation({ attended: 10, absences: 0, kudosReceived: 5, organizerRating: null, warnings: 0, suspensions: 0 });
    const bad = reputation({ attended: 5, absences: 5, kudosReceived: 0, organizerRating: null, warnings: 1, suspensions: 0 });
    expect(good).toBe(5);
    expect(bad).toBeLessThan(3);
  });
});

describe('sanciones (CU-21, CU-23)', () => {
  it('escalera leve: advertencia → 7 días → bloqueo', () => {
    expect(nextSanction(0, 'leve')).toBe('warning');
    expect(nextSanction(1, 'leve')).toBe('suspension_7d');
    expect(nextSanction(2, 'leve')).toBe('permanent_ban');
  });
  it('falta grave: bloqueo desde la primera', () => expect(nextSanction(0, 'grave')).toBe('permanent_ban'));
  it('3 denunciantes distintos en 48 h → preventiva', () => {
    const r = (id: string, hAgo: number) => ({ reporterId: id, createdAt: new Date(now.getTime() - hAgo * H) });
    expect(shouldSuspendPreventively([r('a', 1), r('b', 5), r('c', 40)], now)).toBe(true);
    expect(shouldSuspendPreventively([r('a', 1), r('a', 2), r('b', 3)], now)).toBe(false);
    expect(shouldSuspendPreventively([r('a', 1), r('b', 5), r('c', 50)], now)).toBe(false);
  });
});

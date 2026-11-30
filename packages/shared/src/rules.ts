/**
 * Reglas de negocio de la v1. Única fuente de verdad (RNF-09):
 * la API decide con estas funciones; web y móvil solo las usan para anticipar.
 * Cada constante referencia el requerimiento del documento de casos de uso.
 */

const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const DAY = 24 * HOUR;

export const RULES = {
  MAX_ACTIVE_GROUPS_PER_ORGANIZER: 3, // RF-08.2
  MIN_CAPACITY: 2, // RF-08.1
  MAX_CAPACITY: 30,
  MAX_DAYS_AHEAD: 60, // CU-08 alternativo
  FREE_LEAVE_HOURS: 3, // RF-12.1
  WAITLIST_CONFIRM_HOURS: 2, // RF-11.2
  WAITLIST_MIN_HOURS_BEFORE_START: 1, // RF-11.2
  APPROVAL_REQUEST_TTL_HOURS: 12, // CU-10 alternativo
  CHECKIN_WINDOW_MINUTES: 30, // CU-13
  CHECKIN_RADIUS_METERS: 150, // CU-13
  ORGANIZER_NO_SHOW_MARKS: 2, // CU-13 alternativo
  ATTENDANCE_CLOSE_HOURS: 24, // RF-14.1
  ATTENDANCE_THRESHOLD: 0.7, // CU-10 alternativo
  ATTENDANCE_SAMPLE: 10,
  ATTENDANCE_RESTRICTION_DAYS: 7,
  REVIEW_WINDOW_DAYS: 7, // RF-16.1
  MIN_REVIEWS_TO_SHOW_RATING: 3, // RF-16.4
  ARCHIVE_AFTER_DAYS: 30,
  SANCTION_WINDOW_DAYS: 180, // escalera: 6 meses
  SUSPENSION_DAYS: 7,
  PREVENTIVE_REPORTS: 3, // RF-23.1
  PREVENTIVE_WINDOW_HOURS: 48,
  MAX_REPORTS_PER_DAY: 10, // RF-20.4
} as const;

/* ---------- Grupos ---------- */

export type GroupPhase = 'upcoming' | 'in_play' | 'finished';

/** Fase temporal del partido: "En juego" empieza 30 min antes (CU-13). */
export function groupPhase(startsAt: Date, durationMinutes: number, now: Date): GroupPhase {
  const open = startsAt.getTime() - RULES.CHECKIN_WINDOW_MINUTES * MINUTE;
  const end = startsAt.getTime() + durationMinutes * MINUTE;
  if (now.getTime() < open) return 'upcoming';
  if (now.getTime() < end) return 'in_play';
  return 'finished';
}

/** Valida fecha de un grupo nuevo: futura y a no más de 60 días (CU-08). */
export function validateStartsAt(startsAt: Date, now: Date): string | null {
  if (startsAt.getTime() <= now.getTime()) return 'La fecha debe ser futura';
  if (startsAt.getTime() > now.getTime() + RULES.MAX_DAYS_AHEAD * DAY) return 'Máximo 60 días de anticipación';
  return null;
}

export function canCreateGroup(activeGroupsAsOrganizer: number): boolean {
  return activeGroupsAsOrganizer < RULES.MAX_ACTIVE_GROUPS_PER_ORGANIZER;
}

/** Bajarse con menos de 3 horas cuenta como falta (RF-12.1). */
export function leavePenalty(startsAt: Date, now: Date): 'none' | 'absence' {
  return startsAt.getTime() - now.getTime() >= RULES.FREE_LEAVE_HOURS * HOUR ? 'none' : 'absence';
}

/** Plazo para que el siguiente de la lista de espera confirme (RF-11.2). */
export function waitlistDeadline(startsAt: Date, now: Date): Date {
  const byWindow = now.getTime() + RULES.WAITLIST_CONFIRM_HOURS * HOUR;
  const byStart = startsAt.getTime() - RULES.WAITLIST_MIN_HOURS_BEFORE_START * HOUR;
  return new Date(Math.min(byWindow, byStart));
}

/* ---------- Check-in y asistencia ---------- */

export function checkInWindowOpen(startsAt: Date, now: Date): boolean {
  const diff = now.getTime() - startsAt.getTime();
  return Math.abs(diff) <= RULES.CHECKIN_WINDOW_MINUTES * MINUTE;
}

/** La distancia la calcula el dispositivo; al servidor solo llega el número (RF-13.1). */
export function canCheckIn(startsAt: Date, now: Date, distanceMeters: number): boolean {
  return checkInWindowOpen(startsAt, now) && distanceMeters >= 0 && distanceMeters <= RULES.CHECKIN_RADIUS_METERS;
}

/** Distancia en metros entre dos puntos (haversine), para calcularla en el cliente. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Partido confirmado = organizador + al menos la mitad de los inscritos (RF-13.3). */
export function isMatchConfirmed(p: { organizerCheckedIn: boolean; checkedIn: number; enrolled: number }): boolean {
  return p.organizerCheckedIn && p.enrolled > 0 && p.checkedIn * 2 >= p.enrolled;
}

/** Asistencia bajo 70% en los últimos 10 partidos → solo grupos con aprobación por 7 días (CU-10). */
export function attendanceRestricted(lastMatches: boolean[]): boolean {
  const sample = lastMatches.slice(-RULES.ATTENDANCE_SAMPLE);
  if (sample.length < RULES.ATTENDANCE_SAMPLE) return false; // sin historial suficiente no se castiga
  const rate = sample.filter(Boolean).length / sample.length;
  return rate < RULES.ATTENDANCE_THRESHOLD;
}

/* ---------- Reseñas y reputación ---------- */

export function canReview(p: { attended: boolean; matchEndedAt: Date; now: Date; alreadyReviewed: boolean }): boolean {
  return (
    p.attended &&
    !p.alreadyReviewed &&
    p.now.getTime() - p.matchEndedAt.getTime() <= RULES.REVIEW_WINDOW_DAYS * DAY
  );
}

export function displayRating(stars: number[]): number | null {
  if (stars.length < RULES.MIN_REVIEWS_TO_SHOW_RATING) return null; // "Nuevo"
  return Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10;
}

export interface ReputationInput {
  /** Todo se calcula sobre los últimos 6 meses (RF-18.2). */
  attended: number;
  absences: number;
  kudosReceived: number;
  /** Promedio de estrellas de los grupos que organizó, o null si no organizó. */
  organizerRating: number | null;
  warnings: number;
  suspensions: number;
}

/**
 * Reputación 0–5 (RF-18.2). Pesos: asistencia 50%, buen compañero 20%, reseñas como organizador 30%.
 * Sin partidos → 5 (se empieza con confianza; la verificación ya filtró bots).
 */
export function reputation(r: ReputationInput): number {
  const games = r.attended + r.absences;
  if (games === 0 && r.warnings === 0 && r.suspensions === 0) return 5;
  const attendance = games === 0 ? 1 : r.attended / games;
  const kudos = r.attended === 0 ? 0 : Math.min(r.kudosReceived / r.attended / 0.5, 1); // 1 kudo cada 2 partidos = máximo
  const organizer = r.organizerRating === null ? attendance : r.organizerRating / 5;
  const base = 5 * (0.5 * attendance + 0.2 * kudos + 0.3 * organizer);
  const penalty = 0.5 * r.warnings + 1 * r.suspensions;
  return Math.round(Math.max(0, Math.min(5, base - penalty)) * 10) / 10;
}

/* ---------- Denuncias y sanciones ---------- */

export type Severity = 'leve' | 'grave';
export type Sanction = 'warning' | 'suspension_7d' | 'permanent_ban';

/** Escalera de sanciones (RF-21.2). `priorConfirmed` = denuncias confirmadas en los últimos 6 meses. */
export function nextSanction(priorConfirmed: number, severity: Severity): Sanction {
  if (severity === 'grave') return 'permanent_ban';
  if (priorConfirmed <= 0) return 'warning';
  if (priorConfirmed === 1) return 'suspension_7d';
  return 'permanent_ban';
}

/** 3+ denunciantes distintos en 48 h → suspensión preventiva (RF-23.1). */
export function shouldSuspendPreventively(reports: { reporterId: string; createdAt: Date }[], now: Date): boolean {
  const since = now.getTime() - RULES.PREVENTIVE_WINDOW_HOURS * HOUR;
  const reporters = new Set(reports.filter((r) => r.createdAt.getTime() >= since).map((r) => r.reporterId));
  return reporters.size >= RULES.PREVENTIVE_REPORTS;
}

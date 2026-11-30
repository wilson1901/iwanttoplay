import { z } from 'zod';
import { RULES } from './rules';
import { SPORTS } from './sports';

const sportCodes = SPORTS.map((s) => s.code) as [string, ...string[]];

export const LEVELS = ['todos', 'principiante', 'intermedio', 'avanzado'] as const;
export const JOIN_MODES = ['open', 'approval', 'link'] as const;

/** Recuadro visible del mapa: "minLng,minLat,maxLng,maxLat" (RF-05.1). */
export const BBoxSchema = z
  .string()
  .transform((s, ctx) => {
    const parts = s.split(',').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'bbox debe ser minLng,minLat,maxLng,maxLat' });
      return z.NEVER;
    }
    const [minLng, minLat, maxLng, maxLat] = parts as [number, number, number, number];
    if (minLng >= maxLng || minLat >= maxLat || minLat < -90 || maxLat > 90 || minLng < -180 || maxLng > 180) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'bbox fuera de rango' });
      return z.NEVER;
    }
    // Evita pedir medio continente de un golpe (protege la base).
    if (maxLng - minLng > 1 || maxLat - minLat > 1) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'El área del mapa es demasiado grande; acerca el zoom' });
      return z.NEVER;
    }
    return { minLng, minLat, maxLng, maxLat };
  });

export const GroupsQuerySchema = z.object({
  bbox: BBoxSchema,
  sport: z.enum(sportCodes).optional(),
  day: z.enum(['hoy', 'semana', 'finde']).optional(),
  level: z.enum(LEVELS).optional(),
  withSlots: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});
export type GroupsQuery = z.infer<typeof GroupsQuerySchema>;

export const CreateGroupSchema = z.object({
  sport: z.enum(sportCodes),
  name: z.string().trim().min(3).max(60),
  description: z.string().trim().max(500).optional(),
  venueId: z.string().uuid(),
  startsAt: z.coerce.date(),
  durationMinutes: z.number().int().min(30).max(240).default(60),
  capacity: z.number().int().min(RULES.MIN_CAPACITY).max(RULES.MAX_CAPACITY),
  level: z.enum(LEVELS),
  costPerPersonCents: z.number().int().min(0).max(100_000), // informativo, la app no cobra (v1)
  joinMode: z.enum(JOIN_MODES).default('open'),
  weekly: z.boolean().default(false),
});
export type CreateGroupInput = z.infer<typeof CreateGroupSchema>;

/** Lo que el mapa necesita por pin: liviano a propósito. */
export interface GroupPin {
  id: string;
  sport: string;
  name: string;
  startsAt: string;
  lat: number;
  lng: number;
  capacity: number;
  enrolled: number;
  rating: number | null;
  reviewCount: number;
  venueName: string;
  costPerPersonCents: number;
}

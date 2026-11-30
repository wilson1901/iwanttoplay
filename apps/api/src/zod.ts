import { BadRequestException } from '@nestjs/common';
import type { ZodTypeAny, output } from 'zod';

/** Valida con los mismos esquemas de @juguemos/shared que usan web y móvil. */
export function parse<S extends ZodTypeAny>(schema: S, input: unknown): output<S> {
  const r = schema.safeParse(input);
  if (!r.success) {
    throw new BadRequestException({
      message: 'Datos inválidos',
      issues: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  return r.data;
}

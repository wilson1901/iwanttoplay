import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(8080),
  DATABASE_URL: z.string().min(1),
  DEV_AUTH: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  FIREBASE_PROJECT_ID: z.string().optional(),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const cfg = EnvSchema.parse(env);
  // El atajo de desarrollo jamás puede llegar a producción.
  if (cfg.DEV_AUTH && cfg.NODE_ENV === 'production') {
    throw new Error('DEV_AUTH no está permitido en producción');
  }
  if (!cfg.DEV_AUTH && !cfg.FIREBASE_PROJECT_ID) {
    throw new Error('FIREBASE_PROJECT_ID es obligatorio cuando DEV_AUTH está apagado');
  }
  return cfg;
}

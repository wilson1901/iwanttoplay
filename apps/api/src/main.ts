import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from './app.module';
import { loadConfig, type Config } from './config';

export async function createApp(cfg: Config = loadConfig()): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.forRoot(cfg), {
    logger: cfg.NODE_ENV === 'test' ? false : ['log', 'warn', 'error'],
  });
  app.enableCors({ origin: cfg.CORS_ORIGINS.split(',').map((s) => s.trim()) });
  app.enableShutdownHooks();
  // No revelar el framework en las cabeceras.
  (app.getHttpAdapter().getInstance() as { disable: (s: string) => void }).disable('x-powered-by');
  return app;
}

if (require.main === module) {
  const cfg = loadConfig();
  createApp(cfg)
    .then((app) => app.listen(cfg.PORT, '0.0.0.0'))
    .then(() => console.log(`API escuchando en :${cfg.PORT}`))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}

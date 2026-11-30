import { Controller, Get, Inject, Module, ServiceUnavailableException, type DynamicModule } from '@nestjs/common';
import type { Pool } from 'pg';
import { AuthService, OptionalUserGuard, VerifiedUserGuard } from './auth/auth';
import type { Config } from './config';
import { DbModule, PG_POOL } from './db/db.module';
import { GroupsController } from './groups/groups.controller';
import { GroupsService } from './groups/groups.service';
import { CONFIG } from './tokens';

@Controller()
class SystemController {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  @Get('health')
  async health() {
    try {
      await this.pool.query('SELECT 1');
      return { ok: true };
    } catch {
      throw new ServiceUnavailableException({ ok: false });
    }
  }

  /** Catálogo para el buscador (CU-06). */
  @Get('sports')
  async sports() {
    const { rows } = await this.pool.query('SELECT code, name, icon, synonyms FROM sports WHERE active ORDER BY name');
    return rows;
  }
}

@Module({})
export class AppModule {
  static forRoot(cfg: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [{ module: ConfigHolder, global: true, providers: [{ provide: CONFIG, useValue: cfg }], exports: [CONFIG] }, DbModule],
      controllers: [SystemController, GroupsController],
      providers: [AuthService, VerifiedUserGuard, OptionalUserGuard, GroupsService],
    };
  }
}

@Module({})
class ConfigHolder {}

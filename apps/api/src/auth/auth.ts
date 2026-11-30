import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Pool } from 'pg';
import type { Config } from '../config';
import { PG_POOL } from '../db/db.module';
import { CONFIG } from '../tokens';

export interface AuthUser {
  id: string;
  firebaseUid: string;
  status: 'active' | 'suspended' | 'banned';
  suspendedUntil: Date | null;
  verified: boolean;
  role: 'user' | 'moderator' | 'admin';
}

type AuthedRequest = Request & { user?: AuthUser };

@Injectable()
export class AuthService {
  constructor(
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(PG_POOL) private readonly pool: Pool,
  ) {
    if (!cfg.DEV_AUTH && getApps().length === 0) {
      // En Cloud Run usa la cuenta de servicio del servicio: sin llaves en archivos.
      initializeApp({ credential: applicationDefault(), projectId: cfg.FIREBASE_PROJECT_ID });
    }
  }

  /** Devuelve el usuario si el request trae credenciales válidas; null si no trae ninguna. */
  async resolve(req: Request): Promise<AuthUser | null> {
    let firebaseUid: string | null = null;
    if (this.cfg.DEV_AUTH) {
      const dev = req.header('x-dev-user-id');
      if (dev) firebaseUid = dev;
    }
    const header = req.header('authorization');
    if (!firebaseUid && header?.startsWith('Bearer ')) {
      if (this.cfg.DEV_AUTH) throw new UnauthorizedException('En DEV_AUTH usa el header x-dev-user-id');
      try {
        const decoded = await getAuth().verifyIdToken(header.slice(7), true);
        firebaseUid = decoded.uid;
      } catch {
        throw new UnauthorizedException('Sesión inválida o vencida');
      }
    }
    if (!firebaseUid) return null;

    const { rows } = await this.pool.query(
      `SELECT id, firebase_uid, status, suspended_until, verified_at IS NOT NULL AS verified, role
         FROM users WHERE firebase_uid = $1 AND deleted_at IS NULL`,
      [firebaseUid],
    );
    const u = rows[0];
    if (!u) throw new UnauthorizedException('Cuenta no registrada');
    return {
      id: u.id,
      firebaseUid: u.firebase_uid,
      status: u.status,
      suspendedUntil: u.suspended_until,
      verified: u.verified,
      role: u.role,
    };
  }
}

/** Para acciones de jugador: exige cuenta verificada y activa (CU-01, RF-10.3). */
@Injectable()
export class VerifiedUserGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const user = await this.auth.resolve(req);
    if (!user) throw new UnauthorizedException('Inicia sesión para continuar');
    if (user.status === 'banned') throw new ForbiddenException('Cuenta bloqueada');
    if (user.status === 'suspended' && (!user.suspendedUntil || user.suspendedUntil > new Date())) {
      throw new ForbiddenException('Cuenta suspendida');
    }
    if (!user.verified) throw new ForbiddenException('Completa la verificación de identidad');
    req.user = user;
    return true;
  }
}

/** Para lecturas públicas: si hay sesión la usa (p. ej. para excluir bloqueados), si no, sigue como visitante. */
@Injectable()
export class OptionalUserGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    req.user = (await this.auth.resolve(req)) ?? undefined;
    return true;
  }
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().user;
});

# Juguemos

Web y app para encontrar y crear grupos para hacer deporte cerca, en un mapa. Proyecto personal.

Documentos de diseño: reglas de negocio, arquitectura técnica y casos de uso v1 (en el proyecto de Claude "Personal").

## Estructura

| Carpeta | Qué es |
| --- | --- |
| `packages/shared` | Reglas de negocio, catálogo de deportes y esquemas de validación (Zod). Única fuente de verdad para API, web y móvil. |
| `packages/db` | Migraciones SQL (PostgreSQL + PostGIS), datos sintéticos de desarrollo y el script que las aplica. |
| `apps/api` | API NestJS (Cloud Run). Mapa, detalle, crear, unirse y bajarse de un grupo. |
| `apps/web` | Next.js: buscador + mapa + lista, y página pública `/g/{id}` con vista previa para WhatsApp. |
| `apps/mobile` | Expo (iOS y Android): buscador, mapa con tu ubicación y detalle. |
| `infra/terraform` | GCP por entorno (dev, staging, prod): VPC, Cloud SQL privado, Cloud Run, Secret Manager, Artifact Registry, acceso de CI sin llaves. |
| `.github/workflows` | CI (pruebas contra PostGIS real, build web, tipos móvil, Terraform) y despliegue. |

## Correr en tu máquina

Requisitos: Node 22, pnpm 10 (`corepack enable`), Docker.

```bash
pnpm install
cp .env.example .env            # nunca subas .env
pnpm db:up                      # PostGIS en Docker, solo en 127.0.0.1
DATABASE_URL=postgres://juguemos:juguemos@localhost:5432/juguemos pnpm db:seed
pnpm --filter @juguemos/shared build

# API (en desarrollo acepta el header x-dev-user-id: dev-carlos, dev-lucia, dev-diego, dev-andrea)
cd apps/api && pnpm build && DATABASE_URL=... DEV_AUTH=true pnpm start

# Web: http://localhost:3000 (sin llave de Google Maps muestra solo la lista)
cd apps/web && pnpm dev

# Móvil: abre con Expo Go o un emulador
cd apps/mobile && npx expo install --fix && pnpm dev
```

## Pruebas

```bash
pnpm --filter @juguemos/shared test     # 23 pruebas de reglas de negocio
pnpm --filter @juguemos/api test        # 8 pruebas de punta a punta contra PostGIS (incluye la carrera por el último cupo)
```

## Primer despliegue en GCP (cuenta personal)

1. Crea un proyecto de GCP por entorno (por ejemplo `juguemos-dev`) y un bucket para el estado de Terraform.
2. `cd infra/terraform/envs/dev && cp terraform.tfvars.example terraform.tfvars` y complétalo.
3. `terraform init -backend-config="bucket=TU-BUCKET" && terraform apply`. Levanta todo con una imagen de marcador.
4. En GitHub, crea el environment `staging` (y `prod` con aprobación obligatoria) con estas variables: `GCP_PROJECT_ID`, `WIF_PROVIDER` y `DEPLOYER_SA` (salidas de Terraform), `GOOGLE_MAPS_BROWSER_KEY` (restringida por dominio) y `GOOGLE_MAP_ID`.
5. Cada push a `main` corre migraciones y despliega a staging. Producción se despliega a mano desde Actions.

Activa Firebase Authentication (proveedor de teléfono) y App Check en el mismo proyecto.

## Qué está hecho (Sprint 0 + parte del 1)

- CU-05, CU-06 y CU-07 completos en API y web; en móvil, mapa, búsqueda y detalle.
- CU-08, CU-10 (con lista de espera) y CU-12 en la API, con sus reglas probadas.
- Pendiente: registro y verificación (sprint 2), notificaciones y procesos automáticos (sprint 3), check-in, reseñas y moderación (sprints 4 y 5).

## Seguridad

- Sin credenciales en el repositorio: la base vive en Secret Manager, Cloud Run usa su cuenta de servicio y CI entra por Workload Identity Federation.
- `DEV_AUTH` solo existe para desarrollo; la API se niega a arrancar si está activo en producción.
- La base no tiene IP pública. Los datos de desarrollo son sintéticos.

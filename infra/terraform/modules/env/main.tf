# Un entorno completo de Juguemos (dev, staging o prod) en su propio proyecto de GCP.
# Sin llaves en archivos: Cloud Run usa su cuenta de servicio y CI entra por Workload Identity Federation.

terraform {
  required_version = ">= 1.6"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
}

locals {
  name = "juguemos-${var.env}"
  services = [
    "run.googleapis.com", "sqladmin.googleapis.com", "secretmanager.googleapis.com",
    "artifactregistry.googleapis.com", "compute.googleapis.com", "servicenetworking.googleapis.com",
    "iam.googleapis.com", "iamcredentials.googleapis.com", "sts.googleapis.com",
    "firebase.googleapis.com", "identitytoolkit.googleapis.com", "firebaseappcheck.googleapis.com",
    "cloudscheduler.googleapis.com", "pubsub.googleapis.com", "vision.googleapis.com",
    "apikeys.googleapis.com", "maps-backend.googleapis.com",
  ]
}

resource "google_project_service" "apis" {
  for_each           = toset(local.services)
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

# ---------- Red privada: la base no tiene IP pública (RNF-05) ----------
resource "google_compute_network" "vpc" {
  project                 = var.project_id
  name                    = local.name
  auto_create_subnetworks = false
  depends_on              = [google_project_service.apis]
}

resource "google_compute_subnetwork" "run" {
  project       = var.project_id
  name          = "${local.name}-run"
  region        = var.region
  network       = google_compute_network.vpc.id
  ip_cidr_range = "10.10.0.0/24"
}

resource "google_compute_global_address" "sql_range" {
  project       = var.project_id
  name          = "${local.name}-sql-range"
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  prefix_length = 20
  network       = google_compute_network.vpc.id
}

resource "google_service_networking_connection" "sql" {
  network                 = google_compute_network.vpc.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.sql_range.name]
}

# ---------- Base de datos: Cloud SQL PostgreSQL 16 (+ PostGIS por migración) ----------
resource "google_sql_database_instance" "db" {
  project             = var.project_id
  name                = local.name
  region              = var.region
  database_version    = "POSTGRES_16"
  deletion_protection = var.env == "prod"
  depends_on          = [google_service_networking_connection.sql]

  settings {
    edition           = "ENTERPRISE" # Enterprise Plus no permite máquinas chicas y es mucho más cara
    tier              = var.db_tier
    availability_type = var.env == "prod" ? "REGIONAL" : "ZONAL"
    disk_autoresize   = true
    ip_configuration {
      ipv4_enabled    = false
      private_network = google_compute_network.vpc.id
      ssl_mode        = "ENCRYPTED_ONLY"
    }
    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = var.env == "prod"
    }
    insights_config { query_insights_enabled = true }
    maintenance_window {
      day  = 2 # martes
      hour = 9 # 4 am Lima: fuera del horario de 6 pm a 11 pm (RNF-03)
    }
  }
}

resource "google_sql_database" "app" {
  project  = var.project_id
  instance = google_sql_database_instance.db.name
  name     = "juguemos"
}

resource "random_password" "db" {
  length  = 32
  special = false
}

resource "google_sql_user" "app" {
  project  = var.project_id
  instance = google_sql_database_instance.db.name
  name     = "juguemos_app"
  password = random_password.db.result
}

# La cadena de conexión vive solo en Secret Manager (RNF-05).
resource "google_secret_manager_secret" "database_url" {
  project   = var.project_id
  secret_id = "database-url"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "database_url" {
  secret      = google_secret_manager_secret.database_url.id
  secret_data = "postgres://${google_sql_user.app.name}:${random_password.db.result}@${google_sql_database_instance.db.private_ip_address}:5432/${google_sql_database.app.name}?uselibpqcompat=true&sslmode=require"
}

# ---------- Imágenes ----------
resource "google_artifact_registry_repository" "images" {
  project       = var.project_id
  location      = var.region
  repository_id = "juguemos"
  format        = "DOCKER"
  cleanup_policies {
    id     = "keep-last-20"
    action = "KEEP"
    most_recent_versions { keep_count = 20 }
  }
  depends_on = [google_project_service.apis]
}

# ---------- API en Cloud Run ----------
resource "google_service_account" "api" {
  project      = var.project_id
  account_id   = "juguemos-api"
  display_name = "Juguemos API (Cloud Run)"
  depends_on   = [google_project_service.apis]
}

resource "google_secret_manager_secret_iam_member" "api_db" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.database_url.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api.email}"
}

resource "google_project_iam_member" "api_roles" {
  for_each = toset(["roles/cloudsql.client", "roles/firebaseauth.viewer", "roles/logging.logWriter"])
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.api.email}"
}

resource "google_cloud_run_v2_service" "api" {
  project             = var.project_id
  name                = "juguemos-api"
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = var.env == "prod"

  # Público sin dar permisos a "allUsers" (lo exige la política de la organización).
  # La seguridad real está en la API: token de Firebase + App Check en cada petición.
  invoker_iam_disabled = true

  template {
    service_account = google_service_account.api.email
    scaling {
      min_instance_count = var.env == "prod" ? 1 : 0
      max_instance_count = var.api_max_instances
    }
    vpc_access {
      egress = "PRIVATE_RANGES_ONLY"
      network_interfaces {
        network    = google_compute_network.vpc.id
        subnetwork = google_compute_subnetwork.run.id
      }
    }
    containers {
      # CI reemplaza la imagen en cada despliegue; Terraform no la pisa (lifecycle abajo).
      image = var.api_image
      ports { container_port = 8080 }
      resources {
        limits = { cpu = "1", memory = "512Mi" }
      }
      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "FIREBASE_PROJECT_ID"
        value = var.project_id
      }
      env {
        name  = "CORS_ORIGINS"
        value = join(",", var.web_origins)
      }
      env {
        name = "DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.database_url.secret_id
            version = "latest"
          }
        }
      }
      startup_probe {
        http_get { path = "/health" }
      }
    }
  }
  lifecycle {
    ignore_changes = [template[0].containers[0].image, client, client_version, scaling]
  }
  depends_on = [
    google_secret_manager_secret_iam_member.api_db,
    google_secret_manager_secret_version.database_url,
  ]
}

# ---------- Web (Next.js) en Cloud Run ----------
resource "google_service_account" "web" {
  project      = var.project_id
  account_id   = "juguemos-web"
  display_name = "Juguemos Web (Cloud Run)"
  depends_on   = [google_project_service.apis]
}

resource "google_cloud_run_v2_service" "web" {
  project             = var.project_id
  name                = "juguemos-web"
  location            = var.region
  deletion_protection = var.env == "prod"

  # Público sin "allUsers", igual que la API.
  invoker_iam_disabled = true

  template {
    service_account = google_service_account.web.email
    scaling {
      min_instance_count = 0
      max_instance_count = 10
    }
    containers {
      image = var.web_image
      ports { container_port = 3000 }
      env {
        name  = "NEXT_PUBLIC_API_URL"
        value = google_cloud_run_v2_service.api.uri
      }
    }
  }
  lifecycle {
    ignore_changes = [template[0].containers[0].image, client, client_version, scaling]
  }
}

# ---------- CI/CD sin llaves: GitHub Actions → Workload Identity Federation ----------
resource "google_iam_workload_identity_pool" "ci" {
  project                   = var.project_id
  workload_identity_pool_id = "github"
  display_name              = "GitHub Actions"
  depends_on                = [google_project_service.apis]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.ci.workload_identity_pool_id
  workload_identity_pool_provider_id = "github"
  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
    "attribute.ref"        = "assertion.ref"
  }
  # Solo tu repositorio puede autenticarse.
  attribute_condition = "assertion.repository == '${var.github_repository}'"
  oidc { issuer_uri = "https://token.actions.githubusercontent.com" }
}

resource "google_service_account" "deployer" {
  project      = var.project_id
  account_id   = "juguemos-deployer"
  display_name = "Despliegues desde CI"
  depends_on   = [google_project_service.apis]
}

resource "google_service_account_iam_member" "deployer_wif" {
  service_account_id = google_service_account.deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.ci.name}/attribute.repository/${var.github_repository}"
}

resource "google_project_iam_member" "deployer_roles" {
  for_each = toset(["roles/run.developer", "roles/artifactregistry.writer"])
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.deployer.email}"
}

# El deployer puede desplegar servicios que corren como las cuentas de la API y la web.
resource "google_service_account_iam_member" "deployer_act_as" {
  for_each           = { api = google_service_account.api.name, web = google_service_account.web.name }
  service_account_id = each.value
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

# ---------- Llave de Google Maps para el navegador ----------
# Va dentro del JavaScript (es pública), así que se protege con restricciones:
# solo desde nuestros dominios y solo para Maps JavaScript API.
resource "google_apikeys_key" "maps_browser" {
  project      = var.project_id
  name         = "${local.name}-maps"
  display_name = "Maps navegador (${var.env})"

  restrictions {
    api_targets {
      service = "maps-backend.googleapis.com"
    }
    browser_key_restrictions {
      allowed_referrers = concat(
        [for origin in var.web_origins : "${origin}/*"],
        var.env == "dev" ? ["http://localhost:3000/*"] : [],
      )
    }
  }

  depends_on = [google_project_service.apis]
}

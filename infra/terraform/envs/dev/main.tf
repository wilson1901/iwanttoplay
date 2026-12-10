# Entorno dev. Estado remoto en un bucket de GCS de tu cuenta personal (créalo una vez a mano).
terraform {
  backend "gcs" {
    prefix = "juguemos/dev"
    # bucket se pasa al inicializar: terraform init -backend-config="bucket=TU-BUCKET-TFSTATE"
  }
}

provider "google" {
  project = var.project_id
  region  = "southamerica-west1"
}

variable "project_id" { type = string }
variable "github_repository" { type = string }
variable "web_origins" { type = list(string) }

module "env" {
  source            = "../../modules/env"
  env               = "dev"
  project_id        = var.project_id
  github_repository = var.github_repository
  web_origins       = var.web_origins
  db_tier           = "db-f1-micro" # la más barata; suficiente para desarrollo
}

output "api_url" { value = module.env.api_url }
output "web_url" { value = module.env.web_url }
output "workload_identity_provider" { value = module.env.workload_identity_provider }
output "deployer_service_account" { value = module.env.deployer_service_account }
output "maps_browser_key" {
  value     = module.env.maps_browser_key
  sensitive = true
}

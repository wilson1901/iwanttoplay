# Entorno prod. Estado remoto en un bucket de GCS de tu cuenta personal (créalo una vez a mano).
terraform {
  backend "gcs" {
    prefix = "juguemos/prod"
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
  env               = "prod"
  project_id        = var.project_id
  github_repository = var.github_repository
  web_origins       = var.web_origins
  db_tier           = "db-custom-1-3840"
  api_max_instances = 20
}

output "api_url" { value = module.env.api_url }
output "web_url" { value = module.env.web_url }
output "workload_identity_provider" { value = module.env.workload_identity_provider }
output "deployer_service_account" { value = module.env.deployer_service_account }

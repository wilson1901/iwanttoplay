variable "project_id" {
  type        = string
  description = "Proyecto de GCP de este entorno (uno por entorno, en tu cuenta personal)"
}

variable "env" {
  type = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.env)
    error_message = "env debe ser dev, staging o prod"
  }
}

variable "region" {
  type    = string
  default = "southamerica-west1" # Santiago: la región de GCP más cercana a Lima
}

variable "db_tier" {
  type    = string
  default = "db-g1-small"
}

variable "api_max_instances" {
  type    = number
  default = 5
}

# Imagen inicial de marcador: el primer `terraform apply` levanta los servicios
# y luego CI despliega las imágenes reales (Terraform ignora ese cambio).
variable "api_image" {
  type    = string
  default = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "web_image" {
  type    = string
  default = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "web_origins" {
  type        = list(string)
  description = "Orígenes permitidos por CORS en la API"
}

variable "github_repository" {
  type        = string
  description = "owner/repo del repositorio personal que puede desplegar"
}

output "api_url" {
  value = google_cloud_run_v2_service.api.uri
}

output "web_url" {
  value = google_cloud_run_v2_service.web.uri
}

output "deployer_service_account" {
  value = google_service_account.deployer.email
}

output "workload_identity_provider" {
  value = google_iam_workload_identity_pool_provider.github.name
}

output "db_instance" {
  value = google_sql_database_instance.db.connection_name
}

output "maps_browser_key" {
  value     = google_apikeys_key.maps_browser.key_string
  sensitive = true
}

terraform {
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.30"
    }
  }
}

# 認証は環境変数 CLOUDFLARE_API_TOKEN で渡す
provider "cloudflare" {}

variable "account_id" {
  description = "Cloudflare のアカウント ID（terraform.tfvars に書く）"
  type        = string
}

resource "cloudflare_d1_database" "scheduling" {
  account_id = var.account_id
  name       = "scheduling"

  # 省略すると plan に毎回差分が出る（cloudflare/terraform-provider-cloudflare#7522）
  read_replication = { mode = "disabled" }

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_workers_script" "scheduling" {
  account_id         = var.account_id
  script_name        = "scheduling"
  main_module        = "index.js"
  content_file       = "${path.module}/src/index.js"
  content_sha256     = filesha256("${path.module}/src/index.js")
  compatibility_date = "2026-12-24"

  # 一致するファイルがないパス（/api/ など）は Worker が処理する
  assets = {
    directory = "${path.module}/public"
  }

  bindings = [{
    type        = "d1"
    name        = "DB"
    database_id = cloudflare_d1_database.scheduling.id
  }]
}

resource "cloudflare_workers_script_subdomain" "scheduling" {
  account_id       = var.account_id
  script_name      = cloudflare_workers_script.scheduling.script_name
  enabled          = true
  previews_enabled = false
}

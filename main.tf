terraform {
  # state は Cloudflare R2 に置く。接続先とキーは環境変数で渡す
  # （AWS_ENDPOINT_URL_S3、AWS_ACCESS_KEY_ID、AWS_SECRET_ACCESS_KEY）
  backend "s3" {
    bucket       = "scheduling-tfstate"
    key          = "terraform.tfstate"
    region       = "auto"
    use_lockfile = true

    # R2 は AWS ではないので、AWS 専用の確認を省く
    use_path_style              = true
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
  }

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
  description = "Cloudflare のアカウント ID（手元では terraform.tfvars、GitHub Actions では環境変数で渡す）"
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

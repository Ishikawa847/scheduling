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

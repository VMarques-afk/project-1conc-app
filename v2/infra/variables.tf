variable "region" {
  type    = string
  default = "sa-east-1"
}

variable "certificate_arn" {
  description = "Certificado do AWS Certificate Manager para o domínio da API, já validado e na mesma região."
  type        = string
}

variable "alert_email" {
  description = "E-mail que recebe os alarmes."
  type        = string
}

variable "github_repository" {
  description = "Repositório autorizado a publicar versões, no formato dono/nome."
  type        = string
}

variable "github_oidc_provider_arn" {
  description = "Preencha só se a conta AWS já tiver o provedor OIDC do GitHub. Vazio = criar."
  type        = string
  default     = ""
}

variable "instance_type" {
  type    = string
  default = "t4g.medium"
}

variable "instance_count" {
  description = "1 = mais barato, com alguns minutos fora do ar se a máquina falhar. 2 = continua no ar. 0 = só na criação, antes da primeira publicação."
  type        = number
  default     = 1

  validation {
    condition     = contains([0, 1, 2], var.instance_count)
    error_message = "Use 0, 1 ou 2."
  }
}

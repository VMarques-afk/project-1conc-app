output "api_dns_target" {
  description = "Aponte o domínio da API (CNAME) para este endereço."
  value       = aws_lb.main.dns_name
}

output "deploy_role_arn" {
  description = "Valor da variável AWS_DEPLOY_ROLE_ARN no GitHub."
  value       = aws_iam_role.deploy.arn
}

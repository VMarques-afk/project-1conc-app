#!/bin/bash
# Roda uma vez, quando a máquina nasce. Trocar de versão = trocar de máquina.
set -euo pipefail
export AWS_DEFAULT_REGION="${region}"

dnf install -y docker jq
systemctl enable --now docker

tag=$(aws ssm get-parameter --name "${tag_param}" --query Parameter.Value --output text)
aws ecr get-login-password | docker login --username AWS --password-stdin "${registry}"
docker pull "${image}:$tag"

# Os segredos vão do Parameter Store direto para o contêiner, sem passar pelo disco
# da máquina em texto nem aparecer na linha de comando.
env_args=()
while read -r item; do
  name=$(jq -r '.Name | split("/") | last' <<<"$item")
  export "$name=$(jq -r .Value <<<"$item")"
  env_args+=(-e "$name")
done < <(aws ssm get-parameters-by-path --path "${env_path}" --with-decryption --output json | jq -c '.Parameters[]')

docker run --rm "$${env_args[@]}" "${image}:$tag" bin/one_conc eval OneConc.Release.migrate

docker run -d --name api --restart always --stop-timeout 60 \
  -p "${port}:${port}" -e PORT="${port}" "$${env_args[@]}" \
  --log-driver awslogs --log-opt awslogs-group="${log_group}" --log-opt mode=non-blocking \
  "${image}:$tag"

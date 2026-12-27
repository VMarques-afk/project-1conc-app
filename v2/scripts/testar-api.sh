#!/usr/bin/env bash
# Roda formatação, compilação e testes da API num contêiner (não precisa de Elixir instalado).
# Uso, na raiz do repositório: bash v2/scripts/testar-api.sh [arquivo de teste]
# Rode um por vez: todos usam o mesmo banco de testes.
set -euo pipefail
export MSYS_NO_PATHCONV=1
api="$(cd "$(dirname "$0")/../api" && (pwd -W 2>/dev/null || pwd))"

# O roteiro vai como argumento: pela entrada padrão, o mix consumiria o resto dele
# e o script terminaria "com sucesso" sem testar nada.
roteiro=$(cat <<'DENTRO'
set -euo pipefail
mkdir -p /c/app && cd /c/app
rm -rf lib test config priv
tar -C /src --exclude=_build --exclude=deps -cf - . | tar -xf -
# O Git do Windows grava CRLF na pasta de trabalho; no repositório é LF.
find lib test config priv mix.exs .formatter.exs -type f \( -name "*.ex" -o -name "*.exs" \) -exec sed -i "s/\r$//" {} +
mix local.hex --force --if-missing > /dev/null
mix local.rebar --force --if-missing > /dev/null
mix deps.get --check-locked > /dev/null
mix format --check-formatted
mix compile --warnings-as-errors
mix test "$@"
DENTRO
)

docker run --rm --network "${REDE:-v2_default}" \
  -v v2_test_cache:/c -v "$api:/src:ro" \
  -e MIX_ENV=test -e HEX_HOME=/c/hex -e MIX_HOME=/c/mix \
  -e TEST_DATABASE_URL=ecto://postgres:postgres@db:5432/one_conc_test \
  elixir:1.18-otp-27 bash -c "$roteiro" testar-api "$@"

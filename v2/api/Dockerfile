FROM elixir:1.18-otp-27 AS build
WORKDIR /app
ENV MIX_ENV=prod
RUN mix local.hex --force && mix local.rebar --force
COPY mix.exs mix.lock ./
RUN mix deps.get --only prod --check-locked
COPY config/config.exs config/prod.exs config/
RUN mix deps.compile
COPY priv priv
COPY lib lib
RUN mix compile --warnings-as-errors
COPY config/runtime.exs config/
RUN mix release

# Mesma versão do Debian e do Erlang da etapa de build, sem as ferramentas de compilação.
FROM elixir:1.18-otp-27-slim
ENV LANG=C.UTF-8
WORKDIR /app
COPY --from=build --chown=nobody:root /app/_build/prod/rel/one_conc ./
USER nobody
EXPOSE 4000
CMD ["bin/one_conc", "start"]

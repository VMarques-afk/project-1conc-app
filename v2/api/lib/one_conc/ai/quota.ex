defmodule OneConc.AI.Quota do
  @moduledoc "Limite diário de uso da IA por aluno, contado de forma atômica no banco."
  alias OneConc.Repo

  def consume(user_id, kind) do
    limit = :one_conc |> Application.fetch_env!(:ai_daily_limits) |> Map.fetch!(kind)

    # O `where` impede passar do limite mesmo com requisições simultâneas.
    %{num_rows: rows} =
      Repo.query!(
        """
        insert into ai_usage (user_id, day, kind, used) values ($1, $2, $3, 1)
        on conflict (user_id, day, kind) do update set used = ai_usage.used + 1
        where ai_usage.used < $4
        """,
        [Ecto.UUID.dump!(user_id), Date.utc_today(), to_string(kind), limit]
      )

    if rows == 1, do: :ok, else: {:error, :quota_exceeded}
  end
end

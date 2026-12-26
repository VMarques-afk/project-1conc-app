export function ApiErrorNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
    >
      <span>{message}</span>
      <button type="button" onClick={onRetry} className="font-semibold underline">
        Tentar novamente
      </button>
    </div>
  );
}

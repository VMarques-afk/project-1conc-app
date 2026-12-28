import { useEffect, useRef } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { LiveJournalItem, StudyArea } from '../../types/mvp.ts';
import { NewsPicture } from './NewsPicture.tsx';
import { fullDate, sectionLabel } from './format.ts';

interface Props {
  item: LiveJournalItem;
  area: StudyArea;
  onClose: () => void;
}

/** Janela de leitura. O `dialog` nativo já prende o foco e fecha com Esc. */
export function NewsReader({ item, area, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="titulo-da-noticia"
      onClose={onClose}
      onClick={(event) => event.target === ref.current && ref.current?.close()}
      className="m-auto max-h-[88vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-0 text-[var(--ink-primary)] shadow-2xl backdrop:bg-black/50"
    >
      <div className="relative">
        <NewsPicture item={item} area={area} className="aspect-[2/1]" />
        <button
          type="button"
          onClick={() => ref.current?.close()}
          aria-label="Fechar"
          className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-4 p-5 sm:p-7">
        <p className="text-xs text-[var(--ink-muted)]">
          <strong className="text-[var(--accent-ink)]">{sectionLabel(item)}</strong>
          {item.source && ` • ${item.source}`} • {item.kind === 'edital' && 'cadastrado em '}
          {fullDate(item.publishedAtMs)}
        </p>
        <h2 id="titulo-da-noticia" className="font-editorial text-2xl leading-tight sm:text-3xl">
          {item.title}
        </h2>
        <p className="font-medium leading-relaxed text-[var(--ink-primary)]">{item.summary}</p>
        {item.paragraphs.map((paragraph) => (
          <p key={paragraph} className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            {paragraph}
          </p>
        ))}

        {item.previousRule && (
          <div className="rounded-2xl bg-[var(--surface-subtle)] p-4 text-sm">
            <p className="font-semibold text-[var(--ink-muted)]">Como era antes</p>
            <p className="mt-1 text-[var(--ink-secondary)]">{item.previousRule}</p>
          </div>
        )}
        {item.newRule && (
          <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 text-sm">
            <p className="font-semibold text-[var(--accent-ink)]">
              {item.kind === 'edital' ? 'Situação do edital' : 'O que vale agora'}
            </p>
            <p className="mt-1">{item.newRule}</p>
          </div>
        )}

        {item.officialUrl && (
          <a
            href={item.officialUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            {item.source ? `Ler tudo na ${item.source}` : 'Abrir a fonte oficial'}
            <ExternalLink className="h-4 w-4" />
          </a>
        )}
      </div>
    </dialog>
  );
}

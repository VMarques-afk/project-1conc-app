import { useState } from 'react';
import type { LiveJournalItem, StudyArea } from '../../types/mvp.ts';
import { NewsArt } from './NewsArt.tsx';

interface Props {
  item: LiveJournalItem;
  area: StudyArea;
  className?: string;
}

/** Foto oficial com o crédito, ou um desenho quando não há foto liberada (ou ela não abre). */
export function NewsPicture({ item, area, className = '' }: Props) {
  const [failed, setFailed] = useState(false);
  const photo = failed ? null : item.imageUrl;

  return (
    <div className={`relative overflow-hidden bg-[var(--surface-subtle)] ${className}`}>
      {photo ? (
        <>
          <img
            src={photo}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
          <span className="absolute bottom-0 right-0 max-w-full truncate rounded-tl-lg bg-black/65 px-2 py-0.5 text-[11px] text-white">
            Foto: {item.imageCredit}
          </span>
        </>
      ) : (
        <NewsArt item={item} area={area} />
      )}
    </div>
  );
}

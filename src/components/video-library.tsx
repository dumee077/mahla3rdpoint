import { useEffect, useRef, useState } from 'react';
import { channelUrl, videos } from '@/content/videos';
import type { Dictionary } from '@/content/en';

export function VideoLibrary({ locale, d }: { locale: string; d: Dictionary }) {
  const t = d.x.video;
  // In Persian the original title is the title; elsewhere it sits under the translated one.
  const name = (i: number) => (locale === 'fa' ? videos[i].title : t.items[i]?.title || videos[i].englishTitle);
  const [selected, setSelected] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (selected === null) return;
    const modal = dialog.current;
    const previous = document.body.style.overflow;
    modal?.showModal(); document.body.style.overflow = 'hidden';
    return () => { modal?.close(); document.body.style.overflow = previous; opener.current?.focus(); };
  }, [selected]);
  const video = selected === null ? null : videos[selected];
  return <>
    <div className="video-library"><div className="video-library-intro"><span className="eyebrow">{t.selected}</span><p>{t.intro}</p></div><div className="video-grid">{videos.map((item,i) => <article className="video-tile" key={item.id}><button className="video-cover" aria-label={`${t.play}: ${name(i)}`} onClick={event => { opener.current = event.currentTarget; setSelected(i); }}><img src={item.thumbnail} alt="" width="480" height="360" loading="lazy"/><span className="video-play" aria-hidden="true">▷</span><span className="video-language">{t.badge}</span></button><div className="video-tile-copy"><p className="eyebrow">{t.items[i]?.category || item.category}</p><h3>{name(i)}</h3>{locale !== 'fa' && <p className="video-original-title" dir="rtl" lang="fa">{item.title}</p>}<a href={`https://www.youtube.com/watch?v=${item.id}`} target="_blank" rel="noopener noreferrer">{t.watch} <span aria-hidden="true">↗</span></a></div></article>)}</div><a className="pill glass video-all" href={channelUrl} target="_blank" rel="noopener noreferrer">{t.all} <span aria-hidden="true">↗</span></a></div>
    <dialog ref={dialog} className="video-dialog" aria-labelledby="video-dialog-title" onCancel={() => setSelected(null)} onClick={event => { if (event.target === event.currentTarget) setSelected(null); }}><div className="video-modal-panel"><div className="video-modal-top"><span className="eyebrow">{t.modal}</span><button autoFocus onClick={() => setSelected(null)} aria-label={t.closeLabel}>{t.close} <span aria-hidden="true">×</span></button></div>{video && <><div className="video-player"><iframe key={video.id} src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`} title={name(selected!)} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen/></div><div className="video-modal-caption"><h2 id="video-dialog-title">{name(selected!)}</h2><a href={`https://www.youtube.com/watch?v=${video.id}`} target="_blank" rel="noopener noreferrer">{t.watch} ↗</a></div></>}</div></dialog>
  </>;
}

import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';

// Slide pictures stacked in a box that scrolls up and down, with a slide counter and a full-screen button.
export function Slides({ slides, title }) {
  const box = useRef(null);
  const track = useRef(null);
  const [at, setAt] = useState(0);
  const now = useRef(0);
  now.current = at;
  // The slide being read is the one across the middle of the box; at the very end, it's the last one.
  const onScroll = () => {
    const el = track.current;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2 && el.scrollTop > 0) { setAt(slides.length - 1); return; }
    const middle = el.scrollTop + el.clientHeight / 2;
    const i = [...el.children].findLastIndex((s) => s.offsetTop <= middle);
    setAt(Math.max(0, i));
  };
  // Stay on the same slide when the size changes (full screen, menu opened, phone turned).
  useEffect(() => {
    const el = track.current;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      const slide = el.children[now.current];
      if (slide) el.scrollTo({ top: slide.offsetTop - el.children[0].offsetTop, behavior: 'instant' });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fullScreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else box.current.requestFullscreen().catch(() => {});
  };

  return (
    <div className="slides" ref={box} role="group" aria-label={title}>
      <div className="slides-track" ref={track} onScroll={onScroll} tabIndex={0} role="region" aria-label={`${title}: scroll to read the slides`}>
        {slides.map((src, i) => <img key={src} src={src} alt={`Slide ${i + 1} of ${slides.length}`} loading={i < 2 ? 'eager' : 'lazy'} draggable={false} />)}
      </div>
      <div className="slides-bar">
        <span className="tnum">{at + 1} / {slides.length}</span>
        <span className="bar" aria-hidden="true"><span style={{ width: `${((at + 1) / slides.length) * 100}%` }} /></span>
        {document.fullscreenEnabled && <button type="button" className="icon-button" onClick={fullScreen} aria-label="Full screen" data-tip="Full screen"><Icon name="expand" size={16} /></button>}
      </div>
    </div>
  );
}

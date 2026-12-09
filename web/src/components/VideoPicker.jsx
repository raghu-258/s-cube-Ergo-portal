import { useEffect, useRef, useState } from 'react';
import { uploadFile } from '../lib/api.js';
import { fmtClock, parseYouTube } from '../lib/format.js';

const THUMB_WIDTH = 480;

// Draws one frame of the video into a small JPEG (base64, no data: prefix). The very first frame is
// often black, so the picture is taken about a second in (or 10% in, for very short clips).
function captureThumb(v) {
  return new Promise((resolve) => {
    const at = Math.min(1, v.duration * 0.1);
    const done = (val) => { v.removeEventListener('seeked', onSeeked); resolve(val); };
    const onSeeked = () => {
      try {
        const w = THUMB_WIDTH, h = Math.round((THUMB_WIDTH * (v.videoHeight || 9)) / (v.videoWidth || 16));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(v, 0, 0, w, h);
        done(canvas.toDataURL('image/jpeg', 0.78).split(',')[1] || null);
      } catch {
        done(null);
      }
    };
    v.addEventListener('seeked', onSeeked);
    setTimeout(() => done(null), 8000);
    v.currentTime = at;
  });
}

// The chosen video file: { file, duration, thumb, info }. Reads the length and takes the thumbnail.
export function useVideoFile(onTitle) {
  const [picked, setPicked] = useState(null);
  const urlRef = useRef(null);
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  const choose = (f) => {
    if (!f) return;
    if (!f.type.startsWith('video/')) { setPicked({ file: null, info: `${f.name} isn't a video file. Choose an MP4, WebM or MOV.` }); return; }
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const url = URL.createObjectURL(f);
    urlRef.current = url;
    const sizeMb = (f.size / 1e6).toFixed(1);
    setPicked({ file: f, duration: 0, thumb: null, info: `${f.name} · ${sizeMb} MB · reading the video…` });
    if (onTitle) onTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.playsInline = true;
    v.onloadedmetadata = async () => {
      if (urlRef.current !== url || !isFinite(v.duration)) return;
      const duration = v.duration;
      setPicked({ file: f, duration, thumb: null, info: `✓ ${f.name} · ${fmtClock(duration)} · ${sizeMb} MB` });
      const thumb = await captureThumb(v);
      if (urlRef.current === url) setPicked((p) => (p && p.file === f ? { ...p, thumb } : p));
    };
    v.onerror = () => setPicked({ file: f, duration: 0, thumb: null, info: `${f.name} · couldn't read the length. Enter it below.` });
    v.src = url;
  };
  return [picked, choose];
}

export function VideoDrop({ picked, onChoose, disabled }) {
  const [over, setOver] = useState(false);
  return (
    <>
      <label
        className={`drop${over ? ' over' : ''}`} htmlFor="vp-file"
        onDragEnter={() => setOver(true)} onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); onChoose(e.dataTransfer.files[0]); }}
      >
        <span className="drop-icon">↑</span><strong>Drop a video here or click to choose</strong>
        <span>MP4, WebM or MOV, up to 5 GB. The length and thumbnail are read from the file.</span>
        <input id="vp-file" type="file" accept="video/*" disabled={disabled} onChange={(e) => onChoose(e.target.files[0])} />
      </label>
      {picked && (
        <div className="file-info picked">
          {picked.thumb && <img src={`data:image/jpeg;base64,${picked.thumb}`} alt="Thumbnail" />}
          <span>{picked.info}{picked.file && picked.duration > 0 && !picked.thumb ? ' · making thumbnail…' : ''}</span>
        </div>
      )}
    </>
  );
}

// Checks the video part of a form and returns the lecture to send (without the uploaded file key yet),
// or throws an Error with a message for the person.
export function lectureFromForm({ picked, yt, mins, title, section }) {
  const youtube = !picked?.file && yt.trim() ? parseYouTube(yt) : null;
  if (!picked?.file && yt.trim() && !youtube) throw new Error('That doesn’t look like a YouTube video link. Paste a link like https://youtu.be/kuGjypoJKwk.');
  if (!picked?.file && !youtube) throw new Error('Choose a video file or paste a YouTube link.');
  if (!title.trim()) throw new Error('Add a title for the video.');
  // A length read from the file is exact, so even very short clips are fine. Typed lengths need at least 10 s.
  let secs = picked?.duration ? Math.round(picked.duration) : Math.round(parseFloat(mins) * 60);
  const durationPending = !secs && !!youtube; // read from YouTube the first time it plays
  if (durationPending) secs = 60;
  if (!secs || secs < (picked?.duration ? 1 : 10)) throw new Error('Add the video length in minutes.');
  return { title: title.trim(), section: section.trim(), duration: Math.max(1, secs), durationPending, youtube, thumb: picked?.thumb || null };
}

// Uploads the chosen file (if any) and fills in where it was stored.
export async function uploadPicked(picked, lecture, requestUpload, onProgress) {
  if (!picked?.file) return lecture;
  const target = await requestUpload(picked.file);
  await uploadFile(target, picked.file, onProgress);
  return { ...lecture, videoKey: target.key, fileName: picked.file.name };
}

export function UploadProgress({ progress }) {
  return (
    <div className="upload-progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
      <span className="bar"><span style={{ width: `${Math.round(progress * 100)}%` }} /></span>
      <small className="tnum">Uploading… {Math.round(progress * 100)}%. Keep this window open.</small>
    </div>
  );
}

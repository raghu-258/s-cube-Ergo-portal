// Turns a PowerPoint (.pptx) or PDF file into slide pictures, in the browser of the admin who uploads it.
// Everyone else only downloads JPEGs, so slides look the same on every phone and computer.
// The conversion libraries are large and load only when a file is picked.

export const MAX_SLIDES = 60;
const MAX_FILE_MB = 100;
const WIDTH = 1600; // px
const MAX_BASE64 = 880000; // one slide has to fit in one request (the server accepts 1 MB)

// A slide as base64 JPEG; busy photo slides are squeezed until they fit.
function toJpeg(source) {
  for (const [scale, quality] of [[1, 0.88], [1, 0.75], [0.8, 0.72], [0.6, 0.7]]) {
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(source.width * scale), height: Math.round(source.height * scale) });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
    if (data.length <= MAX_BASE64) return data;
  }
  throw new Error('One of the slides is too detailed to save. Compress its pictures in PowerPoint and try again.');
}

const checkCount = (n) => {
  if (!n) throw new Error('That file has no slides.');
  if (n > MAX_SLIDES) throw new Error(`That file has ${n} slides. Add up to ${MAX_SLIDES}, or split it into parts.`);
};

async function fromPptx(buffer, onProgress) {
  const [{ PptxViewer, RECOMMENDED_ZIP_LIMITS }, { toCanvas }] = await Promise.all([import('@aiden0z/pptx-renderer'), import('html-to-image')]);
  // Drawn off screen; "all: initial" keeps the portal's own text styles out of the slides.
  const host = document.createElement('div');
  host.style.cssText = 'all: initial; position: fixed; left: -20000px; top: 0;';
  host.setAttribute('aria-hidden', 'true');
  const preview = document.createElement('div');
  const stage = document.createElement('div');
  host.append(preview, stage);
  document.body.append(host);
  let viewer;
  try {
    viewer = await PptxViewer.open(buffer, preview, { zipLimits: RECOMMENDED_ZIP_LIMITS, renderMode: 'slide', pdfjs: false });
    const { slideCount, slideWidth, slideHeight } = viewer;
    checkCount(slideCount);
    stage.style.cssText = `background: #fff; height: ${slideHeight}px; overflow: hidden; position: relative; width: ${slideWidth}px;`;
    const slides = [];
    for (let i = 0; i < slideCount; i++) {
      const handle = viewer.renderSlideToContainer(i, stage);
      if (!handle) throw new Error(`Slide ${i + 1} couldn’t be read.`);
      try {
        await handle.ready;
        await Promise.all([...stage.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
        slides.push(toJpeg(await toCanvas(stage, { width: slideWidth, height: slideHeight, pixelRatio: WIDTH / slideWidth, skipFonts: true, backgroundColor: '#fff' })));
      } finally {
        handle.dispose();
        stage.replaceChildren();
      }
      onProgress((i + 1) / slideCount);
    }
    return slides;
  } finally {
    if (viewer) viewer.destroy();
    host.remove();
  }
}

async function fromPdf(buffer, onProgress) {
  const [pdfjs, { default: workerUrl }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  try {
    const pdf = await task.promise;
    checkCount(pdf.numPages);
    const slides = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: WIDTH / page.getViewport({ scale: 1 }).width });
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(viewport.width), height: Math.round(viewport.height) });
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
      slides.push(toJpeg(canvas));
      onProgress(i / pdf.numPages);
    }
    return slides;
  } finally {
    await task.destroy();
  }
}

// Returns the slides in order as base64 JPEGs. onProgress gets 0..1.
export async function fileToSlides(file, onProgress = () => {}) {
  const pdf = /\.pdf$/i.test(file.name);
  if (/\.ppt$/i.test(file.name)) throw new Error('That is an older .ppt file. In PowerPoint choose File → Save As → PowerPoint Presentation (.pptx), then upload that.');
  if (!pdf && !/\.(pptx|ppsx)$/i.test(file.name)) throw new Error('Choose a PowerPoint (.pptx) or PDF file.');
  if (file.size > MAX_FILE_MB * 1024 ** 2) throw new Error(`Choose a file smaller than ${MAX_FILE_MB} MB.`);
  const buffer = await file.arrayBuffer();
  try {
    return await (pdf ? fromPdf : fromPptx)(buffer, onProgress);
  } catch (e) {
    if (/slide/i.test(e.message)) throw e;
    console.error(e);
    throw new Error(pdf ? 'That PDF couldn’t be read. If it has a password, remove it and try again.'
      : 'That PowerPoint file couldn’t be read. If it has a password, remove it, or save it as a PDF and upload that.');
  }
}

// 给贴纸加一圈白色"贴纸边"和一点投影，让它在彩色地貌上也清楚。
// 每张图只生成一次，存成一张普通图片：浏览器显存紧张时会清空画布，图片不会。
// 白边版还没准备好时先画原图，所以贴纸永远不会消失。
const cache = new WeakMap();
const maxEdge = 256;
let notify = () => {};

// Called once by the page so finished outlines trigger a repaint.
export function onStickerReady(callback) { notify = callback; }

function canvas(w, h) {
  const node = document.createElement('canvas');
  node.width = w; node.height = h;
  // CPU-backed: never dropped when the GPU is short of memory.
  return [node, node.getContext('2d', { willReadFrequently: true })];
}

export function outlinedSticker(image) {
  if (!image?.naturalWidth) return null;
  const known = cache.get(image);
  if (known) return known.ready ? known : null;
  const entry = { ready: false };
  cache.set(image, entry);
  // A reloaded page gets images from the browser cache before they are decoded;
  // drawing those gives an empty picture. Decode first, then build the outline.
  // Decode straight from the file's bytes; fall back to the page's image.
  const decoded = typeof createImageBitmap === 'function'
    ? fetch(image.currentSrc || image.src).then(r => r.blob()).then(blob => createImageBitmap(blob))
        .catch(() => createImageBitmap(image)).catch(() => image)
    : Promise.resolve(image);
  decoded.then(source => build(entry, image, source)).catch(() => {});
  return null;
}

function build(entry, image, source) {
  const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
  const w = Math.max(1, Math.round(image.naturalWidth * scale));
  const h = Math.max(1, Math.round(image.naturalHeight * scale));
  const border = Math.max(2, Math.round(Math.max(w, h) * .035));
  const pad = border * 2;
  const [silhouette, s] = canvas(w, h);
  s.drawImage(source, 0, 0, w, h);
  // Never swap a sticker for an empty picture: keep the plain one instead.
  if (!hasInk(s, w, h)) { silhouette.width = 0; source.close?.(); return; }
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = '#ffffff';
  s.fillRect(0, 0, w, h);
  const [ring, r] = canvas(w + pad * 2, h + pad * 2);
  for (let i = 0; i < 16; i++) {
    const angle = i / 16 * Math.PI * 2;
    r.drawImage(silhouette, pad + Math.cos(angle) * border, pad + Math.sin(angle) * border);
  }
  r.drawImage(silhouette, pad, pad);
  const [out, o] = canvas(ring.width, ring.height);
  o.shadowColor = 'rgba(40, 38, 30, .22)';
  o.shadowBlur = border;
  o.shadowOffsetY = border * .4;
  o.drawImage(ring, 0, 0);
  o.shadowColor = 'transparent';
  o.drawImage(source, pad, pad, w, h);
  silhouette.width = ring.width = 0;
  source.close?.();
  if (!hasInk(o, out.width, out.height)) return;
  out.toBlob(blob => {
    if (!blob) return;
    const finished = new Image();
    finished.onload = () => {
      entry.image = finished;
      entry.ready = true;
      notify();
    };
    finished.src = URL.createObjectURL(blob);
  }, 'image/png');
}

// True when the canvas holds any visible pixels.
function hasInk(context, w, h) {
  try {
    const data = context.getImageData(0, 0, w, h).data;
    for (let i = 3; i < data.length; i += 16) if (data[i] > 8) return true;
    return false;
  } catch {
    return false;
  }
}

// Draw `image` centred at x,y inside the same w×h box it had without a border,
// so stickers take no more room than before and neighbours stay visible.
export function drawOutlined(ctx, image, x, y, w, h) {
  const sticker = outlinedSticker(image);
  ctx.drawImage(sticker ? sticker.image : image, x - w / 2, y - h / 2, w, h);
}

// Her own background photo, repainted in the colors of the look she picked. Everything happens on the phone.
const LONG_SIDE = 1600;

async function decode(blob) {
  const url = URL.createObjectURL(blob), img = new Image();
  try {
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

const jpeg = (canvas, quality) => new Promise((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error("No picture"))), "image/jpeg", quality));

function draw(img, longSide) {
  const scale = Math.min(1, longSide / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  canvas.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// A small copy is all that's kept. Redrawing it also drops hidden details such as where it was taken.
export async function shrinkPhoto(file) {
  const small = await jpeg(draw(await decode(file), LONG_SIDE), 0.85);
  return { id: Date.now(), bytes: await small.arrayBuffer() };
}

export const luminance = rgb => {
  const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const mix = (a, b, share) => a.map((v, i) => v + (b[i] - v) * share);

// The strongest color, on the way from the page color to the look's own color, that text can still be read on.
export function strongest(page, toward, text, need) {
  let share = 1;
  while (share > 0 && contrast(mix(page, toward, share), text) < need) share -= 0.02;
  return mix(page, toward, Math.max(0, share));
}

// Every shade of gray becomes a shade between two colors of the look. Text stays readable on all of them.
export async function tintPhoto(photo, { page, toward, text, light, clear }) {
  const canvas = draw(await decode(new Blob([photo.bytes], { type: "image/jpeg" })), LONG_SIDE);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height), px = image.data;
  const gray = i => (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
  const counts = new Array(256).fill(0);
  for (let i = 0; i < px.length; i += 4) counts[gray(i)]++;
  // Pale or dark photos are stretched first, so they don't turn into one flat color.
  const edge = share => { let left = px.length / 4 * share, v = 0; while (v < 255 && (left -= counts[v]) > 0) v++; return v; };
  const low = edge(0.02), high = Math.max(low + 1, edge(0.98));
  const strong = mix(page, strongest(page, toward, text, 5), clear ? 1 : 0.5);
  const table = Array.from({ length: 256 }, (_, v) => {
    const t = Math.min(1, Math.max(0, (v - low) / (high - low)));
    return light ? mix(strong, page, t) : mix(page, strong, t);
  });
  for (let i = 0; i < px.length; i += 4) [px[i], px[i + 1], px[i + 2]] = table[gray(i)];
  ctx.putImageData(image, 0, 0);
  return jpeg(canvas, 0.9);
}

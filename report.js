// Makes the doctor summary PDF on the phone itself; no internet needed. Pages are drawn as pictures so any language in a
// note comes out right. One canvas is reused for every page, because iPhones limit how much picture memory a page may use.
const W = 612, H = 792, M = 42, SCALE = 2.2;
const FONT = '-apple-system, "Segoe UI", Helvetica, Arial, sans-serif';

function wrap(ctx, text, width) {
  const lines = [];
  for (const paragraph of String(text).split("\n")) {
    let line = "";
    // Keep words whole; break anywhere only for text without spaces, such as Chinese or a very long word.
    for (const piece of paragraph.match(/\s*\S+/gu) || [""]) {
      if (ctx.measureText(line + piece).width <= width) { line += piece; continue; }
      if (line) lines.push(line);
      line = "";
      for (const ch of piece.trimStart()) {
        if (line && ctx.measureText(line + ch).width > width) { lines.push(line); line = ""; }
        line += ch;
      }
    }
    lines.push(line);
  }
  return lines;
}

const canvas = document.createElement("canvas");

// Run once to count the pages, then again to draw them with "Page 1 of 3" at the bottom.
export function drawSummary(model) {
  const total = layout(model, 0).count;
  return layout(model, total).pages;
}

function layout(model, total) {
  const pages = [];
  let ctx, y, count = 0;
  const finishPage = () => {
    if (!count || !total) return;
    font(8, false); ctx.fillStyle = "#55535f";
    ctx.fillText(`Page ${count} of ${total}`, M, H - M + 4);
    pages.push(Uint8Array.from(atob(canvas.toDataURL("image/jpeg", 0.9).split(",")[1]), c => c.charCodeAt(0)));
  };
  const font = (size, bold) => { ctx.font = `${bold ? "600 " : ""}${size}px ${FONT}`; };
  const newPage = () => {
    finishPage();
    canvas.width = W * SCALE; canvas.height = H * SCALE;
    ctx = canvas.getContext("2d");
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#1c1c22"; ctx.textBaseline = "top";
    count++; y = M;
  };
  const need = height => { if (y + height > H - M - 14) newPage(); };
  const text = (str, { size = 9.5, bold = false, x = M, width = W - 2 * M, gap = 3 } = {}) => {
    font(size, bold);
    for (const line of wrap(ctx, str, width)) { need(size * 1.35); font(size, bold); ctx.fillText(line, x, y); y += size * 1.35; }
    y += gap;
  };
  const heading = str => { y += 7; need(48); text(str, { size: 11.5, bold: true, gap: 3 }); };
  const table = (head, rows, widths) => {
    const size = 8.3, pad = 3;
    const drawRow = (cells, bold, shade) => {
      font(size, bold);
      const wrapped = cells.map((c, i) => wrap(ctx, c, widths[i] - 2 * pad));
      const height = Math.max(...wrapped.map(w => w.length)) * size * 1.3 + 2 * pad;
      if (y + height > H - M - 14) { newPage(); if (!bold) drawRow(head, true); font(size, bold); }
      if (shade) { ctx.fillStyle = "#e9e7f1"; ctx.fillRect(M, y, W - 2 * M, height); ctx.fillStyle = "#1c1c22"; }
      let x = M;
      wrapped.forEach((lines, i) => { lines.forEach((l, n) => ctx.fillText(l, x + pad, y + pad + n * size * 1.3)); x += widths[i]; });
      y += height;
      ctx.fillStyle = "#c9c7d2"; ctx.fillRect(M, y, W - 2 * M, 0.5); ctx.fillStyle = "#1c1c22";
    };
    drawRow(head, true);
    rows.forEach(r => drawRow(r, false, r.at(-1) === "Crash"));
    y += 5;
  };

  newPage();
  text(model.title, { size: 17, bold: true, gap: 1 });
  text(model.range, { size: 10.5, gap: 5 });
  text("Name: ______________________________     Date of birth: ________________", { size: 10, gap: 5 });
  for (const [label, value] of model.facts) {
    font(9.5, false);
    const lines = wrap(ctx, value, W - 2 * M - 150).length;
    need(lines * 13);
    const top = y;
    text(label, { bold: true, width: 144, gap: 0 });
    const after = y; y = top;
    text(value, { x: M + 150, width: W - 2 * M - 150, gap: 0 });
    y = Math.max(y, after) + 2.5;
  }
  if (model.activities.length) {
    heading("What she did");
    table(model.activityHead, model.activities, [150, 50, 130, 198]);
  }
  const widths = [72, 58, 46, 62, 66, 178, 46];
  if (model.crashes.length) {
    heading("Crashes, with the three days before each one");
    for (const c of model.crashes) { need(60); text(c.title, { bold: true, gap: 2 }); c.lines.forEach(l => text(l, { size: 9, gap: 1 })); table(model.head, c.rows, widths); }
  }
  heading("Day by day");
  if (model.rowsNote) text(model.rowsNote, { size: 9 });
  table(model.head, model.rows, widths);
  for (const [title, lines] of model.details) { heading(title); lines.forEach(l => text(l, { size: 9, gap: 1 })); }
  if (model.notes.length) { heading("Notes"); model.notes.forEach(l => text(l, { size: 9, gap: 2 })); }
  y += 5;
  text(model.footer, { size: 8 });
  finishPage();
  return { count, pages };
}

export function pagesToPDF(jpegs) {
  const enc = new TextEncoder(), chunks = [], offsets = [];
  let size = 0;
  const add = part => { const b = typeof part === "string" ? enc.encode(part) : part; chunks.push(b); size += b.length; };
  const object = (id, ...parts) => { offsets[id] = size; add(`${id} 0 obj\n`); parts.forEach(add); add("\nendobj\n"); };
  add("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Count ${jpegs.length} /Kids [${jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  jpegs.forEach((jpeg, i) => {
    const id = 3 + i * 3;
    const content = `q ${W} 0 0 ${H} 0 0 cm /P Do Q`;
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /P ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    object(id + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    object(id + 2, `<< /Type /XObject /Subtype /Image /Width ${Math.floor(W * SCALE)} /Height ${Math.floor(H * SCALE)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, "\nendstream");
  });
  const xref = size, count = offsets.length;
  add(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  add(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks, { type: "application/pdf" });
}

// Returns "shared", "saved" (downloaded instead) or "cancelled".
export async function shareFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return "shared"; }
    catch (e) { if (e.name === "AbortError") return "cancelled"; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return "saved";
}

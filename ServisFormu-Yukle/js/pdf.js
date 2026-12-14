// Tutanağı A4 canvas'a çizer, fotoğraf sayfaları ekler, Lib.buildPdf ile PDF yapar.
var Pdf = (function () {
  const W = 1240, H = 1754, M = 95, FONT = '-apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif';

  const loadImg = src => new Promise((res, rej) => {
    const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src;
  });
  async function loadBlob(b) {
    try { return await createImageBitmap(b); }
    catch (e) { return loadImg(URL.createObjectURL(b)); }
  }

  function page() {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#000'; g.strokeStyle = '#000'; g.textBaseline = 'alphabetic';
    return { c, g };
  }
  const font = (g, px, bold, italic) => { g.font = (italic ? 'italic ' : '') + (bold ? '700 ' : '400 ') + px + 'px ' + FONT; };
  function wrap(g, text, maxW) {
    const out = []; let line = '';
    for (const w of String(text || '').split(/\s+/)) {
      const t = line ? line + ' ' + w : w;
      if (g.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    }
    if (line) out.push(line);
    return out;
  }
  function center(g, t, y) { g.textAlign = 'center'; g.fillText(t, W / 2, y); g.textAlign = 'left'; }
  function fit(img, bw, bh) { const s = Math.min(bw / img.width, bh / img.height, 1e9); return [img.width * s, img.height * s]; }

  async function formPage(v) {
    const P = v.place, { c, g } = page();
    let y = M;
    if (P.logo) {
      try { const im = await loadImg(P.logo); const [w, h] = fit(im, 280, 120); g.drawImage(im, M, y - 30, w, h); } catch (e) {}
    }
    font(g, 28, true); center(g, P.header1 || '', y + 10); y += 42;
    center(g, P.header2 || '', y + 10); y += 42;
    const title = Lib.formTitle(v, P);
    font(g, 24); center(g, Lib.isParca(v) ? 'Tarih: ....... / ....... / ...............' : Lib.fmtDate(v.date, '/'), y + 10); y += 50;
    font(g, 32, true); center(g, title, y + 10);
    const tw = g.measureText(title).width; g.fillRect(W / 2 - tw / 2, y + 18, tw, 2); y += 64;
    font(g, 23);
    for (const l of wrap(g, Lib.fillIntro(P.intro, v.merkez, v.sinif), W - 2 * M)) { g.fillText(l, M, y); y += 32; }
    y += 10;

    font(g, 19, false, true);
    const noteLines = wrap(g, P.note || '', W - 2 * M);
    const sec = Lib.sections(v);
    const nRows = (sec.bakim ? v.bakim.length : 0) + (sec.parca ? v.parca.length : 0) + (sec.tespit ? v.tespit.length : 0);
    const fixed = ((sec.bakim ? 1 : 0) + (sec.parca ? 1 : 0) + (sec.tespit ? 1 : 0)) * 58 + (sec.tespit ? noteLines.length * 26 + 16 : 0) + 250;
    const rowH = Math.max(28, Math.min(44, (H - M - y - fixed) / nRows));

    function table(title, rows, word) {
      font(g, 25, true); g.fillText(title, M, y + 30); y += 58;
      for (const r of rows) {
        const base = y + rowH * 0.7;
        font(g, 22);
        const name = r.other ? ('Diğer: ' + (String(r.name || '').trim() || '……………………')) : r.name;
        g.fillText(name, M + 24, base);
        g.fillText(word, M + 620, base);
        g.lineWidth = 1.5; g.strokeRect(M + 760, y + 4, 120, rowH - 8);
        g.textAlign = 'center'; font(g, 22, true);
        g.fillText(r.count ? String(r.count) : (r.other && !r.name ? '' : '0'), M + 820, base);
        g.textAlign = 'left'; font(g, 22); g.fillText('Adet', M + 900, base);
        g.fillStyle = '#d0d0d0'; g.fillRect(M, y + rowH - 1, W - 2 * M, 1); g.fillStyle = '#000';
        y += rowH;
      }
    }
    if (sec.bakim) table(P.bakimTitle || 'MAKİNE BAKIMLARI', v.bakim, P.bakimWord || 'Bakım');
    if (sec.parca) table(P.parcaTitle || 'PARÇA DEĞİŞİMLERİ', v.parca, P.parcaWord || 'Değişim');

    if (sec.tespit) {
    y += 14; font(g, 24, true); center(g, P.tespitTitle || '', y + 30); y += 52;
    font(g, 19, false, true); for (const l of noteLines) { g.fillText(l, M, y); y += 26; }
    y += 6;
    }
    if (sec.tespit) v.tespit.forEach((t, i) => {
      const base = y + rowH * 0.7;
      font(g, 22, true); g.fillText((i + 1) + '.', M + 10, base);
      font(g, 22); g.fillText(wrap(g, t, W - 2 * M - 60)[0] || '', M + 50, base);
      g.setLineDash([3, 5]); g.beginPath(); g.moveTo(M + 50, y + rowH - 4); g.lineTo(W - M, y + rowH - 4); g.stroke(); g.setLineDash([]);
      y += rowH;
    });

    y = Math.max(y + 20, H - M - 230);
    const colW = (W - 2 * M - 40) / 2;
    const cols = [[P.sig1, v.teacherName, v.teacherSig], [P.sig2, v.staffName, v.staffSig]];
    for (let i = 0; i < 2; i++) {
      const x = M + i * (colW + 40), [label, name, sig] = cols[i];
      g.lineWidth = 1.5; g.strokeRect(x, y, colW, 230);
      font(g, 23, true); g.textAlign = 'center'; g.fillText(label || '', x + colW / 2, y + 34); g.textAlign = 'left';
      font(g, 21); g.fillText('Ad-Soyad: ' + (name || ''), x + 16, y + 74);
      g.fillText('İmza:', x + 16, y + 112);
      if (sig) {
        try { const im = await loadImg(sig); const [w, h] = fit(im, colW - 110, 120); g.drawImage(im, x + 90, y + 92, w, h); } catch (e) {}
      }
    }
    return c;
  }

  async function photoPages(v, getPhoto) {
    const pages = [], per = 2;
    for (let i = 0; i < v.photos.length; i += per) {
      const { c, g } = page();
      font(g, 24, true);
      g.fillText('Fotoğraflar — ' + (v.merkez || '') + ' Kurs Merkezi' + (Lib.isParca(v) ? '' : ' — ' + Lib.fmtDate(v.date)), M, M);
      const boxH = (H - 2 * M - 60) / per - 20;
      for (let j = 0; j < per && i + j < v.photos.length; j++) {
        const blob = await getPhoto(v.photos[i + j]);
        if (!blob) continue;
        const im = await loadBlob(blob);
        const [w, h] = fit(im, W - 2 * M, boxH);
        const top = M + 40 + j * (boxH + 20);
        g.drawImage(im, M + (W - 2 * M - w) / 2, top + (boxH - h) / 2, w, h);
      }
      pages.push(c);
    }
    return pages;
  }

  const toJpeg = c => new Promise(res => c.toBlob(res, 'image/jpeg', 0.88))
    .then(b => b.arrayBuffer()).then(a => ({ jpeg: new Uint8Array(a), w: c.width, h: c.height }));

  async function render(v, getPhoto) {
    const canvases = [await formPage(v)].concat(await photoPages(v, getPhoto));
    const pages = [];
    for (const c of canvases) pages.push(await toJpeg(c));
    return new Blob([Lib.buildPdf(pages)], { type: 'application/pdf' });
  }

  return { render, formPage };
})();

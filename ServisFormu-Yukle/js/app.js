{
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const main = $('#main');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const p2 = n => String(n).padStart(2, '0');
  const today = () => { const t = new Date(); return `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const CAM = '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';

  let places = [], visits = [], draft = null, view = 'list', settings = {};
  const urls = new Map();

  // ---------- küçük yardımcılar ----------
  let toastT;
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); }
  function modal(html, buttons) {
    const m = $('#modal'), box = $('.box', m);
    box.innerHTML = html + '<div class="btns"></div>';
    const close = () => { m.hidden = true; };
    for (const b of buttons) {
      const el = document.createElement('button'); el.textContent = b.t; el.className = b.cls || '';
      el.onclick = () => { close(); b.fn && b.fn(); };
      $('.btns', box).appendChild(el);
    }
    m.hidden = false;
    return close;
  }
  const ask = (html, yes, cls) => new Promise(r => modal(html, [{ t: yes, cls: cls || 'primary', fn: () => r(true) }, { t: 'Vazgeç', cls: 'ghost', fn: () => r(false) }]));
  async function photoURL(id) {
    if (urls.has(id)) return urls.get(id);
    const b = await Store.getPhoto(id); if (!b) return '';
    const u = URL.createObjectURL(b); urls.set(id, u); return u;
  }
  async function fillPhotos(root) {
    for (const img of $$('img[data-ph]', root)) img.src = await photoURL(img.dataset.ph);
  }
  async function share(blob, name, retried) {
    const f = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [f] })) {
      try { await navigator.share({ files: [f], title: name }); return; }
      catch (e) {
        if (e.name === 'AbortError') return;
        // İlk ret: dosya hazırlanırken dokunma izni dolmuş olabilir, yeni dokunuşla bir kez daha dene.
        // İkinci ret: tarayıcı bu dosya türünü paylaşmıyor (Android Chrome .xlsx), indirmeye geç.
        if (e.name === 'NotAllowedError' && !retried) {
          modal(`<h3>Dosya hazır</h3><p>${esc(name)}</p>`, [{ t: 'Paylaş / Kaydet', cls: 'primary big', fn: () => share(blob, name, true) }, { t: 'Kapat', cls: 'ghost' }]);
          return;
        }
      }
    }
    // Paylaşım yoksa (ör. Android Chrome .xlsx kabul etmez) indirme ayrı bir dokunuşla başlar:
    // dosya hazırlanırken dokunma izni sona erer ve tarayıcı indirmeyi sessizce engeller.
    modal(`<h3>Dosya hazır</h3><p>${esc(name)}</p><p class="muted">İndirilenler klasörüne kaydedilir.</p>`, [{ t: 'İndir', cls: 'primary big', fn: () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      toast('İndirilenler klasörüne kaydedildi');
    } }, { t: 'Kapat', cls: 'ghost' }]);
  }

  // ---------- taslak ----------
  let draftT;
  function saveDraft() { clearTimeout(draftT); draftT = setTimeout(() => Store.setSetting('draft', draft).catch(() => toast('Taslak kaydedilemedi: telefon hafızası dolu olabilir.')), 400); }
  const placeById = id => places.find(p => p.id === id);
  function startDraft(place) {
    draft = Lib.newDraft(place, today());
    draft.staffName = settings.staffName || ''; draft.staffSig = settings.staffSig || '';
    saveDraft();
  }

  // ---------- imza alanı ----------
  function sigPad(cv, initial, onChange) {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const g = cv.getContext('2d', { desynchronized: true });
    const INK = '#1638b8', MAXW = 3.4, MINW = 1.1, EXPORT = 3;
    let strokes = [], cur = null, base = null, r, last = initial || '';
    function fit() {
      r = cv.getBoundingClientRect();
      cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0); style(g);
    }

    // Kayıtlı imzayı alana sığdırarak çiz (oran korunur)
    function drawBase(ctx, k) {
      if (!base) return;
      const s = Math.min(r.width / base.width, r.height / base.height);
      const w = base.width * s, h = base.height * s;
      ctx.drawImage(base, ((r.width - w) / 2) * k, ((r.height - h) / 2) * k, w * k, h * k);
    }

    // İki nokta arası yumuşak kavis; kalınlık hıza göre
    function seg(ctx, p0, p1, p2, k) {
      const m1 = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }, m2 = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      ctx.lineWidth = ((p1.w + p2.w) / 2) * k;
      ctx.beginPath(); ctx.moveTo(m1.x * k, m1.y * k); ctx.quadraticCurveTo(p1.x * k, p1.y * k, m2.x * k, m2.y * k); ctx.stroke();
    }
    function dot(ctx, p, k) { ctx.beginPath(); ctx.arc(p.x * k, p.y * k, (p.w / 2) * k, 0, 7); ctx.fill(); }
    function style(ctx) { ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.fillStyle = INK; }
    function drawStroke(ctx, st, k) {
      if (st.length === 1) { dot(ctx, st[0], k); return; }
      for (let i = 0; i < st.length - 1; i++) seg(ctx, st[Math.max(0, i - 1)], st[i], st[i + 1], k);
      const a = st[st.length - 2], b = st[st.length - 1];
      ctx.lineWidth = b.w * k; ctx.beginPath(); ctx.moveTo((a.x + b.x) / 2 * k, (a.y + b.y) / 2 * k); ctx.lineTo(b.x * k, b.y * k); ctx.stroke();
    }
    fit();
    const loadBase = src => { const im = new Image(); im.onload = () => { base = im; drawBase(g, 1); }; im.src = src; };
    if (initial) loadBase(initial);

    // Tablet döndürülünce alanı yeniden ölç; atılmış imzayı yeni boya sığdır
    let lastW = r.width, lastH = r.height;
    if (window.ResizeObserver) new ResizeObserver(() => {
      const b = cv.getBoundingClientRect();
      if (!b.width || (Math.abs(b.width - lastW) < 1 && Math.abs(b.height - lastH) < 1) || cur) return;
      lastW = b.width; lastH = b.height;
      fit(); strokes = []; base = null;
      if (last) loadBase(last);
    }).observe(cv);

    function add(e) {
      const bx = cv.getBoundingClientRect(), p = { x: e.clientX - bx.left, y: e.clientY - bx.top, t: e.timeStamp || performance.now() };
      const last = cur[cur.length - 1];
      if (last) {
        const d = Math.hypot(p.x - last.x, p.y - last.y);
        if (d < 0.6) return;
        const v = d / Math.max(1, p.t - last.t);
        p.w = last.w * 0.65 + Math.max(MINW, Math.min(MAXW, MAXW - v * 1.4)) * 0.35;
      } else p.w = (MAXW + MINW) / 2;
      cur.push(p);
      const n = cur.length;
      if (n >= 3) seg(g, cur[n - 3], cur[n - 2], cur[n - 1], 1);
      else if (n === 2) { g.lineWidth = p.w; g.beginPath(); g.moveTo(cur[0].x, cur[0].y); g.lineTo((cur[0].x + p.x) / 2, (cur[0].y + p.y) / 2); g.stroke(); }
    }

    // Yüksek çözünürlükte yeniden çiz, boşlukları kırp
    function exportSig() {
      if (!strokes.length && !base) return '';
      const c = document.createElement('canvas'); c.width = Math.round(r.width * EXPORT); c.height = Math.round(r.height * EXPORT);
      const x = c.getContext('2d'); style(x);
      drawBase(x, EXPORT);
      for (const st of strokes) drawStroke(x, st, EXPORT);
      const px = x.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let yy = 0; yy < c.height; yy++) for (let xx = 0; xx < c.width; xx++) {
        if (px[(yy * c.width + xx) * 4 + 3] > 8) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
      }
      if (x1 < 0) return '';
      const m = 8 * EXPORT; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(c.width - 1, x1 + m); y1 = Math.min(c.height - 1, y1 + m);
      const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
      o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
      return o.toDataURL('image/png');
    }

    cv.onpointerdown = e => {
      if (document.activeElement && document.activeElement !== cv) document.activeElement.blur();
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      cur = []; add(e); dot(g, cur[0], 1);
    };
    cv.onpointermove = e => {
      if (!cur) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const ev of (evs.length ? evs : [e])) add(ev);
    };
    cv.onpointerup = cv.onpointercancel = () => {
      if (!cur) return;
      strokes.push(cur); cur = null;
      last = exportSig(); onChange(last);
    };
    return { clear() { g.clearRect(0, 0, r.width, r.height); strokes = []; base = null; last = ''; onChange(''); } };
  }

  // ---------- fotoğraf ----------
  async function processPhoto(file) {
    let im;
    try { im = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); }); }
    const s = Math.min(1, 1600 / Math.max(im.width, im.height));
    const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
    const g = c.getContext('2d'); g.drawImage(im, 0, 0, c.width, c.height);
    const t = new Date(), stamp = `${p2(t.getDate())}.${p2(t.getMonth() + 1)}.${t.getFullYear()} ${p2(t.getHours())}:${p2(t.getMinutes())}`;
    const fs = Math.round(c.width / 28);
    g.font = `700 ${fs}px -apple-system, Helvetica, Arial, sans-serif`; g.textAlign = 'right';
    g.lineWidth = fs / 5; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(stamp, c.width - fs * .6, c.height - fs * .6);
    g.fillStyle = '#ffd400'; g.fillText(stamp, c.width - fs * .6, c.height - fs * .6);
    return new Promise(res => c.toBlob(res, 'image/jpeg', 0.82));
  }
  async function addPhotos(files) {
    for (const f of files) {
      try {
        const blob = await processPhoto(f), id = 'ph_' + uid();
        await Store.putPhoto(id, blob);
        draft.photos.push(id);
      } catch (e) { toast('Fotoğraf eklenemedi: ' + (e.message || 'hafıza dolu olabilir')); }
    }
    saveDraft(); renderPhotos();
  }
  async function renderPhotos() {
    const box = $('#photos'); if (!box) return;
    box.innerHTML = draft.photos.map(id => `<div class="ph"><img data-ph="${esc(id)}" alt="Fotoğraf"><button data-rm="${esc(id)}" aria-label="Fotoğrafı sil">✕</button></div>`).join('') +
      `<label class="cam">${CAM}Fotoğraf çek<input type="file" accept="image/*" capture="environment" id="camIn"></label>`;
    $('#photoCount').textContent = draft.photos.length ? `(${draft.photos.length})` : '';
    await fillPhotos(box);
  }

  // ---------- görünümler ----------
  function go(v, arg) {
    view = v; main.onchange = main.onclick = null;
    $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v || (v === 'detail' && b.dataset.v === 'list') || (v === 'place' && b.dataset.v === 'places')));
    window.scrollTo(0, 0);
    ({ list: vList, new: vNew, detail: vDetail, sum: vSum, places: vPlaces, place: vPlace, me: vMe })[v](arg);
  }

  function vList() {
    const q = (sessionStorage.getItem('q') || '').toLocaleLowerCase('tr');
    const vs = visits.slice().sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt))
      .filter(v => !q || [v.merkez, v.sinif, v.teacherName, v.place && v.place.name].join(' ').toLocaleLowerCase('tr').includes(q));
    let html = '';
    if (draft) html += `<div class="swipe" id="draftRow"><button class="swdel">Sil</button><div class="banner"><div style="flex:1"><b>Yarım kalan form</b><br><span class="small">${esc(draft.merkez || 'Kurs merkezi yazılmadı')} · ${Lib.fmtDate(draft.date)}</span></div>
      <button class="ghost icon" id="draftDel" aria-label="Taslağı sil"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button><button class="primary" data-go="new">Devam et</button></div></div>`;
    html += `<h1>Formlar</h1><input type="search" id="q" placeholder="Kurs merkezi, sınıf, öğretmen ara" value="${esc(sessionStorage.getItem('q') || '')}">`;
    if (!visits.length) html += `<div class="card" style="margin-top:14px"><b>Henüz kayıtlı form yok.</b><p class="muted">Kursa gittiğinde alttaki <b>Yeni Form</b> düğmesine bas. Önce tespit formunu doldur, imzalat, kaydet. Sonra <b>Tamire geç</b>: bilgiler kopyalanır, fotoğraf çekip yeniden imzalatırsın.</p><button class="primary big" data-go="new">Yeni Form</button></div>`;
    let month = '', open = false;
    for (const v of vs) {
      const m = v.date.slice(0, 7);
      if (m !== month) { if (open) html += '</div>'; month = m; html += `<div class="month">${AYLAR[+m.slice(5) - 1]} ${m.slice(0, 4)}</div><div class="list">`; open = true; }
      const t = Lib.totals([v]), tes = Lib.isTespit(v), done = tes && tamirOf(v), sec = Lib.sections(v);
      const parts = [sec.bakim ? t.bakimSum + ' bakım' : '', sec.parca ? t.parcaSum + ' parça' : '', tes ? (done ? 'Tamir yapıldı' : '') : v.photos.length + ' fotoğraf'].filter(Boolean).join(' · ');
      html += `<div class="it" data-id="${esc(v.id)}"><div class="date"><b>${v.date.slice(8)}</b><span>${AYLAR[+v.date.slice(5, 7) - 1].slice(0, 3)}</span></div>
        <div class="tx"><b>${esc(v.merkez)}${v.sinif ? ' · ' + esc(v.sinif) : ''}</b><span><i class="tag${tes ? ' tes' : ''}">${tes ? 'Tespit' : 'Tamir'}</i> ${parts}</span></div><span class="muted">›</span></div>`;
    }
    if (open) html += '</div>';
    if (visits.length && !vs.length) html += '<p class="muted pad">Aramaya uyan form yok.</p>';
    main.innerHTML = html;
    $('#q').oninput = e => { sessionStorage.setItem('q', e.target.value); const pos = e.target.selectionStart; vList(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
    $$('.it', main).forEach(el => el.onclick = () => go('detail', el.dataset.id));
    const row = $('#draftRow');
    if (row) {
      $('#draftDel').onclick = () => discardDraft();
      $('.swdel', row).onclick = () => discardDraft();
      swipeOpen(row);
    }
  }

  // Sola kaydırınca arkadaki kırmızı Sil görünür
  function swipeOpen(row) {
    const el = $('.banner', row), W = 96;
    let x0 = null, y0 = 0, dx = 0, base = 0, horiz = null;
    const set = (v, anim) => { el.style.transition = anim ? 'transform .2s' : 'none'; el.style.transform = `translateX(${v}px)`; };
    el.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; x0 = e.clientX; y0 = e.clientY; dx = 0; horiz = null; base = row.classList.contains('open') ? -W : 0; });
    el.addEventListener('pointermove', e => {
      if (x0 === null) return;
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (horiz === null && Math.abs(mx) + Math.abs(my) > 8) horiz = Math.abs(mx) > Math.abs(my);
      if (!horiz) return;
      dx = mx; set(Math.max(-W - 20, Math.min(0, base + dx)));
    });
    const end = () => {
      if (x0 === null) return;
      x0 = null;
      if (!horiz) return;
      const open = base + dx < -W / 2;
      row.classList.toggle('open', open); set(open ? -W : 0, true);
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }

  async function discardDraft() {
    if (!draft) return;
    if (!(await ask('<h3>Taslak silinsin mi?</h3><p>Bu formda girdiğin her şey ve çektiğin fotoğraflar silinir. Geri alınamaz.</p>', 'Sil', 'danger'))) {
      const row = $('#draftRow'); if (row) { row.classList.remove('open'); $('.banner', row).style.transform = ''; }
      return;
    }
    clearTimeout(draftT);
    for (const id of draft.photos) await Store.del('photos', id).catch(() => {});
    draft = null; await Store.setSetting('draft', null);
    toast('Taslak silindi'); go('list');
  }

  function rowHTML(k, r, i) {
    return `<div class="row${r.count ? ' on' : ''}" data-k="${k}" data-i="${i}">
      ${r.other ? `<input class="nm" data-f="name" placeholder="Diğer — adını yaz" value="${esc(r.name)}">` : `<span class="nm">${esc(r.name)}</span>`}
      <div class="step"><button data-d="-1" aria-label="Azalt">−</button><input data-f="count" inputmode="numeric" pattern="[0-9]*" value="${r.count || 0}" aria-label="${esc(r.name || 'Diğer')} adet"><button data-d="1" aria-label="Arttır">+</button></div></div>`;
  }

  function vNew() {
    if (!places.length) { main.innerHTML = '<h1>Yeni form</h1><p class="muted">Önce <b>Yerler</b> sekmesinden bir yer ekle.</p>'; return; }
    if (!draft || !placeById(draft.placeId)) startDraft(places[0]);
    const P = placeById(draft.placeId), d = draft, tes = Lib.isTespit(d), sec = Lib.sections(d);
    main.innerHTML = `<h1>${tes ? 'Tespit tutanağı' : 'Tamir tutanağı'}</h1>
      ${tes ? '<p class="muted small" style="margin-top:-8px">Makine bakımlarını ve değişmesi gereken parçaları yaz. Tarih ve fotoğraf yok. Onay gelince <b>Tamire geç</b> ile tamir tutanağına geçersin.</p>' : ''}
      ${places.length > 1 ? `<label class="f">Yer</label><select id="place">${places.map(p => `<option value="${esc(p.id)}"${p.id === d.placeId ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select><div style="height:10px"></div>` : `<p class="muted small" style="margin-top:-8px">${esc(P.name)}</p>`}
      <div class="card grid">
        ${tes ? '' : `<div><label class="f">Tarih</label><input type="date" data-top="date" value="${esc(d.date)}"></div>`}
        <div><label class="f">Kurs merkezi <span class="req">*</span></label><input data-top="merkez" value="${esc(d.merkez)}" placeholder="Örn. Kuruçeşme"></div>
        <div><label class="f">Sınıf</label><input data-top="sinif" value="${esc(d.sinif)}" placeholder="Örn. Moda Tasarım"></div>
      </div>
      ${sec.bakim ? `<h2>${esc(P.bakimTitle || 'MAKİNE BAKIMLARI')}</h2><div class="card" style="padding-block:4px">${d.bakim.map((r, i) => rowHTML('bakim', r, i)).join('')}</div>` : ''}
      ${sec.parca ? `<h2>${esc(P.parcaTitle || 'PARÇA DEĞİŞİMLERİ')}</h2><div class="card" style="padding-block:4px">${d.parca.map((r, i) => rowHTML('parca', r, i)).join('')}</div>` : ''}
      <h2>${esc(P.tespitTitle || 'TESPİTLER')}</h2><div class="card"><p class="muted small" style="margin-top:0">${esc(P.note)}</p>
        ${d.tespit.map((t, i) => `<div class="tes"><b>${i + 1}.</b><input data-tes="${i}" value="${esc(t)}"></div>`).join('')}</div>
      ${tes ? '' : `<h2>FOTOĞRAFLAR <span class="req">*</span> <span id="photoCount"></span></h2><div class="card"><div class="photos" id="photos"></div>
        <p class="muted small" style="margin-bottom:0">En az 1 fotoğraf çekmeden form kaydedilemez.</p></div>`}
      <h2>İMZALAR <span class="req">*</span></h2>
      <div class="card sig">
        <b>${esc(P.sig1)}</b>
        <input data-top="teacherName" value="${esc(d.teacherName)}" placeholder="Ad-Soyad">
        <canvas class="padc" id="pad1" aria-label="${esc(P.sig1)} imza alanı"></canvas>
        <div style="display:flex;justify-content:space-between;align-items:center"><span class="muted small">Parmağınla imzala</span><button class="ghost" id="clr1">Temizle</button></div>
      </div>
      <div style="height:10px"></div>
      <div class="card sig" id="staffBox"></div>
      <div style="height:20px"></div>
      <button class="primary big" id="save">Kaydet ve PDF oluştur</button>
      <button class="ghost" id="discard" style="width:100%;margin-top:8px">Taslağı sil</button>`;

    const sel = $('#place');
    if (sel) sel.onchange = async () => {
      if (!(await ask('<h3>Yer değişsin mi?</h3><p>Girdiğin adetler sıfırlanır. Fotoğraflar ve imzalar kalır.</p>', 'Değiştir'))) { sel.value = d.placeId; return; }
      const keep = { kind: d.kind, tespitId: d.tespitId, date: d.date, merkez: d.merkez, sinif: d.sinif, photos: d.photos, teacherName: d.teacherName, teacherSig: d.teacherSig, staffName: d.staffName, staffSig: d.staffSig };
      draft = Object.assign(Lib.newDraft(placeById(sel.value), today()), keep); saveDraft(); vNew();
    };
    $$('[data-top]', main).forEach(el => el.oninput = () => { draft[el.dataset.top] = el.value; saveDraft(); });
    $$('[data-tes]', main).forEach(el => el.oninput = () => { draft.tespit[+el.dataset.tes] = el.value; saveDraft(); });
    $$('.row', main).forEach(row => {
      const r = draft[row.dataset.k][+row.dataset.i], inp = $('[data-f=count]', row);
      const set = n => { r.count = Math.max(0, Math.min(999, n | 0)); inp.value = r.count; row.classList.toggle('on', r.count > 0); saveDraft(); };
      $$('[data-d]', row).forEach(b => b.onclick = () => set(r.count + +b.dataset.d));
      inp.onfocus = () => inp.select();
      inp.oninput = () => set(parseInt(inp.value, 10) || 0);
      const nm = $('[data-f=name]', row); if (nm) nm.oninput = () => { r.name = nm.value; saveDraft(); };
    });
    const p1 = sigPad($('#pad1'), d.teacherSig, v => { draft.teacherSig = v; saveDraft(); });
    $('#clr1').onclick = () => p1.clear();
    renderStaff();
    main.onchange = e => { if (e.target.id === 'camIn' && e.target.files.length) addPhotos([...e.target.files]); };
    main.onclick = async e => {
      const rm = e.target.closest('[data-rm]'); if (!rm) return;
      if (!(await ask('<h3>Fotoğraf silinsin mi?</h3>', 'Sil', 'danger'))) return;
      draft.photos = draft.photos.filter(x => x !== rm.dataset.rm); Store.del('photos', rm.dataset.rm); saveDraft(); renderPhotos();
    };
    renderPhotos();
    $('#save').onclick = saveVisit;
    $('#discard').onclick = () => discardDraft();
  }

  function renderStaff() {
    const box = $('#staffBox'), P = placeById(draft.placeId);
    const saved = draft.staffSig && !box.dataset.resign;
    box.innerHTML = `<b>${esc(P.sig2)}</b><input id="staffName" value="${esc(draft.staffName)}" placeholder="Ad-Soyad">` +
      (saved ? `<div class="sigimg"><img src="${esc(draft.staffSig)}" alt="Kayıtlı imza"></div><div style="display:flex;justify-content:space-between;align-items:center"><span class="muted small">Kayıtlı imzan kullanılıyor</span><button class="ghost" id="resign">Yeniden imzala</button></div>`
        : `<canvas class="padc" id="pad2" aria-label="Servis personeli imza alanı"></canvas><div style="display:flex;justify-content:space-between;align-items:center"><span class="muted small">Parmağınla imzala</span><button class="ghost" id="clr2">Temizle</button></div>`);
    $('#staffName').oninput = e => { draft.staffName = e.target.value; saveDraft(); };
    if (saved) $('#resign').onclick = () => { box.dataset.resign = '1'; draft.staffSig = ''; saveDraft(); renderStaff(); };
    else { const p = sigPad($('#pad2'), draft.staffSig, v => { draft.staffSig = v; saveDraft(); }); $('#clr2').onclick = () => p.clear(); }
  }

  async function saveVisit() {
    const miss = Lib.validate(draft);
    if (miss.includes('foto')) {
      modal(`<h3>Fotoğraf eklenmedi</h3><p>Kaydetmek için en az 1 fotoğraf çekmelisin.</p>`, [
        { t: 'Fotoğraf Çek', cls: 'primary big', fn: () => { const i = $('#camIn'); i && i.click(); } }, { t: 'Kapat', cls: 'ghost' }]);
      return;
    }
    if (miss.length) { modal(`<h3>Eksik bilgi var</h3><ul>${miss.map(m => `<li>${esc(m)}</li>`).join('')}</ul>`, [{ t: 'Tamam', cls: 'primary' }]); return; }
    const v = JSON.parse(JSON.stringify(draft));
    v.id = 'v_' + uid(); v.createdAt = new Date().toISOString(); v.place = JSON.parse(JSON.stringify(placeById(draft.placeId)));
    v.merkez = v.merkez.trim(); v.sinif = (v.sinif || '').trim();
    if (Lib.isTespit(v)) v.date = today();
    else if (!v.tespitId) delete v.tespitId;
    try {
      await Store.put('visits', v);
      if (!settings.staffSig) { settings.staffSig = v.staffSig; await Store.setSetting('staffSig', v.staffSig); }
      if (!settings.staffName && v.staffName) { settings.staffName = v.staffName; await Store.setSetting('staffName', v.staffName); }
      visits.push(v); draft = null; await Store.setSetting('draft', null);
      toast(Lib.isTespit(v) ? 'Tespit kaydedildi' : 'Tamir tutanağı kaydedildi'); go('detail', v.id);
    } catch (e) { modal(`<h3>Kaydedilemedi</h3><p>${esc(e.message || 'Telefon hafızası dolu olabilir.')} Form taslak olarak duruyor.</p>`, [{ t: 'Tamam', cls: 'primary' }]); }
  }

  const tamirOf = t => visits.find(x => x.tespitId === t.id);
  const tespitOf = v => v.tespitId && visits.find(x => x.id === v.tespitId);

  async function pdfButton(b, v, label) {
    b.disabled = true; b.textContent = 'PDF hazırlanıyor…';
    try {
      const blob = await Pdf.render(v, Store.getPhoto);
      await share(blob, Lib.pdfName(v));
    } catch (err) { toast('PDF oluşturulamadı: ' + (err.message || err)); }
    b.disabled = false; b.textContent = label;
  }

  async function toTamir(t) {
    if (draft) {
      if (!(await ask(`<h3>Yarım kalan form var</h3><p>${esc(draft.merkez || 'Kurs merkezi yazılmadı')}. Tamire geçmek için bu taslak silinir. Girdiği bilgiler ve fotoğrafları gider.</p>`, 'Taslağı sil ve geç', 'danger'))) return;
      clearTimeout(draftT);
      for (const id of draft.photos) await Store.del('photos', id).catch(() => {});
    }
    draft = Lib.tamirFromTespit(t, today());
    draft.staffName = settings.staffName || ''; draft.staffSig = settings.staffSig || '';
    saveDraft(); go('new');
  }

  function vDetail(id) {
    const v = visits.find(x => x.id === id); if (!v) return go('list');
    const tes = Lib.isTespit(v), tm = tes && tamirOf(v), ts = !tes && tespitOf(v), sec = Lib.sections(v);
    const pdfLabel = tes ? "Tespit PDF'i" : "Tamir PDF'i";
    const lines = k => v[k].filter(r => r.count > 0).map(r => `<div class="row"><span class="nm">${esc(Lib.rowName(r))}</span><b>${r.count} adet</b></div>`).join('') || '<p class="muted" style="margin:6px 0">—</p>';
    const tesl = v.tespit.filter(t => t.trim());
    main.innerHTML = `<button class="ghost" data-go="list" style="padding-left:0">‹ Formlar</button>
      <h1>${esc(v.merkez)} Kurs Merkezi</h1>
      <p class="muted" style="margin-top:-8px"><i class="tag${tes ? ' tes' : ''}">${tes ? 'Tespit' : 'Tamir'}</i> ${tes ? '' : Lib.fmtDate(v.date) + ' · '}${v.sinif ? esc(v.sinif) + ' sınıfı · ' : ''}${esc(v.place.name)}</p>
      ${tes ? (tm ? `<div class="card" id="tamirDone" style="margin-bottom:10px;cursor:pointer"><b>Tamir yapıldı</b> · ${Lib.fmtDate(tm.date)} <span class="muted">› Tamir tutanağını aç</span></div>`
        : '<button class="primary big" id="toTamir" style="margin-bottom:10px">Tamire geç</button>') : ''}
      <button class="${tes && !tm ? 'ghost' : 'primary'} big" id="pdf">${pdfLabel}</button>
      ${ts ? `<button class="ghost big" id="pdfTespit" style="margin-top:6px">Tespit PDF'i</button>` : ''}
      ${sec.bakim ? `<h2>${esc(v.place.bakimTitle || 'BAKIMLAR')}</h2><div class="card" style="padding-block:4px">${lines('bakim')}</div>` : ''}
      ${sec.parca ? `<h2>${esc(v.place.parcaTitle || 'PARÇALAR')}</h2><div class="card" style="padding-block:4px">${lines('parca')}</div>` : ''}
      ${tesl.length ? `<h2>TESPİTLER</h2><div class="card">${tesl.map((t, i) => `<div>${i + 1}. ${esc(t)}</div>`).join('')}</div>` : ''}
      ${tes ? '' : `<h2>FOTOĞRAFLAR (${v.photos.length})</h2><div class="photos">${v.photos.map(p => `<div class="ph"><img data-ph="${esc(p)}" alt="Fotoğraf"></div>`).join('')}</div>`}
      <h2>İMZALAR</h2><div class="grid">
        <div class="card sig"><b>${esc(v.place.sig1)}</b><span>${esc(v.teacherName || '—')}</span><div class="sigimg"><img src="${esc(v.teacherSig)}" alt="İmza"></div></div>
        <div class="card sig"><b>${esc(v.place.sig2)}</b><span>${esc(v.staffName || '—')}</span><div class="sigimg"><img src="${esc(v.staffSig)}" alt="İmza"></div></div></div>
      <div class="actions"><button class="danger" id="del">Sil</button></div>`;
    fillPhotos(main);
    $('#pdf').onclick = e => pdfButton(e.currentTarget, v, pdfLabel);
    if (ts) $('#pdfTespit').onclick = e => pdfButton(e.currentTarget, ts, "Tespit PDF'i");
    if ($('#toTamir')) $('#toTamir').onclick = () => toTamir(v);
    if (tm) $('#tamirDone').onclick = () => go('detail', tm.id);
    $('#del').onclick = async () => {
      if (!(await ask(`<h3>${tes ? 'Tespit' : 'Tamir tutanağı'} silinsin mi?</h3><p>${esc(v.merkez)}${tes ? '' : ' · ' + Lib.fmtDate(v.date)}. ${tes ? '' : 'Fotoğrafları da silinir. '}Geri alınamaz.</p>${tm ? `<p><b>Bu tespitin tamir tutanağı var.</b> Tamir tutanağı kalır ama tespit PDF'ini bir daha alamazsın.</p>` : ''}`, 'Sil', 'danger'))) return;
      await Store.del('visits', v.id); for (const p of v.photos) Store.del('photos', p);
      visits = visits.filter(x => x.id !== v.id); toast('Silindi'); go('list');
    };
  }

  function loadXLSX() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js'; s.onload = res; s.onerror = () => rej(new Error('Excel modülü yüklenemedi')); document.head.appendChild(s); });
  }

  function vSum() {
    const f = JSON.parse(sessionStorage.getItem('sf') || '{}');
    const inRange = v => (!f.from || v.date >= f.from) && (!f.to || v.date <= f.to) && (!f.place || v.placeId === f.place);
    const vs = Lib.mergePairs(visits).filter(inRange), raw = visits.filter(inRange);
    const nB = raw.filter(v => Lib.sections(v).bakim).length, nP = raw.filter(v => Lib.sections(v).parca).length;
    const t = Lib.totals(vs);
    const bars = (m, cls) => { const max = Math.max(1, ...m.values()); return [...m].sort((a, b) => b[1] - a[1]).map(([n, c]) => `<div class="bar ${cls}"><span>${esc(n)}</span><b>${c}</b><i><s style="width:${(c / max * 100).toFixed(1)}%"></s></i></div>`).join('') || '<p class="muted">Kayıt yok</p>'; };
    const km = Lib.byMerkez(vs);
    main.innerHTML = `<h1>Toplam tablo</h1>
      <div class="card grid"><div><label class="f">Başlangıç</label><input type="date" id="from" value="${esc(f.from || '')}"></div>
        <div><label class="f">Bitiş</label><input type="date" id="to" value="${esc(f.to || '')}"></div>
        ${places.length > 1 ? `<div><label class="f">Yer</label><select id="fplace"><option value="">Hepsi</option>${places.map(p => `<option value="${esc(p.id)}"${p.id === f.place ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>` : ''}</div>
      <div style="height:12px"></div>
      <div class="tiles"><div class="tile"><b>${km.length}</b><span>kurs merkezi</span></div><div class="tile"><b>${t.visits}</b><span>ziyaret</span></div><div class="tile"><b>${t.bakimSum}</b><span>bakılan makine</span></div><div class="tile"><b>${t.parcaSum}</b><span>değişen parça</span></div></div>
      <div class="grid" style="margin-top:14px"><button class="primary big" id="xlB"${nB ? '' : ' disabled'}>Bakım Excel'i</button>
        <button class="primary big" id="xlP"${nP ? '' : ' disabled'}>Yedek Parça Excel'i</button></div>
      <h2>KURS MERKEZLERİ</h2><div class="card scroll" style="padding:4px 0">${km.length ? `<table id="kurslar"><thead><tr><th>Kurs merkezi</th><th>Sınıf</th><th>Ziyaret</th><th>Bakım</th><th>Parça</th></tr></thead>
        <tbody>${km.map(r => `<tr><td>${esc(r.merkez)}</td><td>${r.siniflar}</td><td>${r.visits}</td><td>${r.bakim}</td><td>${r.parca}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td>Toplam</td><td>${km.reduce((a, r) => a + r.siniflar, 0)}</td><td>${t.visits}</td><td>${t.bakimSum}</td><td>${t.parcaSum}</td></tr></tfoot></table>` : '<p class="muted pad" style="margin:0">Kayıt yok</p>'}</div>
      <h2>BAKIMLAR</h2><div class="card">${bars(t.bakim, '')}</div>
      <h2>PARÇA DEĞİŞİMLERİ</h2><div class="card">${bars(t.parca, 'p')}</div>`;
    const upd = () => { sessionStorage.setItem('sf', JSON.stringify({ from: $('#from').value, to: $('#to').value, place: $('#fplace') ? $('#fplace').value : '' })); vSum(); };
    $('#from').onchange = upd; $('#to').onchange = upd; if ($('#fplace')) $('#fplace').onchange = upd;
    loadXLSX().catch(() => {});
    const xl = async (name, sheets) => {
      try {
        await loadXLSX();
        const wb = XLSX.utils.book_new();
        for (const [aoa, sheet, widths] of sheets()) { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = widths || aoa[0].map((h, i) => ({ wch: i < 6 ? 18 : Math.min(28, Math.max(10, String(h).length * 0.9)) })); XLSX.utils.book_append_sheet(wb, ws, sheet); }
        const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        await share(blob, `${name}_${f.from || 'baslangic'}_${f.to || today()}.xlsx`);
      } catch (e) { toast(e.message || 'Excel oluşturulamadı'); }
    };
    const kw = [{ wch: 28 }, { wch: 12 }, { wch: 10 }, { wch: 10 }];
    $('#xlB').onclick = () => xl('Bakim', () => { const s = Lib.bakimSheets(raw); return [[s.bakimlar, 'Bakımlar'], [s.kurslar, 'Kurslar', kw]]; });
    $('#xlP').onclick = () => xl('Yedek-Parca', () => { const s = Lib.parcaSheets(raw); return [[s.parcalar, 'Parçalar'], [s.ozet, 'Parça Toplamı', [{ wch: 32 }, { wch: 10 }]], [s.kurslar, 'Kurslar', kw]]; });
  }

  function vPlaces() {
    main.innerHTML = `<h1>Yerler</h1><p class="muted" style="margin-top:-6px">Her yerin kendi form başlığı, bakım ve parça listesi olur.</p>
      <div class="list">${places.map(p => `<div class="it" data-id="${esc(p.id)}"><div class="tx"><b>${esc(p.name)}</b><span>${p.bakim.length} bakım · ${p.parca.length} parça kalemi</span></div><span class="muted">Düzenle ›</span></div>`).join('')}</div>
      <div style="height:14px"></div><button class="primary big" id="addp">+ Yeni Yer Ekle</button>`;
    $$('.it', main).forEach(el => el.onclick = () => go('place', el.dataset.id));
    $('#addp').onclick = () => go('place', null);
  }

  function vPlace(id) {
    const base = id ? placeById(id) : Object.assign({}, Lib.IZMIT_PLACE, { id: '', name: '', header1: '', header2: '', logo: null });
    const p = JSON.parse(JSON.stringify(base));
    const F = (k, label, ph) => `<div><label class="f">${label}</label><input data-k="${k}" value="${esc(p[k])}" placeholder="${esc(ph || '')}"></div>`;
    const N = (k, label) => `<div><label class="f">${label}</label><input data-n="${k}" inputmode="numeric" value="${p[k] | 0}"></div>`;
    main.innerHTML = `<button class="ghost" data-go="places" style="padding-left:0">‹ Yerler</button><h1>${id ? 'Yeri düzenle' : 'Yeni yer'}</h1>
      <div class="card grid">${F('name', 'Yer adı (listede görünür) *', 'Örn. Kartepe Belediyesi')}</div>
      <h2>FORM BAŞLIĞI</h2><div class="card grid">
        <div><label class="f">Logo</label><div style="display:flex;gap:10px;align-items:center"><img id="logo" alt="" style="max-height:48px;${p.logo ? '' : 'display:none'}" src="${esc(p.logo || '')}">
          <label class="cam" style="aspect-ratio:auto;padding:8px 14px;flex-direction:row">Logo seç<input type="file" accept="image/*" id="logoIn"></label>
          <button class="ghost" id="nologo"${p.logo ? '' : ' hidden'}>Kaldır</button></div></div>
        ${F('header1', 'Üst başlık 1', 'Örn. KADIN ve AİLE HİZMETLERİ MÜDÜRLÜĞÜ')}${F('header2', 'Üst başlık 2')}${F('title', 'Form adı')}
        <div><label class="f">Giriş cümlesi ({merkez} ve {sinif} yerine formdakiler yazılır)</label><textarea data-k="intro">${esc(p.intro)}</textarea></div></div>
      <h2>BAKIMLAR</h2><div class="card grid">${F('bakimTitle', 'Bölüm başlığı')}${F('bakimWord', 'Satır kelimesi')}
        <div><label class="f">Bakım kalemleri (her satıra bir tane)</label><textarea data-l="bakim">${esc(p.bakim.join('\n'))}</textarea></div>${N('bakimOther', '"Diğer" satır sayısı')}</div>
      <h2>PARÇALAR</h2><div class="card grid">${F('parcaTitle', 'Bölüm başlığı')}${F('parcaWord', 'Satır kelimesi')}
        <div><label class="f">Parça kalemleri (her satıra bir tane)</label><textarea data-l="parca" style="min-height:180px">${esc(p.parca.join('\n'))}</textarea></div>${N('parcaOther', '"Diğer" satır sayısı')}</div>
      <h2>TESPİTLER VE İMZALAR</h2><div class="card grid">${F('tespitTitle', 'Tespit başlığı')}
        <div><label class="f">Not</label><textarea data-k="note">${esc(p.note)}</textarea></div>${N('tespitCount', 'Tespit satır sayısı')}
        ${F('sig1', '1. imza (öğretmen)')}${F('sig2', '2. imza (sen)')}</div>
      <div class="actions"><button class="primary big" id="savep">Kaydet</button>${id && places.length > 1 ? '<button class="danger" id="delp">Bu yeri sil</button>' : ''}</div>`;
    $('#logoIn').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const im = await createImageBitmap(f), s = Math.min(1, 400 / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      p.logo = c.toDataURL('image/png'); $('#logo').src = p.logo; $('#logo').style.display = ''; $('#nologo').hidden = false;
    };
    $('#nologo').onclick = () => { p.logo = null; $('#logo').style.display = 'none'; $('#nologo').hidden = true; };
    $('#savep').onclick = async () => {
      $$('[data-k]', main).forEach(el => p[el.dataset.k] = el.value.trim());
      $$('[data-n]', main).forEach(el => p[el.dataset.n] = Math.max(0, Math.min(20, parseInt(el.value, 10) || 0)));
      $$('[data-l]', main).forEach(el => p[el.dataset.l] = el.value.split('\n').map(s => s.trim()).filter(Boolean));
      if (!p.name) { toast('Yer adını yaz'); return; }
      if (!p.bakim.length && !p.parca.length) { toast('En az bir bakım ya da parça kalemi yaz'); return; }
      if (!p.id) p.id = 'pl_' + uid();
      await Store.put('places', p);
      places = await Store.getAll('places'); toast('Kaydedildi'); go('places');
    };
    if ($('#delp')) $('#delp').onclick = async () => {
      if (!(await ask(`<h3>${esc(p.name)} silinsin mi?</h3><p>Bu yere ait eski tutanaklar silinmez.</p>`, 'Sil', 'danger'))) return;
      await Store.del('places', p.id); places = await Store.getAll('places'); go('places');
    };
  }

  const VER = 'sf-v14'; // sw.js içindeki CACHE ile aynı olmalı
  async function vMe() {
    main.innerHTML = `<h1>Ayarlar</h1>
      <h2>SERVİS PERSONELİ (SEN)</h2><div class="card sig">
        <input id="sn" value="${esc(settings.staffName || '')}" placeholder="Ad-Soyad">
        <div id="sigArea"></div>
        <p class="muted small" style="margin:0">Bu imza her yeni forma otomatik gelir.</p></div>
      <h2>YEDEK</h2><div class="card"><p class="muted small" style="margin-top:0">Kayıtların sadece bu telefonda. Ayda bir yedek al ve Dosyalar'a (iCloud Drive) kaydet. Tablete geçince oradan yükle.</p>
        <div class="grid"><button class="primary" id="bk">Yedek al</button><label class="cam" style="aspect-ratio:auto;min-height:44px;flex-direction:row">Yedekten yükle<input type="file" accept=".json,application/json" id="rs"></label></div>
        <p class="muted small" id="usage" style="margin-bottom:0"></p></div>
      <p class="muted small pad">${visits.length} tutanak · Servis Formu · sürüm <span id="ver">${VER}</span></p>`;
    $('#sn').onchange = async e => { settings.staffName = e.target.value.trim(); await Store.setSetting('staffName', settings.staffName); toast('Kaydedildi'); };
    const area = $('#sigArea');
    const drawSig = () => {
      if (settings.staffSig) {
        area.innerHTML = `<div class="sigimg"><img src="${esc(settings.staffSig)}" alt="Kayıtlı imzan"></div><button class="ghost" id="ch">İmzayı değiştir</button>`;
        $('#ch').onclick = () => { area.innerHTML = '<canvas class="padc" id="pad3"></canvas><div class="grid"><button class="ghost" id="c3">Temizle</button><button class="primary" id="s3">İmzayı kaydet</button></div>'; bindPad(); };
      } else { area.innerHTML = '<canvas class="padc" id="pad3"></canvas><div class="grid"><button class="ghost" id="c3">Temizle</button><button class="primary" id="s3">İmzayı kaydet</button></div>'; bindPad(); }
    };
    const bindPad = () => {
      let val = ''; const pd = sigPad($('#pad3'), '', v => val = v);
      $('#c3').onclick = () => pd.clear();
      $('#s3').onclick = async () => { if (!val) { toast('Önce imza at'); return; } settings.staffSig = val; await Store.setSetting('staffSig', val); toast('İmzan kaydedildi'); drawSig(); };
    };
    drawSig();
    $('#bk').onclick = async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Hazırlanıyor…';
      try { await share(await Store.exportBackup(), `ServisFormu-Yedek_${today()}.json`); } catch (err) { toast('Yedek alınamadı'); }
      b.disabled = false; b.textContent = 'Yedek al';
    };
    $('#rs').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const r = await Store.importBackup(f);
        [places, visits] = await Promise.all([Store.getAll('places'), Store.getAll('visits')]);
        settings.staffName = await Store.getSetting('staffName'); settings.staffSig = await Store.getSetting('staffSig');
        modal(`<h3>Yedek yüklendi</h3><p>${r.added} tutanak eklendi${r.skipped ? `, ${r.skipped} tanesi zaten vardı` : ''}.</p>`, [{ t: 'Tamam', cls: 'primary' }]);
        vMe();
      } catch (err) { modal(`<h3>Yüklenemedi</h3><p>${esc(err.message)}</p>`, [{ t: 'Tamam', cls: 'primary' }]); }
    };
    try { const est = await navigator.storage.estimate(); $('#usage').textContent = `Kullanılan alan: ${(est.usage / 1048576).toFixed(1)} MB`; } catch (e) {}
  }

  // ---------- klavye açıkken alt menü gizlensin ----------
  const typing = el => el && el.matches && el.matches('input:not([type=file]):not([type=date]),textarea,select');
  document.addEventListener('focusin', e => { if (typing(e.target)) document.body.classList.add('kb'); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!typing(document.activeElement)) document.body.classList.remove('kb'); }, 120));

  // ---------- açılış ----------
  document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go); });
  $('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.v); };

  (async () => {
    try {
      await Store.open();
      [places, visits] = await Promise.all([Store.getAll('places'), Store.getAll('visits')]);
      settings = { staffName: await Store.getSetting('staffName'), staffSig: await Store.getSetting('staffSig') };
      draft = (await Store.getSetting('draft')) || null;
    } catch (e) {
      main.innerHTML = `<div class="card"><b>Uygulama açılamadı.</b><p class="muted">${esc(e.message || e)}</p></div>`; return;
    }
    go(draft ? 'new' : 'list');
  })();
}

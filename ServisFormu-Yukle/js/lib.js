// Saf mantık: DOM yok. Tarayıcıda ve testlerde aynı.
var Lib = (function () {
  const IZMIT_PLACE = {
    id: 'izmit',
    name: 'İzmit Belediyesi – İZMEK',
    header1: 'KADIN ve AİLE HİZMETLERİ MÜDÜRLÜĞÜ',
    header2: 'İZMEK',
    title: 'Dikiş Makinesi Bakım Tutanağı',
    title2: 'Dikiş Makinesi Yedek Parça Değişim Tutanağı',
    intro: '{merkez} Kurs Merkezi {sinif} sınıfında kullanılan dikiş makineleri için aşağıdaki işlemler yapılmıştır.',
    bakimTitle: 'MAKİNE BAKIMLARI',
    bakimWord: 'Bakım',
    bakim: ['Overlok Makinesi', 'Düz Dikiş Makinesi', 'Ütü'],
    bakimOther: 3,
    parcaTitle: 'PARÇA DEĞİŞİMLERİ',
    parcaWord: 'Değişim',
    parca: [
      'Overlok Makinesi Alt Bıçak', 'Overlok Makinesi Üst Bıçak', 'Overlok Makinesi Plaka',
      'Elmas Overlok Alt Bıçak', 'Elmas Overlok Üst Bıçak', 'Elmas Overlok Plaka',
      'Düz Dikiş Makinesi Plaka', 'Ampul'
    ],
    parcaOther: 2,
    tespitTitle: 'DEĞİŞİMİ GEREKEN MAKİNE-CİHAZ PARÇA TESPİTLERİ',
    note: 'NOT: (Makine ve cihazlara ait ihtiyaç duyulan yedek parçalar sözleşme kapsamı dışında olup, değişimi yapılmayacak ancak tespit edilip müdürlüğe bilgi verilecektir).',
    tespitCount: 5,
    sig1: 'Usta Öğretici',
    sig2: 'Servis Personeli',
    logo: null
  };

  const rows = (names, others) =>
    names.map(n => ({ name: n, count: 0, other: false }))
      .concat(Array.from({ length: others | 0 }, () => ({ name: '', count: 0, other: true })));

  function newDraft(place, todayISO) {
    return {
      kind: 'tespit', placeId: place.id, date: todayISO, merkez: '', sinif: '',
      bakim: rows(place.bakim, place.bakimOther),
      parca: rows(place.parca, place.parcaOther),
      tespit: Array.from({ length: place.tespitCount | 0 }, () => ''),
      teacherName: '', teacherSig: '', staffName: '', staffSig: '',
      photos: []
    };
  }

  // Eski kayıtlarda kind yok: onlar tamir sayılır.
  const isTespit = v => !!v && v.kind === 'tespit';

  // Tespitten tamir taslağı: imzalar ve fotoğraflar hariç her şey kopyalanır.
  function tamirFromTespit(t, todayISO) {
    const c = x => JSON.parse(JSON.stringify(x));
    return {
      kind: 'tamir', tespitId: t.id, placeId: t.placeId, date: todayISO,
      merkez: t.merkez || '', sinif: t.sinif || '',
      bakim: c(t.bakim || []), tespit: c(t.tespit || []),
      parca: (t.parca || []).map(r => ({ name: r.other ? '' : r.name, count: 0, other: !!r.other })),
      teacherName: t.teacherName || '', teacherSig: '', staffName: '', staffSig: '',
      photos: []
    };
  }

  // Hangi bölümler kâğıtta var: tespit = bakımlar + değişimi gereken parçalar,
  // tamir = sadece parça değişimleri, eski kayıt = hepsi.
  const sections = v => ({ bakim: !v || v.kind !== 'tamir', parca: !v || v.kind !== 'tespit', tespit: !v || v.kind !== 'tamir' });

  // Toplamlar için: tespit ile ondan geçilen tamir tek ziyaret. Bakım tespitten, parça tamirden;
  // her kayıt sadece kendi kâğıdındaki bölümü sayar.
  function mergePairs(visits) {
    const c = x => JSON.parse(JSON.stringify(x));
    const zero = rows => (rows || []).map(r => Object.assign({}, r, { count: 0 }));
    const own = v => { const o = c(v), s = sections(v); if (!s.bakim) o.bakim = zero(o.bakim); if (!s.parca) o.parca = zero(o.parca); return o; };
    const byId = new Map(visits.map(v => [v.id, v]));
    const out = [];
    for (const v of visits) {
      if (v.kind === 'tamir' && v.tespitId && byId.has(v.tespitId) && isTespit(byId.get(v.tespitId))) continue;
      if (isTespit(v)) {
        const m = visits.find(x => x.kind === 'tamir' && x.tespitId === v.id);
        if (m) { const o = own(m); o.bakim = c(v.bakim || []); out.push(o); continue; }
      }
      out.push(own(v));
    }
    return out;
  }

  // İçeride tespit = Bakım tutanağı (tarihli), tamir = Yedek Parça Değişim tutanağı (tarihsiz).
  const isParca = v => !!v && v.kind === 'tamir';
  const kindLabel = v => (isParca(v) ? 'Yedek Parça' : 'Bakım');
  const formTitle = (v, P) => (isParca(v) ? (P.title2 || IZMIT_PLACE.title2) : (P.title || ''));

  function validate(d) {
    const m = [];
    if (!d.photos || !d.photos.length) m.push('foto');
    if (!isParca(d) && !d.date) m.push('Tarih');
    if (!String(d.merkez || '').trim()) m.push('Kurs merkezi');
    if (!d.teacherSig) m.push('Usta öğretici imzası');
    if (!d.staffSig) m.push('Servis personeli imzası');
    return m;
  }

  const rowName = r => (r.other ? (String(r.name || '').trim() || 'Diğer') : r.name);
  const num = n => Math.max(0, Math.floor(+n || 0));

  function totals(visits) {
    const t = { visits: visits.length, bakimSum: 0, parcaSum: 0, bakim: new Map(), parca: new Map() };
    for (const v of visits) {
      for (const k of ['bakim', 'parca']) {
        for (const r of v[k] || []) {
          const c = num(r.count);
          if (!c) continue;
          const n = rowName(r);
          t[k].set(n, (t[k].get(n) || 0) + c);
          t[k + 'Sum'] += c;
        }
      }
    }
    return t;
  }

  function fmtDate(iso, sep) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    sep = sep || '.';
    return d + sep + m + sep + y;
  }

  // Tek tür (bakım ya da parça) için satır tablosu: başlık, kayıt başına satır, TOPLAM.
  function itemTable(recs, k, totalLabel, extraHead, extraFn) {
    const sorted = recs.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const keys = [];
    for (const v of sorted) for (const r of v[k] || []) {
      const n = rowName(r);
      if ((!r.other || num(r.count)) && !keys.includes(n)) keys.push(n);
    }
    const head = ['Tarih', 'Yer', 'Kurs Merkezi', 'Sınıf', 'Usta Öğretici', 'Servis Personeli'].concat(keys, [totalLabel], extraHead);
    const rows = [head], tot = keys.map(() => 0), extraTot = extraHead.map(() => '');
    let sum = 0;
    for (const v of sorted) {
      const per = keys.map(() => 0);
      for (const r of v[k] || []) { const i = keys.indexOf(rowName(r)); if (i >= 0) per[i] += num(r.count); }
      const sv = per.reduce((a, b) => a + b, 0);
      per.forEach((c, i) => tot[i] += c); sum += sv;
      const ex = extraFn(v);
      ex.forEach((x, i) => { if (typeof x === 'number') extraTot[i] = (+extraTot[i] || 0) + x; });
      rows.push([fmtDate(v.date), (v.place && v.place.name) || '', v.merkez || '', v.sinif || '',
        v.teacherName || '', v.staffName || ''].concat(per, [sv], ex));
    }
    rows.push(['TOPLAM', '', '', '', '', ''].concat(tot, [sum], extraTot));
    return { rows, keys, tot, sum };
  }
  const tesLines = v => (v.tespit || []).filter(x => String(x).trim()).join(' | ');
  function kursTable(recs, k, label) {
    const km = byMerkez(recs);
    return [['Kurs Merkezi', 'Sınıf sayısı', 'Ziyaret', label]]
      .concat(km.map(r => [r.merkez, r.siniflar, r.visits, r[k]]),
        [['TOPLAM', km.reduce((a, r) => a + r.siniflar, 0), km.reduce((a, r) => a + r.visits, 0), km.reduce((a, r) => a + r[k], 0)]]);
  }

  // Bakım Excel'i: tespitler ve eski kayıtlar
  function bakimSheets(visits) {
    const recs = visits.filter(v => sections(v).bakim);
    return {
      bakimlar: itemTable(recs, 'bakim', 'Toplam Bakım', ['Değişimi gereken parçalar'], v => [tesLines(v)]).rows,
      kurslar: kursTable(recs, 'bakim', 'Bakım')
    };
  }

  // Yedek parça Excel'i: tamirler ve eski kayıtlar
  function parcaSheets(visits) {
    const recs = visits.filter(v => sections(v).parca);
    const t = itemTable(recs, 'parca', 'Toplam Parça', ['Değişimi gereken parçalar', 'Fotoğraf'], v => [tesLines(v), (v.photos || []).length]);
    return {
      parcalar: t.rows,
      ozet: [['Parça', 'Adet']].concat(t.keys.map((n, i) => [n, t.tot[i]]).filter(r => r[1]), [['TOPLAM', t.sum]]),
      kurslar: kursTable(recs, 'parca', 'Parça')
    };
  }

  function pdfName(v) {
    const clean = x => String(x || '').trim().replace(/[\\/:*?"<>|]/g, '-');
    const parts = [clean(v.merkez) + ' Kurs Merkezi'];
    if (clean(v.sinif)) parts.push(clean(v.sinif));
    if (isParca(v)) parts.push('Yedek Parça'); else parts.push('Bakım', fmtDate(v.date));
    return parts.join(' - ') + '.pdf';
  }

  function byMerkez(visits) {
    const m = new Map();
    for (const v of visits) {
      const name = String(v.merkez || '').trim(), key = name.toLocaleLowerCase('tr');
      const r = m.get(key) || { merkez: name, sinifSet: new Set(), visits: 0, bakim: 0, parca: 0 };
      const sn = String(v.sinif || '').trim().toLocaleLowerCase('tr');
      if (sn) r.sinifSet.add(sn);
      const t = totals([v]);
      r.visits++; r.bakim += t.bakimSum; r.parca += t.parcaSum;
      m.set(key, r);
    }
    return [...m.values()].map(r => ({ merkez: r.merkez, siniflar: r.sinifSet.size, visits: r.visits, bakim: r.bakim, parca: r.parca }))
      .sort((a, b) => b.visits - a.visits || a.merkez.localeCompare(b.merkez, 'tr'));
  }

  function fillIntro(tpl, merkez, sinif) {
    return String(tpl || '').split('{merkez}').join(merkez || '……………').split('{sinif}').join(sinif || '……………');
  }

  function safeName(s) {
    const map = { ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U' };
    return String(s || '').replace(/[çÇğĞıİöÖşŞüÜ]/g, c => map[c])
      .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function buildPdf(pages) {
    const enc = new TextEncoder();
    const parts = [], offs = [];
    let len = 0;
    const push = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, body) => { offs[n] = len; push(n + ' 0 obj\n'); body(); push('\nendobj\n'); };
    const PW = 595.28, PH = 841.89, n = pages.length;
    push('%PDF-1.4\n');
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    const kids = pages.map((_, i) => (3 + i * 3) + ' 0 R').join(' ');
    obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));
    pages.forEach((p, i) => {
      const pg = 3 + i * 3, ct = pg + 1, im = pg + 2;
      obj(pg, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`));
      const s = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
      obj(ct, () => push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`));
      obj(im, () => {
        push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
        push(p.jpeg);
        push('\nendstream');
      });
    });
    const total = 2 + n * 3, xref = len;
    let x = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    push(x + `trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len);
    let o = 0;
    for (const b of parts) { out.set(b, o); o += b.length; }
    return out;
  }

  function mergeBackup(existing, incoming) {
    const have = new Set(existing.map(x => x.id));
    const added = [];
    let skipped = 0;
    for (const x of incoming || []) {
      if (!x || !x.id) continue;
      if (have.has(x.id)) skipped++; else { have.add(x.id); added.push(x); }
    }
    return { added, skipped };
  }

  return { IZMIT_PLACE, newDraft, validate, totals, bakimSheets, parcaSheets, fillIntro, fmtDate, safeName, buildPdf, mergeBackup, rowName, pdfName, byMerkez, isTespit, tamirFromTespit, sections, mergePairs, isParca, kindLabel, formTitle };
})();

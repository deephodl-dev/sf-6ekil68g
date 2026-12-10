// IndexedDB: places, visits, photos {id, blob}, settings {k, v}
var Store = (function () {
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('servis-formu', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('places', { keyPath: 'id' });
        db.createObjectStore('visits', { keyPath: 'id' });
        db.createObjectStore('photos', { keyPath: 'id' });
        db.createObjectStore('settings', { keyPath: 'k' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }).then(async db => {
      try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
      const places = await tx(db, 'places', 'readonly', s => s.getAll());
      if (!places.length) await tx(db, 'places', 'readwrite', s => s.put(Lib.IZMIT_PLACE));
      return db;
    });
    return dbp;
  }
  function tx(db, store, mode, fn) {
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('abort'));
    });
  }
  const run = (store, mode, fn) => open().then(db => tx(db, store, mode, fn));
  const getAll = store => run(store, 'readonly', s => s.getAll());
  const put = (store, obj) => run(store, 'readwrite', s => s.put(obj));
  const del = (store, id) => run(store, 'readwrite', s => s.delete(id));
  const getPhoto = id => run('photos', 'readonly', s => s.get(id)).then(r => r && r.blob);
  const putPhoto = (id, blob) => put('photos', { id, blob });
  const getSetting = k => run('settings', 'readonly', s => s.get(k)).then(r => (r ? r.v : undefined));
  const setSetting = (k, v) => put('settings', { k, v });

  const blobToDataURL = b => new Promise((res, rej) => {
    const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsDataURL(b);
  });
  const dataURLToBlob = async u => (await fetch(u)).blob();

  async function exportBackup() {
    const [places, visits, photos] = await Promise.all([getAll('places'), getAll('visits'), getAll('photos')]);
    const out = {
      app: 'servis-formu', version: 1, created: new Date().toISOString(),
      places, visits,
      settings: { staffName: await getSetting('staffName'), staffSig: await getSetting('staffSig') },
      photos: []
    };
    for (const p of photos) out.photos.push({ id: p.id, data: await blobToDataURL(p.blob) });
    return new Blob([JSON.stringify(out)], { type: 'application/json' });
  }

  async function importBackup(file) {
    const data = JSON.parse(await file.text());
    if (!data || data.app !== 'servis-formu') throw new Error('Bu dosya bir Servis Formu yedeği değil.');
    const [places, visits, photos] = await Promise.all([getAll('places'), getAll('visits'), getAll('photos')]);
    const mp = Lib.mergeBackup(places, data.places), mv = Lib.mergeBackup(visits, data.visits),
      mf = Lib.mergeBackup(photos, data.photos);
    for (const p of mp.added) await put('places', p);
    for (const f of mf.added) await putPhoto(f.id, await dataURLToBlob(f.data));
    for (const v of mv.added) await put('visits', v);
    if (data.settings) {
      if (data.settings.staffName && !(await getSetting('staffName'))) await setSetting('staffName', data.settings.staffName);
      if (data.settings.staffSig && !(await getSetting('staffSig'))) await setSetting('staffSig', data.settings.staffSig);
    }
    return { added: mv.added.length, skipped: mv.skipped, places: mp.added.length };
  }

  return { open, getAll, put, del, getPhoto, putPhoto, getSetting, setSetting, exportBackup, importBackup };
})();

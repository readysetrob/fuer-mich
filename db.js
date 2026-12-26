// Kleine IndexedDB-Hülle. Alles bleibt auf dem Gerät.
const DB = (() => {
  const NAME = 'fuer-mich', VERSION = 1;
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('moods')) db.createObjectStore('moods', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('journal')) db.createObjectStore('journal', { keyPath: 'date' });
        if (!db.objectStoreNames.contains('breaths')) db.createObjectStore('breaths', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'date' });
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'k' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const out = fn(t.objectStore(store));
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : undefined);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  return {
    all: async (store) => { const db = await open(); return req(db.transaction(store).objectStore(store).getAll()); },
    get: async (store, key) => { const db = await open(); return req(db.transaction(store).objectStore(store).get(key)); },
    put: (store, val) => tx(store, 'readwrite', (s) => s.put(val)),
    del: (store, key) => tx(store, 'readwrite', (s) => s.delete(key)),
    clear: (store) => tx(store, 'readwrite', (s) => s.clear()),
    // Schreibt in mehrere Speicher in einer einzigen Transaktion: ganz oder gar nicht.
    putAll: async (stores) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction(Object.keys(stores), 'readwrite');
        t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
        try { Object.keys(stores).forEach((n) => stores[n].forEach((v) => t.objectStore(n).put(v))); } catch (e) { rej(e); t.abort(); }
      });
    },
    getKV: async (k, d) => { const r = await DB.get('kv', k); return r ? r.v : d; },
    setKV: (k, v) => DB.put('kv', { k, v })
  };
})();

// Keeps everything in this phone's own browser storage. Nothing is sent anywhere.
const DB = "day-log", STORE = "kv", KEY = "data", PHOTO = "photo";

let db = null;
function open() {
  if (db) return db;
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      db = req.result;
      db.onclose = db.onversionchange = () => { db?.close(); db = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Storage is busy"));
  });
}

function transact(database, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction(STORE, mode);
    const req = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error("Couldn't save"));
  });
}

// The connection stays open so a save starts the moment she taps, even if the app is closed right after.
// The database itself runs overlapping saves in the order they were made.
async function run(mode, action) {
  if (db) {
    try { return await transact(db, mode, action); } catch (e) { if (e?.name !== "InvalidStateError") throw e; db = null; }
  }
  return transact(await open(), mode, action);
}

export const phoneStore = () => ({
  load: () => run("readonly", s => s.get(KEY)),
  save: data => run("readwrite", s => s.put(data, KEY)),
  clear: () => run("readwrite", s => s.clear()),
  // Her background photo is kept beside the entries, so saving an entry never has to rewrite it.
  loadPhoto: () => run("readonly", s => s.get(PHOTO)),
  savePhoto: photo => run("readwrite", s => (photo ? s.put(photo, PHOTO) : s.delete(PHOTO))),
});

export const sampleStore = () => ({ load: async () => undefined, save: async () => {}, clear: async () => {}, loadPhoto: async () => undefined, savePhoto: async () => {} });

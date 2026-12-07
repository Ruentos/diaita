import { openDiaitaDb, SCHEMA } from './db.js';

export const repo = {
  async get(store, key) { return (await openDiaitaDb()).get(store, key); },
  async put(store, value) { await (await openDiaitaDb()).put(store, value); return value; },
  async del(store, key) { return (await openDiaitaDb()).delete(store, key); },
  async all(store) { return (await openDiaitaDb()).getAll(store); },
  async clear(store) { return (await openDiaitaDb()).clear(store); },

  /** Éléments dont la date est entre from et to inclus, triés par date. */
  async byDateRange(store, from, to) {
    const db = await openDiaitaDb();
    const def = SCHEMA[store];
    if (def.dateIndex) return db.getAllFromIndex(store, 'date', IDBKeyRange.bound(from, to));
    if (Array.isArray(def.keyPath)) return db.getAll(store, IDBKeyRange.bound([from], [to, []]));
    return db.getAll(store, IDBKeyRange.bound(from, to));
  },
};

export async function getMeta(key) {
  return (await repo.get('meta', key))?.value;
}
export async function setMeta(key, value) {
  await repo.put('meta', { key, value });
  return value;
}

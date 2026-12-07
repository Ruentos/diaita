import { openDB, deleteDB } from 'idb';

export const DB_NAME = 'diaita';
export const DB_VERSION = 1;

// store -> { keyPath, dateIndex }
export const SCHEMA = {
  meta: { keyPath: 'key' },
  programs: { keyPath: 'id' },
  exercises: { keyPath: 'id' },
  workouts: { keyPath: 'id', dateIndex: true },
  cardio: { keyPath: 'id', dateIndex: true },
  steps: { keyPath: 'date' },
  foods: { keyPath: 'id' },
  mealPlan: { keyPath: ['date', 'moment'] },
  mealLog: { keyPath: ['date', 'moment'] },
  weighIns: { keyPath: 'date' },
  measures: { keyPath: 'date' },
};
export const STORES = Object.keys(SCHEMA);

let dbPromise = null;

export function openDiaitaDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // Migrations : ajouter un bloc `if (oldVersion < N)` par nouvelle version.
        if (oldVersion < 1) {
          for (const [name, def] of Object.entries(SCHEMA)) {
            const s = db.createObjectStore(name, { keyPath: def.keyPath });
            if (def.dateIndex) s.createIndex('date', 'date');
          }
        }
      },
    });
  }
  return dbPromise;
}

/** Demande au navigateur de ne pas effacer les données. */
export async function requestPersist() {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}

export async function _resetForTests() {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
  await deleteDB(DB_NAME);
}

/** Ferme la connexion sans effacer : simule une réouverture de l'app. */
export async function _closeForTests() {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
}

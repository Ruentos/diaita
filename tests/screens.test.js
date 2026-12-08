import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';

// Chaque écran doit au moins se charger : une erreur de syntaxe laisserait l'app vide.
const screens = import.meta.glob('../src/screens/*.js');

describe('écrans', () => {
  it('il y a des écrans', () => { expect(Object.keys(screens).length).toBeGreaterThan(8); });
  for (const [path, load] of Object.entries(screens)) it(`${path.split('/').pop()} se charge`, async () => {
    const m = await load();
    expect(Object.keys(m).length).toBeGreaterThan(0);
  });
});

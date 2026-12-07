import { describe, it, expect } from 'vitest';
import { routes } from '../src/router.js';

describe('routes', () => {
  it('expose les cinq onglets dans l\'ordre', () => {
    expect(routes.map(r => r.label)).toEqual(['Accueil', 'Séances', 'Repas', 'Corps', 'Stats']);
  });
});

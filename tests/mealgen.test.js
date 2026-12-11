import { describe, it, expect } from 'vitest';
import { generateWeek, fixedMoments, mealTarget, planningTarget, DEFAULT_POOL } from '../src/domain/mealgen.js';
import { FOODS } from '../src/data/foods.js';
import { eachDay } from '../src/domain/dates.js';

const it_ = (foodId, cat, kcal, extra = {}) => ({ foodId, name: foodId, qty: 1, kcal, qtyLabel: '1', cat, ...extra });
const POOL = [
  it_('poulet', 'prot', 160), it_('thon', 'prot', 115, { maxWeek: 3 }), it_('steak', 'prot', 125, { maxWeek: 2 }), it_('oeuf', 'prot', 225),
  it_('riz', 'base', 260), it_('pates', 'base', 290), it_('lentilles', 'base', 230),
  it_('courgettes', 'veg', 30), it_('carottes', 'veg', 35), it_('betterave', 'veg', 45),
  it_('avocat', 'fat', 160, { maxWeek: 4 }),
];
const DAYS = eachDay('2026-12-14', '2026-12-20');
const MOMENTS = ['déjeuner', 'dîner'];
const gen = (o = {}) => generateWeek({ pool: POOL, days: DAYS, moments: MOMENTS, seed: 7, ...o });
const find = (out, date, moment) => out.find(e => e.date === date && e.moment === moment);
const of = (entry, cat) => entry.items.filter(i => POOL.find(p => p.foodId === i.foodId)?.cat === cat).map(i => i.foodId);

describe('générateur de semaine', () => {
  it('chaque repas a une protéine, un féculent ou une légumineuse et un légume', () => {
    const out = gen();
    expect(out).toHaveLength(14);
    for (const e of out) {
      expect(of(e, 'prot')).toHaveLength(1);
      expect(of(e, 'base')).toHaveLength(1);
      expect(of(e, 'veg')).toHaveLength(1);
    }
  });

  it('jamais la même protéine au même repas deux jours de suite', () => {
    const out = gen();
    for (const m of MOMENTS) for (let k = 1; k < DAYS.length; k++) {
      expect(of(find(out, DAYS[k], m), 'prot')[0]).not.toBe(of(find(out, DAYS[k - 1], m), 'prot')[0]);
    }
  });

  it('midi et soir d’un même jour : protéines différentes', () => {
    const out = gen();
    for (const d of DAYS) expect(of(find(out, d, 'déjeuner'), 'prot')[0]).not.toBe(of(find(out, d, 'dîner'), 'prot')[0]);
  });

  it('respecte le maximum par semaine (viande rouge 2, thon 3)', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const out = gen({ seed });
      const n = id => out.flatMap(e => e.items).filter(i => i.foodId === id).length;
      expect(n('steak')).toBeLessThanOrEqual(2);
      expect(n('thon')).toBeLessThanOrEqual(3);
    }
  });

  it('même graine, même semaine ; autre graine, autre semaine', () => {
    expect(gen({ seed: 3 })).toEqual(gen({ seed: 3 }));
    const sig = o => o.map(e => e.items.map(i => i.foodId).join()).join('|');
    expect(sig(gen({ seed: 3 }))).not.toBe(sig(gen({ seed: 4 })));
  });

  it('ajuste la portion de féculent pour viser les calories du repas', () => {
    const out = gen({ mealKcal: 650 });
    for (const e of out) {
      const total = e.items.reduce((t, i) => t + i.kcal, 0);
      expect(total).toBeGreaterThan(450);
      expect(total).toBeLessThan(850);
    }
  });

  it('le total du jour tombe près de l’objectif (le soir rattrape le midi)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const out = gen({ mealKcal: 900, seed });
      for (const d of DAYS) {
        const tot = out.filter(e => e.date === d).flatMap(e => e.items).reduce((t, i) => t + i.kcal, 0);
        expect(Math.abs(tot - 1800)).toBeLessThanOrEqual(60);
      }
    }
  });

  it('ajoute le bon gras quand la portion de féculent ne suffit pas', () => {
    const out = gen({ mealKcal: 1100 });
    expect(out.some(e => e.items.some(i => i.foodId === 'avocat'))).toBe(true);
  });

  it('avec une seule protéine, génère quand même plutôt que d’échouer', () => {
    const pool = POOL.filter(p => p.cat !== 'prot' || p.foodId === 'poulet');
    const out = generateWeek({ pool, days: DAYS, moments: MOMENTS, seed: 1 });
    expect(out).toHaveLength(14);
    expect(out.every(e => e.items.some(i => i.foodId === 'poulet'))).toBe(true);
  });

  it('sans protéine ou sans légume, le repas garde ce qui existe', () => {
    const pool = POOL.filter(p => p.cat === 'base');
    const out = generateWeek({ pool, days: DAYS, moments: MOMENTS, seed: 1 });
    expect(out.every(e => e.items.length === 1)).toBe(true);
  });
});

describe('repas fixes (petit-déj)', () => {
  const bf = { date: '2026-12-09', moment: 'petit-déj', items: [it_('skyr', 'x', 95), it_('banane', 'x', 105), it_('miel', 'x', 60), it_('muesli', 'x', 190)] };
  it('recopie le dernier petit-déj prévu, avec toutes ses lignes, sur les jours sans petit-déj', () => {
    const week = [{ date: '2026-12-16', moment: 'petit-déj', items: [it_('croissant', 'x', 240)] }];
    const out = fixedMoments({ days: DAYS, moments: ['petit-déj'], weekPlans: week, previousPlans: [bf] });
    expect(out).toHaveLength(6);
    expect(out.every(e => e.items.length === 4)).toBe(true);
    expect(out.some(e => e.date === '2026-12-16')).toBe(false);
  });
  it('rien à recopier si aucun petit-déj n’a jamais été prévu', () => {
    expect(fixedMoments({ days: DAYS, moments: ['petit-déj'], weekPlans: [], previousPlans: [] })).toEqual([]);
  });
});

describe('objectif par repas', () => {
  it('objectif du jour moins les repas fixes, partagé entre les repas générés', () => {
    expect(mealTarget(2000, 450, 2)).toBe(775);
  });
  it('sans objectif connu : pas d’ajustement', () => {
    expect(mealTarget(null, 450, 2)).toBeNull();
  });
});

describe('ingrédients de départ', () => {
  it('tous existent dans les aliments courants, avec une catégorie', () => {
    for (const p of DEFAULT_POOL) {
      expect(FOODS.some(f => f.id === p.foodId)).toBe(true);
      expect(['prot', 'base', 'veg', 'fat']).toContain(p.cat);
      expect(p.kcal).toBeGreaterThan(0);
    }
  });
  it('reprend ta liste : haricots rouges, coco, courgettes, betterave, carottes râpées, soupe', () => {
    const names = DEFAULT_POOL.map(p => p.name.toLowerCase()).join(' | ');
    for (const w of ['haricots rouges', 'coco', 'courgette', 'betterave', 'carottes râpées', 'soupe', 'ravioli']) expect(names).toContain(w);
  });
});

describe('objectif pour planifier la semaine', () => {
  const day = (target, steps, extra = {}) => ({ steps, cardioLogs: [], workouts: [], summary: { complete: true, target }, ...extra });
  it('moyenne des jours où l’activité a été notée', () => {
    expect(planningTarget([day(2400, 11000), day(2600, 9000, { cardioLogs: [{}] })])).toBe(2500);
  });
  it('ignore les jours sans pas notés (dépense sous-estimée)', () => {
    expect(planningTarget([day(2400, 11000), day(1600, null)])).toBe(2400);
  });
  it('compte un jour sans pas mais avec cardio', () => {
    expect(planningTarget([day(2400, 11000), day(2800, null, { cardioLogs: [{}] })])).toBe(2600);
  });
  it('aucun jour exploitable : null', () => {
    expect(planningTarget([day(1600, null), { steps: 5000, cardioLogs: [], workouts: [], summary: { complete: false, target: null } }])).toBeNull();
  });
});

describe('viandes rouges : une limite commune', () => {
  it('bavette, onglet et pavé partagent le maximum de 2 par semaine', () => {
    const pool = [
      it_('poulet', 'prot', 130), it_('oeuf', 'prot', 225),
      it_('bavette', 'prot', 210, { maxWeek: 2, group: 'viande rouge' }),
      it_('onglet', 'prot', 195, { maxWeek: 2, group: 'viande rouge' }),
      it_('pave', 'prot', 190, { maxWeek: 2, group: 'viande rouge' }),
      it_('riz', 'base', 260), it_('courgettes', 'veg', 35), it_('carottes', 'veg', 35),
    ];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const out = generateWeek({ pool, days: DAYS, moments: MOMENTS, seed });
      const red = out.flatMap(e => e.items).filter(i => ['bavette', 'onglet', 'pave'].includes(i.foodId));
      expect(red.length).toBeLessThanOrEqual(2);
    }
  });
});

describe('aliments de départ corrigés', () => {
  const byName = n => DEFAULT_POOL.find(p => p.name.toLowerCase().includes(n));
  it('blanc de poulet : 116 g pour 130 kcal', () => {
    expect(byName('blanc de poulet').kcal).toBe(130);
    expect(byName('blanc de poulet').qtyLabel).toContain('116 g');
  });
  it('viande rouge : bavette, onglet et pavé, pas de steak haché', () => {
    for (const n of ['bavette', 'onglet', 'pavé']) expect(byName(n)?.group).toBe('viande rouge');
    expect(byName('steak haché')).toBeUndefined();
  });
  it('riz, pâtes, lentilles : le libellé dit cuit et donne le poids cru', () => {
    for (const n of ['riz', 'pâtes', 'lentilles']) expect(byName(n).qtyLabel).toMatch(/cuit.*cru|cru.*cuit/);
  });
});

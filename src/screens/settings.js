import { h, toast } from '../ui/dom.js';
import { field, numField, segmented, chips, header, card } from '../ui/components.js';
import { getProfile, saveProfile } from '../state.js';
import { todayKey } from '../domain/dates.js';
import { fmt } from '../domain/num.js';
import { navigate } from '../router.js';
import { WEEKDAYS } from './onboarding.js';
import { backupSection } from './backup.js';

export async function render(app) {
  const p = await getProfile();
  const today = todayKey();
  const save = async patch => { await saveProfile(patch); Object.assign(p, patch); };
  const adv = { ...p.advanced };
  const saveAdv = () => save({ advanced: { ...adv } });

  const momentsInput = h('input', { value: p.moments.join(', ') });
  momentsInput.addEventListener('change', () => {
    const m = momentsInput.value.split(',').map(s => s.trim()).filter(Boolean);
    if (m.length) save({ moments: m });
  });

  app.append(
    header('Réglages', { back: () => navigate('accueil') }),
    h('h2', {}, 'Profil'),
    field('Sexe', segmented({ options: [{ value: 'h', label: 'Homme' }, { value: 'f', label: 'Femme' }], value: p.sex, onChange: v => save({ sex: v }) })),
    field('Année de naissance', numField({ value: p.birthYear, decimals: 0, plain: true, onChange: v => v && save({ birthYear: v }) })),
    field('Taille (cm)', numField({ value: p.heightCm, decimals: 0, onChange: v => v && save({ heightCm: v }) })),

    h('h2', {}, 'Objectifs'),
    field('Déficit visé (kcal/jour)', numField({ value: p.deficit, decimals: 0, onChange: v => save({ deficit: v ?? 0 }) })),
    h('div', { class: 'grid2' },
      field('Protéines min. (g/jour)', numField({ value: p.protein.min, decimals: 0, onChange: v => v > 0 && save({ protein: { ...p.protein, min: (p.protein.min = v) } }) })),
      field('Protéines max. (g/jour)', numField({ value: p.protein.max, decimals: 0, onChange: v => v > 0 && save({ protein: { ...p.protein, max: (p.protein.max = v) } }) }))),
    field('Séances de muscu par semaine', numField({ value: p.sessionsPerWeek, decimals: 0, onChange: v => save({ sessionsPerWeek: v ?? 0 }) })),
    field('Cardio par semaine (minutes)', numField({ value: p.cardioMinPerWeek, decimals: 0, onChange: v => save({ cardioMinPerWeek: v ?? 0 }) })),
    field('Repos entre séries (secondes)', numField({ value: p.restSecDefault, decimals: 0, onChange: v => v && save({ restSecDefault: v }) })),
    field('Hausse de charge proposée (kg)', numField({ value: p.stepKgDefault, decimals: 2, onChange: v => v > 0 && save({ stepKgDefault: v }) })),
    field('Jour de pesée', chips({ options: WEEKDAYS, value: p.weighDay, onChange: v => save({ weighDay: v }) })),
    field('Moments de repas (séparés par des virgules)', momentsInput),

    h('h2', {}, 'Réglages avancés'),
    h('p', { class: 'small muted' }, 'À ne toucher que si tu sais pourquoi. Ils servent aux estimations de calories.'),
    field('Intensité muscu (MET)', numField({ value: adv.metStrength, decimals: 1, onChange: v => { if (v) { adv.metStrength = v; saveAdv(); } } })),
    field('Coefficient de foulée (× taille)', numField({ value: adv.strideFactor, decimals: 3, onChange: v => { if (v) { adv.strideFactor = v; saveAdv(); } } })),
    field('Correction du maintien (1 = aucune)', numField({ value: adv.maintenanceFactor, decimals: 3, onChange: v => { if (v) { adv.maintenanceFactor = v; saveAdv(); } } })),

    await backupSection(),
  );
}

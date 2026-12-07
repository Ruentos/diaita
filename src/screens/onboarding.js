import { h } from '../ui/dom.js';
import { field, numField, segmented, chips } from '../ui/components.js';
import { saveProfile } from '../state.js';
import { repo } from '../db/repo.js';
import { requestPersist } from '../db/db.js';
import { todayKey } from '../domain/dates.js';
import { navigate } from '../router.js';

export const WEEKDAYS = [
  { value: 1, label: 'Lun' }, { value: 2, label: 'Mar' }, { value: 3, label: 'Mer' }, { value: 4, label: 'Jeu' },
  { value: 5, label: 'Ven' }, { value: 6, label: 'Sam' }, { value: 0, label: 'Dim' },
];

export async function render(app) {
  const d = { sex: 'h', birthYear: null, heightCm: null, kg: null, deficit: 500, sessionsPerWeek: 4, cardioMinPerWeek: 150, weighDay: 1,
    steps: { start: 10000, target: 15000, step: 1000, everyWeeks: 2 } };
  let step = 0;

  const screens = [
    () => [
      h('h1', {}, 'Bienvenue dans Diaita'),
      h('p', { class: 'muted' }, 'Quatre infos pour estimer tes calories. Elles restent sur ton téléphone.'),
      field('Sexe', segmented({ options: [{ value: 'h', label: 'Homme' }, { value: 'f', label: 'Femme' }], value: d.sex, onChange: v => (d.sex = v) })),
      field('Année de naissance', numField({ value: d.birthYear, decimals: 0, plain: true, placeholder: '1990', onChange: v => (d.birthYear = v) })),
      field('Taille (cm)', numField({ value: d.heightCm, decimals: 0, placeholder: '178', onChange: v => (d.heightCm = v) })),
      field('Poids actuel (kg)', numField({ value: d.kg, decimals: 1, placeholder: '82,5', onChange: v => (d.kg = v) })),
    ],
    () => [
      h('h1', {}, 'Tes objectifs'),
      field('Déficit visé (kcal par jour)', numField({ value: d.deficit, decimals: 0, onChange: v => (d.deficit = v ?? 0) })),
      h('p', { class: 'small muted', style: { marginTop: '-6px' } }, '500 kcal/jour ≈ 0,5 kg perdu par semaine. Mets 0 pour maintenir.'),
      field('Séances de muscu par semaine', numField({ value: d.sessionsPerWeek, decimals: 0, onChange: v => (d.sessionsPerWeek = v ?? 0) })),
      field('Cardio par semaine (minutes)', numField({ value: d.cardioMinPerWeek, decimals: 0, onChange: v => (d.cardioMinPerWeek = v ?? 0) })),
      field('Jour de pesée', chips({ options: WEEKDAYS, value: d.weighDay, onChange: v => (d.weighDay = v) })),
    ],
    () => [
      h('h1', {}, 'Tes pas'),
      h('p', { class: 'muted' }, 'L\'objectif monte petit à petit jusqu\'à ta cible.'),
      field('Objectif de départ', numField({ value: d.steps.start, decimals: 0, onChange: v => (d.steps.start = v ?? 10000) })),
      field('Cible finale', numField({ value: d.steps.target, decimals: 0, onChange: v => (d.steps.target = v ?? 15000) })),
      field('Palier', numField({ value: d.steps.step, decimals: 0, onChange: v => (d.steps.step = v ?? 1000) })),
      field('Toutes les (semaines)', numField({ value: d.steps.everyWeeks, decimals: 0, onChange: v => (d.steps.everyWeeks = v ?? 2) })),
    ],
  ];

  const errorBox = h('p', { class: 'warn small' });
  const draw = () => {
    app.innerHTML = '';
    errorBox.textContent = '';
    app.append(...screens[step](), errorBox,
      h('button', { class: 'btn primary block', onclick: next }, step < screens.length - 1 ? 'Continuer' : 'C\'est parti'),
      step ? h('button', { class: 'btn ghost block', onclick: () => { step--; draw(); } }, 'Retour') : null,
      h('p', { class: 'small muted', style: { textAlign: 'center' } }, `${step + 1} / ${screens.length}`));
  };

  async function next() {
    if (step === 0) {
      const y = new Date().getFullYear();
      if (!d.birthYear || d.birthYear < 1920 || d.birthYear > y - 10) return (errorBox.textContent = 'Indique ton année de naissance.');
      if (!d.heightCm || d.heightCm < 120 || d.heightCm > 230) return (errorBox.textContent = 'Indique ta taille en centimètres.');
      if (!d.kg || d.kg < 30 || d.kg > 300) return (errorBox.textContent = 'Indique ton poids en kilos.');
    }
    if (step < screens.length - 1) { step++; return draw(); }
    const today = todayKey();
    await repo.put('weighIns', { date: today, kg: d.kg });
    await saveProfile({
      sex: d.sex, birthYear: d.birthYear, heightCm: d.heightCm, deficit: d.deficit,
      sessionsPerWeek: d.sessionsPerWeek, cardioMinPerWeek: d.cardioMinPerWeek, weighDay: d.weighDay,
      stepsCfg: { ...d.steps, startDate: today, heldAt: null },
    });
    await requestPersist();
    navigate('accueil');
  }

  document.getElementById('tabs').innerHTML = '';
  draw();
}

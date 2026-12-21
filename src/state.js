import { repo, getMeta, setMeta } from './db/repo.js';
import { DEFAULT_MOMENTS, DEFAULT_PROTEIN } from './domain/meals.js';
import { DEFAULT_STEPS, stepGoal } from './domain/steps.js';

export const DEFAULT_PROFILE = {
  sex: null, birthYear: null, heightCm: null,
  deficit: 500, sessionsPerWeek: 4, cardioMinPerWeek: 150, restSecDefault: 90, weighDay: 1,
  stepsCfg: { ...DEFAULT_STEPS },
  moments: DEFAULT_MOMENTS,
  protein: { ...DEFAULT_PROTEIN },
  advanced: { metStrength: 5, strideFactor: 0.415, maintenanceFactor: 1 },
};

export async function getProfile() {
  const p = await getMeta('profile');
  if (!p) return null;
  return {
    ...DEFAULT_PROFILE, ...p,
    stepsCfg: { ...DEFAULT_PROFILE.stepsCfg, ...p.stepsCfg },
    protein: { ...DEFAULT_PROFILE.protein, ...p.protein },
    advanced: (({ stepsBaseline, ...a }) => a)({ ...DEFAULT_PROFILE.advanced, ...p.advanced }), // ancien seuil de pas retiré
    moments: p.moments?.length ? p.moments : DEFAULT_MOMENTS,
  };
}

export async function saveProfile(patch) {
  const cur = (await getMeta('profile')) || {};
  return setMeta('profile', { ...cur, ...patch });
}

/** Dernière pesée à la date donnée ou avant. */
export async function latestWeight(dateKey) {
  const all = await repo.byDateRange('weighIns', '0000-01-01', dateKey);
  return all.at(-1) ?? null;
}

import { EXERCISES } from './data/exercises.js';

export async function getPrograms() {
  return (await repo.all('programs')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function getActiveProgram() {
  const rot = await getMeta('rotation');
  const programs = await getPrograms();
  return programs.find(p => p.id === rot?.programId) || programs[0] || null;
}

export const setActiveProgram = id => setMeta('rotation', { programId: id });

/** Exercices proposés + exercices créés par l'utilisateur, triés par nom. */
export async function allExercises() {
  const custom = await repo.all('exercises');
  return [...EXERCISES, ...custom].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

import { dailySummary } from './domain/calories.js';
import { FOODS } from './data/foods.js';
import { dayConsumed, dayProtein } from './domain/meals.js';
import { eachDay, todayKey } from './domain/dates.js';

/** Toutes les données utiles de chaque jour de from à to, avec le bilan calorique. */
export async function loadRange(from, to, { today = todayKey() } = {}) {
  const profile = (await getProfile()) || DEFAULT_PROFILE;
  const [weighIns, steps, cardio, workouts, mealLogs, myFoods] = await Promise.all([
    repo.byDateRange('weighIns', '0000-01-01', '9999-12-31'),
    repo.byDateRange('steps', from, to),
    repo.byDateRange('cardio', from, to),
    repo.byDateRange('workouts', from, to),
    repo.byDateRange('mealLog', from, to),
    repo.all('foods'),
  ]);
  const foods = new Map([...FOODS, ...myFoods].map(f => [f.id, f]));
  const by = (rows, d) => rows.filter(r => r.date === d);
  // Avant la première pesée (ex. jours notés avant l'inscription), on prend la première pesée connue.
  let wi = 0, kgNow = weighIns[0]?.kg ?? null;
  return eachDay(from, to).map(date => {
    while (wi < weighIns.length && weighIns[wi].date <= date) kgNow = weighIns[wi++].kg;
    const dayCardio = by(cardio, date);
    const dayWorkouts = by(workouts, date);
    const dayMeals = by(mealLogs, date);
    const stepRow = steps.find(s => s.date === date);
    const consumed = dayConsumed(dayMeals);
    const goal = date === today ? stepGoal(profile.stepsCfg, date) : null;
    return {
      date, profile, kg: kgNow, steps: stepRow?.count ?? null,
      cardioLogs: dayCardio, workouts: dayWorkouts, mealLogs: dayMeals, consumed, protein: dayProtein(dayMeals, foods),
      summary: dailySummary({ profile, kg: kgNow, date, steps: stepRow?.count ?? null, stepGoal: goal, cardioLogs: dayCardio, workouts: dayWorkouts, consumed }),
    };
  });
}

export async function loadDay(date, opts) {
  return (await loadRange(date, date, opts))[0];
}

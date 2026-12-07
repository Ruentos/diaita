import { repo, getMeta, setMeta } from './db/repo.js';
import { DEFAULT_MOMENTS } from './domain/meals.js';
import { DEFAULT_STEPS } from './domain/steps.js';

export const DEFAULT_PROFILE = {
  sex: null, birthYear: null, heightCm: null,
  deficit: 500, sessionsPerWeek: 4, cardioMinPerWeek: 150, restSecDefault: 90, weighDay: 1,
  stepsCfg: { ...DEFAULT_STEPS },
  moments: DEFAULT_MOMENTS,
  advanced: { metStrength: 5, stepsBaseline: 4000, strideFactor: 0.415, maintenanceFactor: 1 },
};

export async function getProfile() {
  const p = await getMeta('profile');
  if (!p) return null;
  return {
    ...DEFAULT_PROFILE, ...p,
    stepsCfg: { ...DEFAULT_PROFILE.stepsCfg, ...p.stepsCfg },
    advanced: { ...DEFAULT_PROFILE.advanced, ...p.advanced },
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

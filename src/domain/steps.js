import { daysBetween } from './dates.js';

export const DEFAULT_STEPS = { start: 10000, target: 15000, step: 1000, everyWeeks: 2, startDate: null, heldAt: null };

/** Objectif de pas du jour : montée par paliers, plafonnée, figée si heldAt. */
export function stepGoal(cfg, dateKey) {
  const c = { ...DEFAULT_STEPS, ...cfg };
  if (!c.startDate) return c.start;
  const until = c.heldAt && c.heldAt < dateKey ? c.heldAt : dateKey;
  const weeks = Math.floor(Math.max(0, daysBetween(c.startDate, until)) / 7);
  const up = c.target >= c.start ? 1 : -1;
  const v = c.start + up * c.step * Math.floor(weeks / Math.max(1, c.everyWeeks));
  return up > 0 ? Math.min(c.target, v) : Math.max(c.target, v);
}

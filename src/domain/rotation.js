/** Prochaine séance de la rotation : celle qui suit la dernière faite ou sautée. */
export function nextSession(program, workouts) {
  const sessions = program?.sessions || [];
  if (!sessions.length) return null;
  const mine = workouts
    .filter(w => w.programId === program.id && (w.status === 'done' || w.status === 'skipped'))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.startedAt || 0) - (b.startedAt || 0)));
  const last = mine.at(-1);
  const i = last ? sessions.findIndex(s => s.id === last.sessionId) : -1;
  return sessions[(i + 1) % sessions.length];
}

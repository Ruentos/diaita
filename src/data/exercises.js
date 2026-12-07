// Exercices proposés. L'utilisateur peut en ajouter (custom: true).
const e = (id, name, group) => ({ id: 'ref-' + id, name, group, custom: false });

export const EXERCISES = [
  // Pectoraux
  e('dc', 'Développé couché', 'Pectoraux'),
  e('dc-halteres', 'Développé couché haltères', 'Pectoraux'),
  e('di', 'Développé incliné', 'Pectoraux'),
  e('di-halteres', 'Développé incliné haltères', 'Pectoraux'),
  e('ecarte', 'Écarté haltères', 'Pectoraux'),
  e('pec-deck', 'Pec deck', 'Pectoraux'),
  e('pompes', 'Pompes', 'Pectoraux'),
  e('dips', 'Dips', 'Pectoraux'),
  // Dos
  e('traction', 'Tractions', 'Dos'),
  e('tirage-vertical', 'Tirage vertical', 'Dos'),
  e('rowing-barre', 'Rowing barre', 'Dos'),
  e('rowing-haltere', 'Rowing haltère', 'Dos'),
  e('tirage-horizontal', 'Tirage horizontal', 'Dos'),
  e('souleve-terre', 'Soulevé de terre', 'Dos'),
  e('pullover', 'Pull-over poulie', 'Dos'),
  e('face-pull', 'Face pull', 'Épaules'),
  // Épaules
  e('dm', 'Développé militaire', 'Épaules'),
  e('dm-halteres', 'Développé épaules haltères', 'Épaules'),
  e('elev-lat', 'Élévations latérales', 'Épaules'),
  e('oiseau', 'Oiseau', 'Épaules'),
  e('shrugs', 'Shrugs', 'Épaules'),
  // Bras
  e('curl-barre', 'Curl barre', 'Biceps'),
  e('curl-halteres', 'Curl haltères', 'Biceps'),
  e('curl-marteau', 'Curl marteau', 'Biceps'),
  e('curl-poulie', 'Curl poulie', 'Biceps'),
  e('extension-poulie', 'Extension triceps poulie', 'Triceps'),
  e('barre-front', 'Barre au front', 'Triceps'),
  e('extension-nuque', 'Extension nuque haltère', 'Triceps'),
  // Jambes
  e('squat', 'Squat', 'Jambes'),
  e('squat-goblet', 'Goblet squat', 'Jambes'),
  e('presse', 'Presse à cuisses', 'Jambes'),
  e('fentes', 'Fentes', 'Jambes'),
  e('split-squat', 'Split squat bulgare', 'Jambes'),
  e('leg-extension', 'Leg extension', 'Jambes'),
  e('leg-curl', 'Leg curl', 'Jambes'),
  e('sdt-roumain', 'Soulevé de terre roumain', 'Jambes'),
  e('hip-thrust', 'Hip thrust', 'Fessiers'),
  e('mollets', 'Mollets debout', 'Jambes'),
  e('abducteurs', 'Abducteurs machine', 'Fessiers'),
  // Abdos / gainage
  e('gainage', 'Gainage (planche)', 'Abdos'),
  e('crunch', 'Crunch', 'Abdos'),
  e('releve-jambes', 'Relevé de jambes', 'Abdos'),
  e('roue', 'Roue abdominale', 'Abdos'),
  e('russian-twist', 'Russian twist', 'Abdos'),
];

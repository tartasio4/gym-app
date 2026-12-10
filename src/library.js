// Biblioteca de sesiones prediseñadas.
// Formato de ejercicio: x(id, series, reps, descanso_s, nota?). En ejercicios de tiempo/cardio "reps" son segundos.
// "origen": 'ref' = basada en un programa/fórmula publicada; 'propio' = diseño propio según principios generales
// (volumen 10-20 series/semana por músculo, 6-12 reps para hipertrofia, 3-5 para fuerza, descansos 60-180 s).
const x = (id, sets, reps, rest, note) => ({ exercise_id: id, sets, reps, rest, ...(note ? { note } : {}) })

// Ejercicio dentro de un circuito: x pero con id de circuito, esquema de reps por ronda (o rondas × reps) y descanso entre rondas
const c = (circuit, id, rounds, reps, rest, note, extra) => {
  const scheme = Array.isArray(reps) ? reps : null
  return { exercise_id: id, circuit, sets: scheme ? scheme.length : rounds, reps: scheme ? scheme[0] : reps, ...(scheme ? { scheme } : {}), rest, ...(note ? { note } : {}), ...(extra || {}) }
}

const GEN = 'Principios generales de entrenamiento de fuerza (ACSM / NSCA)'

export const GOALS = { fuerza: 'Fuerza', hipertrofia: 'Hipertrofia', general: 'Forma general', cardio: 'Cardio / HIIT', crossfit: 'CrossFit / WODs', casa: 'Sin máquinas' }
export const LEVELS = { principiante: 'Principiante', intermedio: 'Intermedio', avanzado: 'Avanzado' }

export const PROGRAMS = [
  {
    id: 'fullbody-3d', name: 'Cuerpo completo 3 días', goal: 'general', level: 'principiante', days: 3, minutes: 55,
    desc: 'Tres sesiones de cuerpo completo para alternar (L-X-V). 2-3 series de 8-12 repeticiones, descanso 60-90 s. Ideal para empezar.',
    origen: 'ref', source: 'Rutinas full body para principiantes (2-3×8-12, 60-90 s) · ' + GEN,
    sessions: [
      { name: 'Cuerpo completo A', items: [
        x('sentadilla_goblet', 3, 10, 90), x('press_banca_mancuernas', 3, 10, 90), x('jalon_pecho', 3, 10, 90),
        x('peso_muerto_rumano', 3, 10, 90), x('elevaciones_laterales', 2, 12, 60), x('plancha', 3, 30, 60) ] },
      { name: 'Cuerpo completo B', items: [
        x('prensa', 3, 12, 90), x('press_hombro_mancuernas', 3, 10, 90), x('remo_polea', 3, 10, 90),
        x('puente_gluteo', 3, 12, 60), x('curl_mancuernas', 2, 12, 60), x('triceps_polea', 2, 12, 60), x('crunch', 3, 15, 45) ] },
      { name: 'Cuerpo completo C', items: [
        x('sentadilla_barra', 3, 8, 120, 'Empieza con poco peso y cuida la técnica'), x('press_inclinado_mancuernas', 3, 10, 90), x('remo_mancuerna', 3, 10, 90),
        x('zancada_mancuernas', 2, 10, 75), x('face_pull', 3, 15, 60), x('plancha_lateral', 2, 30, 45) ] },
    ],
  },
  {
    id: 'stronglifts-5x5', name: 'Fuerza 5×5 (A/B)', goal: 'fuerza', level: 'principiante', days: 3, minutes: 50,
    desc: 'Programa clásico: dos sesiones que se alternan, 3 días por semana. Sube peso cada sesión si completas todas las series.',
    origen: 'ref', source: 'StrongLifts 5×5 (stronglifts.com/5x5)',
    sessions: [
      { name: 'Sesión A', items: [
        x('sentadilla_barra', 5, 5, 180, 'Mismo peso en las 5 series. Sube 2,5 kg si las completas'),
        x('press_banca', 5, 5, 180), x('remo_barra', 5, 5, 180) ] },
      { name: 'Sesión B', items: [
        x('sentadilla_barra', 5, 5, 180), x('press_militar', 5, 5, 180),
        x('peso_muerto', 1, 5, 240, 'Una sola serie de 5 repeticiones') ] },
    ],
  },
  {
    id: 'torso-pierna-4d', name: 'Torso / Pierna 4 días', goal: 'hipertrofia', level: 'intermedio', days: 4, minutes: 65,
    desc: 'Dos días de torso y dos de pierna: uno pesado (4-6 reps) y otro de volumen (8-15 reps). Cada músculo se entrena dos veces por semana.',
    origen: 'ref', source: 'Divisiones torso/pierna 4 días (A pesado, B hipertrofia 8-15 reps) · ' + GEN,
    sessions: [
      { name: 'Torso A (pesado)', items: [
        x('press_banca', 4, 5, 150), x('remo_barra', 4, 6, 150), x('press_militar', 3, 6, 120),
        x('dominadas', 3, 6, 120, 'Con lastre o asistidas según nivel'), x('curl_barra', 2, 8, 75), x('press_frances', 2, 8, 75) ] },
      { name: 'Pierna A (pesada)', items: [
        x('sentadilla_barra', 4, 5, 180), x('peso_muerto_rumano', 3, 8, 120), x('prensa', 3, 10, 120),
        x('curl_femoral_tumbado', 3, 10, 75), x('gemelos_pie', 4, 10, 60) ] },
      { name: 'Torso B (hipertrofia)', items: [
        x('press_inclinado_mancuernas', 4, 10, 90), x('jalon_pecho', 4, 10, 90), x('press_hombro_maquina', 3, 12, 75),
        x('remo_polea', 3, 12, 75), x('elevaciones_laterales', 3, 15, 45), x('curl_martillo', 3, 12, 60), x('triceps_cuerda', 3, 12, 60) ] },
      { name: 'Pierna B (hipertrofia)', items: [
        x('prensa', 4, 12, 90), x('sentadilla_bulgara', 3, 10, 90), x('hip_thrust', 3, 10, 90),
        x('extension_cuadriceps', 3, 15, 60), x('curl_femoral_sentado', 3, 12, 60), x('gemelos_sentado', 4, 15, 45) ] },
    ],
  },
  {
    id: 'ppl', name: 'Empuje / Tirón / Pierna', goal: 'hipertrofia', level: 'intermedio', days: 3, minutes: 65,
    desc: 'Clásico PPL: empuje (pecho, hombro, tríceps), tirón (espalda, bíceps) y pierna. 3 días o 6 repitiéndolo dos veces.',
    origen: 'ref', source: 'Ejemplos de PPL (press banca 3-4×5-8, inclinado 4×8-10, remo 3-4×5-8, 10-20 series duras/semana por músculo)',
    sessions: [
      { name: 'Empuje', items: [
        x('press_banca', 4, 6, 120), x('press_inclinado_mancuernas', 4, 9, 90), x('press_hombro_mancuernas', 4, 10, 90),
        x('elevaciones_laterales', 3, 15, 45), x('triceps_polea', 3, 12, 60), x('press_frances', 3, 10, 60) ] },
      { name: 'Tirón', items: [
        x('peso_muerto', 3, 5, 180), x('remo_barra', 4, 6, 120), x('jalon_pecho', 3, 10, 90),
        x('remo_mancuerna', 3, 10, 75), x('face_pull', 3, 15, 45), x('curl_martillo', 3, 12, 60), x('curl_barra', 3, 10, 60) ] },
      { name: 'Pierna', items: [
        x('sentadilla_barra', 4, 6, 150), x('peso_muerto_rumano', 3, 8, 120), x('sentadilla_bulgara', 3, 10, 90),
        x('curl_femoral_tumbado', 3, 12, 60), x('extension_cuadriceps', 3, 12, 60), x('gemelos_pie', 4, 12, 45) ] },
    ],
  },
  {
    id: 'maquinas', name: 'Solo máquinas', goal: 'general', level: 'principiante', days: 3, minutes: 45,
    desc: 'Para quien empieza o no tiene confianza con pesos libres: máquinas guiadas, 2-3 series de 10-12 repeticiones.',
    origen: 'ref', source: 'Rutinas de máquinas para principiantes (prensa, press pecho, jalón/remo; 2-3×10-12) · ' + GEN,
    sessions: [
      { name: 'Máquinas A', items: [
        x('prensa', 3, 12, 90), x('press_pecho_maquina', 3, 12, 75), x('jalon_pecho', 3, 12, 75),
        x('press_hombro_maquina', 2, 12, 75), x('curl_femoral_sentado', 2, 12, 60), x('crunch_polea', 3, 12, 45) ] },
      { name: 'Máquinas B', items: [
        x('sentadilla_hack', 3, 12, 90), x('contractora', 3, 12, 60), x('remo_maquina', 3, 12, 75),
        x('extension_cuadriceps', 2, 12, 60), x('pajaros_maquina', 2, 15, 45), x('gemelos_sentado', 3, 15, 45) ] },
    ],
  },
  {
    id: 'mancuernas', name: 'Mancuernas cuerpo completo', goal: 'general', level: 'principiante', days: 3, minutes: 50,
    desc: 'Solo mancuernas y un banco. 3 series de 6-12 repeticiones, descanso 60-90 s (más en los básicos pesados).',
    origen: 'ref', source: 'Rutinas full body con mancuernas (3×6-12, 60-90 s) · ' + GEN,
    sessions: [
      { name: 'Mancuernas A', items: [
        x('sentadilla_goblet', 3, 10, 90), x('press_banca_mancuernas', 3, 10, 90), x('remo_mancuerna', 3, 10, 75),
        x('peso_muerto_mancuernas', 3, 10, 90), x('press_arnold', 2, 10, 60), x('curl_mancuernas', 2, 12, 60) ] },
      { name: 'Mancuernas B', items: [
        x('zancada_mancuernas', 3, 10, 90), x('press_inclinado_mancuernas', 3, 10, 90), x('pajaros', 3, 12, 60),
        x('peso_muerto_rumano', 3, 10, 90), x('elevaciones_laterales', 3, 12, 45), x('extension_triceps_mancuerna', 2, 12, 60), x('crunch', 3, 15, 45) ] },
    ],
  },
  {
    id: 'peso-corporal', name: 'Peso corporal (sin material)', goal: 'casa', level: 'principiante', days: 3, minutes: 35,
    desc: 'Circuito para hacer en casa o en el parque: sentadillas, flexiones, zancadas y core. 3 rondas, descanso 60-90 s.',
    origen: 'ref', source: 'Circuitos de peso corporal (sentadilla 3×12-15, flexiones, zancadas, plancha 30 s) · ' + GEN,
    sessions: [
      { name: 'Peso corporal A', items: [
        x('sentadilla_aire', 3, 15, 60), x('flexiones', 3, 10, 60), x('zancada_mancuernas', 3, 10, 60, 'Sin peso'),
        x('puente_gluteo', 3, 15, 45), x('plancha', 3, 30, 45), x('escaladores', 3, 20, 45) ] },
      { name: 'Peso corporal B', items: [
        x('sentadilla_bulgara', 3, 10, 60, 'Sin peso, pie trasero en una silla'), x('fondos_banco', 3, 10, 60), x('remo_invertido', 3, 8, 75, 'Bajo una mesa firme o barra baja'),
        x('step_up', 3, 12, 60), x('plancha_lateral', 3, 30, 45), x('dead_bug', 3, 12, 45) ] },
    ],
  },
  {
    id: 'kettlebell', name: 'Kettlebell', goal: 'general', level: 'intermedio', days: 3, minutes: 40,
    desc: 'Entrenamiento con una sola pesa rusa: swing, goblet, press y turkish get-up. 2-4 series de 8-12 reps, descanso 45-90 s.',
    origen: 'ref', source: 'Rutinas básicas de kettlebell (swing, goblet, press; 2-4×8-12, 45-90 s)',
    sessions: [
      { name: 'Kettlebell A', items: [
        x('kettlebell_swing', 4, 15, 60), x('sentadilla_goblet', 3, 10, 75), x('push_press', 3, 8, 75),
        x('remo_mancuerna', 3, 10, 60, 'Con la kettlebell'), x('paseo_granjero', 3, 30, 60, 'Distancia en metros') ] },
      { name: 'Kettlebell B', items: [
        x('turkish_getup', 3, 3, 60, '3 por lado'), x('kettlebell_swing', 4, 12, 60), x('zancada_mancuernas', 3, 10, 60),
        x('kettlebell_snatch', 3, 8, 75, 'Por lado'), x('plancha', 3, 40, 45) ] },
    ],
  },
  {
    id: 'hiit-cardio', name: 'Cardio e intervalos', goal: 'cardio', level: 'principiante', days: 2, minutes: 25,
    desc: 'Sesiones de cardio en máquina, desde ritmo continuo a intervalos. Empieza 1-2 veces por semana y sube la intensidad poco a poco.',
    origen: 'ref', source: 'Protocolos HIIT (30/30, 45/15, Tabata 20/10×8; bici 15-30 s, cinta 30-45 s) · ' + GEN,
    sessions: [
      { name: 'Cardio continuo 30 min', items: [ x('cinta', 1, 1800, 0, 'Ritmo cómodo: podrías mantener una conversación') ] },
      { name: 'Intervalos 30/30 (bici)', items: [
        x('bici_estatica', 1, 300, 0, 'Calentamiento suave'),
        x('assault_bike', 10, 30, 30, '30 s fuerte / 30 s suave. Usa el descanso como recuperación'),
        x('bici_estatica', 1, 300, 0, 'Vuelta a la calma') ] },
      { name: 'Intervalos 45/15 (cinta)', items: [
        x('cinta', 1, 300, 0, 'Calentamiento'), x('cinta', 8, 45, 15, '45 s rápido / 15 s caminando'), x('cinta', 1, 300, 0, 'Vuelta a la calma') ] },
      { name: 'Tabata remo (20/10)', items: [
        x('remo_ergometro', 1, 300, 0, 'Calentamiento'), x('remo_ergometro', 8, 20, 10, '20 s a tope / 10 s descanso'), x('eliptica', 1, 300, 0, 'Vuelta a la calma') ] },
      { name: 'Circuito HIIT cuerpo completo', items: [
        c('h', 'burpee', 4, 10, 0, '4 rondas seguidas, 60 s de descanso al terminar cada ronda'), c('h', 'kettlebell_swing', 4, 15, 0), c('h', 'escaladores', 4, 30, 0),
        c('h', 'jumping_jacks', 4, 40, 0), c('h', 'sentadilla_aire', 4, 20, 60) ] },
    ],
  },
  {
    id: 'core', name: 'Core y abdominales', goal: 'general', level: 'principiante', days: 2, minutes: 20,
    desc: 'Sesión corta de zona media que puedes sumar al final de cualquier entreno o hacer por separado.',
    origen: 'propio', source: 'Diseño propio · ' + GEN,
    sessions: [
      { name: 'Core básico', items: [
        x('plancha', 3, 40, 45), x('dead_bug', 3, 12, 45), x('crunch', 3, 15, 45), x('plancha_lateral', 3, 30, 45), x('pallof', 3, 12, 45) ] },
      { name: 'Core avanzado', items: [
        x('elevacion_piernas_colgado', 3, 10, 60), x('rueda_abdominal', 3, 8, 60), x('crunch_polea', 3, 12, 45), x('giros_rusos', 3, 20, 45), x('hiperextensiones', 3, 12, 45) ] },
    ],
  },
  {
    id: 'crossfit-benchmarks', name: 'WODs clásicos de CrossFit', goal: 'crossfit', level: 'avanzado', days: 1, minutes: 20,
    desc: 'Entrenamientos "Girls" de referencia. Son por tiempo: anota cuánto tardas. Se hacen como circuitos, ronda a ronda (cargas orientativas, escálalas a tu nivel).',
    origen: 'ref', source: 'WODs de referencia de CrossFit (Fran, Cindy, Helen, Annie, Barbara, Diane, Elizabeth, Isabel, Grace, Jackie, Karen, Mary)',
    sessions: [
      { name: 'Fran', items: [
        c('f', 'thruster', 3, [21, 15, 9], 0, '21-15-9 lo más rápido posible. Thrusters 43 kg (30 kg mujeres) y dominadas. Anota el tiempo total'), c('f', 'dominadas', 3, [21, 15, 9], 0) ] },
      { name: 'Cindy', items: [
        c('ci', 'dominadas', 10, 5, 0, 'AMRAP 20 min: 5 dominadas + 10 flexiones + 15 sentadillas. Haz tantas rondas como puedas',
          { amrap: 20 }),
        c('ci', 'flexiones', 10, 10, 0), c('ci', 'sentadilla_aire', 10, 15, 0) ] },
      { name: 'Helen', items: [
        c('he', 'cinta', 3, 120, 0, '3 rondas: 400 m carrera + 21 swings KB (24 kg) + 12 dominadas. Anota los metros reales y el tiempo', { dist: 400 }),
        c('he', 'kettlebell_swing', 3, 21, 0), c('he', 'dominadas', 3, 12, 0) ] },
      { name: 'Annie', items: [
        c('an', 'combas_dobles', 5, [50, 40, 30, 20, 10], 0, '50-40-30-20-10 de comba doble y abdominales, lo más rápido posible'), c('an', 'crunch', 5, [50, 40, 30, 20, 10], 0) ] },
      { name: 'Barbara', items: [
        c('ba', 'dominadas', 5, 20, 0, '5 rondas con 3 min de descanso entre rondas'), c('ba', 'flexiones', 5, 30, 0), c('ba', 'crunch', 5, 40, 0), c('ba', 'sentadilla_aire', 5, 50, 180) ] },
      { name: 'Diane', items: [
        c('di', 'peso_muerto', 3, [21, 15, 9], 0, '21-15-9: peso muerto 100 kg (70 kg mujeres) + flexiones pino (hspu). Escala si hace falta'), c('di', 'hspu', 3, [21, 15, 9], 0) ] },
      { name: 'Elizabeth', items: [
        c('el', 'cargada', 3, [21, 15, 9], 0, '21-15-9: cargada 61 kg (43 kg mujeres) + fondos en anillas/paralelas'), c('el', 'fondos_paralelas', 3, [21, 15, 9], 0) ] },
      { name: 'Isabel', items: [ x('arrancada', 1, 30, 0, '30 arrancadas con 61 kg (43 kg mujeres) lo más rápido posible. Anota el tiempo') ] },
      { name: 'Grace', items: [ x('cargada_envion', 1, 30, 0, '30 cargadas y envión con 61 kg (43 kg mujeres), lo más rápido posible. Anota el tiempo') ] },
      { name: 'Jackie', items: [
        c('ja', 'remo_ergometro', 1, 300, 0, '1000 m remo, luego 50 thrusters (20 kg) y después 30 dominadas. Anota el tiempo y los metros', { dist: 1000 }),
        c('ja', 'thruster', 1, 50, 0), c('ja', 'dominadas', 1, 30, 0) ] },
      { name: 'Karen', items: [ x('wall_ball', 1, 150, 0, '150 wall balls (9 kg a 3 m; 6 kg a 2,7 m), lo más rápido posible. Anota el tiempo') ] },
      { name: 'Mary', items: [
        c('ma', 'hspu', 10, 5, 0, 'AMRAP 20 min: 5 hspu + 10 pistol + 15 dominadas. Haz tantas rondas como puedas',
          { amrap: 20 }),
        c('ma', 'pistol', 10, 10, 0), c('ma', 'dominadas', 10, 15, 0) ] },
    ],
  },
]

// Etiqueta de origen
export const ORIGEN = { ref: 'Basada en programa publicado', propio: 'Diseño propio' }

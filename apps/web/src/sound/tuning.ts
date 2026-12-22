/** Re mayor pentatónica, la de la música: ningún efecto choca con ella. */
const scale = [0, 2, 4, 7, 9] as const;

const OCTAVE = 12;

const D4 = 293.66;

/** La nota de un peldaño de la escala. El 0 es re4; el 5, re5. */
export const pitch = (step: number) => {
  const octave = Math.floor(step / scale.length);
  const semitones = scale[step - octave * scale.length] ?? 0;

  return D4 * 2 ** ((octave * OCTAVE + semitones) / OCTAVE);
};

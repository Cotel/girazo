/** D major pentatonic, in the key of the music: no effect clashes with it. */
const scale = [0, 2, 4, 7, 9] as const;

const OCTAVE = 12;

const D4 = 293.66;

/** The note of a step of the scale. 0 is D4; 5 is D5. */
export const pitch = (step: number) => {
  const octave = Math.floor(step / scale.length);
  const semitones = scale[step - octave * scale.length] ?? 0;

  return D4 * 2 ** ((octave * OCTAVE + semitones) / OCTAVE);
};

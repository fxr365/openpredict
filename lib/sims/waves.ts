import { formatNumber, formatQuantity } from "@/lib/physics";
import { phys, type SI, type Template } from "./types";

const say = (v: number, unit: string, digits = 3) => formatQuantity(v, unit, digits);
export const SOUND = 340;
/** Thin lens or mirror. Distances are positive for real objects and images. */
export const image = (s: SI) => { const di = Math.abs(1 / s.f - 1 / s.do) < 1e-9 ? Infinity : phys("waves.imageDistance", { f: s.f, do: s.do }); return { di, M: Number.isFinite(di) ? -di / s.do : Infinity }; };
export const bend = (s: SI) => { const x = (s.n1 * Math.sin(s.angle)) / s.n2; return x > 1 ? null : Math.asin(x); };

export const waveSims: Template[] = [
  {
    id: "wave",
    area: "waves",
    title: "Wave on a rope",
    use: "A travelling wave with one marked piece of rope. Frequency, wavelength, amplitude, v = fλ. Suits 'a wave carries the material along' and 'a higher frequency travels faster'.",
    params: {
      f: { label: "Frequency", unit: "Hz", min: 0.5, max: 5, step: 0.1, value: 1 },
      v: { label: "Wave speed in this rope", unit: "m/s", min: 1, max: 10, step: 0.1, value: 4 },
      A: { label: "Amplitude", unit: "cm", min: 1, max: 20, step: 1, value: 10 },
    },
    readouts: {
      lambda: { label: "Wavelength", unit: "m", of: (s) => phys("waves.wavelength", s) },
      T: { label: "Period", unit: "s", of: (s) => 1 / s.f },
    },
    shows: { marker: "One piece of rope", lambda: "Wavelength" },
    track: () => ({ frames: Array.from({ length: 241 }, (_, i) => [i / 60]), dt: 1 / 60, play: 4 }),
    describe: (s) => `A wave of frequency ${say(s.f, "Hz")} moves right along a rope at ${say(s.v, "m/s")}. Its wavelength is ${say(phys("waves.wavelength", s), "m")}. Each piece of rope moves up and down by ${say(s.A, "cm", 2)} and does not travel along.`,
    scaleNote: "The rope shown is 12 m long. Heights are stretched.",
  },
  {
    id: "standing",
    area: "waves",
    title: "Standing wave on a string",
    use: "A string fixed at both ends, vibrating in 1 to 8 loops. Harmonics, nodes, tension, thickness, musical instruments.",
    params: {
      n: { label: "Number of loops", unit: "", min: 1, max: 8, step: 1, value: 2 },
      L: { label: "Length of the string", unit: "m", min: 0.2, max: 2, step: 0.05, value: 1 },
      FT: { label: "Tension", unit: "N", min: 1, max: 200, step: 1, value: 80 },
      muL: { label: "Mass of each metre", unit: "g/m", min: 0.5, max: 10, step: 0.1, value: 5 },
    },
    readouts: {
      f: { label: "Frequency", unit: "Hz", of: (s) => phys("waves.stringHarmonic", { n: s.n, L: s.L, v: phys("waves.stringSpeed", s) }) },
      v: { label: "Wave speed on the string", unit: "m/s", of: (s) => phys("waves.stringSpeed", s) },
      lambda: { label: "Wavelength", unit: "m", of: (s) => (2 * s.L) / s.n },
    },
    shows: { nodes: "Still points" },
    track: () => ({ frames: Array.from({ length: 181 }, (_, i) => [Math.cos((i / 45) * 2 * Math.PI)]), dt: 1 / 60, play: 4 }),
    describe: (s) => `A ${say(s.L, "m")} string held at both ends vibrates in ${s.n} loop${s.n > 1 ? "s" : ""} at ${say(phys("waves.stringHarmonic", { n: s.n, L: s.L, v: phys("waves.stringSpeed", s) }), "Hz")}. It has ${s.n + 1} still points, counting the ends.`,
    scaleNote: "The motion is slowed down and its height is exaggerated.",
  },
  {
    id: "slits",
    area: "waves",
    title: "Light through two slits",
    use: "Light through two narrow slits makes bright and dark bands on a screen. Interference, path difference, Δx = Lλ/d. Suits 'two slits make two bright lines' and 'slits further apart spread the pattern'.",
    params: {
      lambda: { label: "Wavelength of the light", unit: "nm", min: 400, max: 700, step: 5, value: 600 },
      d: { label: "Distance between the slits", unit: "mm", min: 0.05, max: 0.5, step: 0.01, value: 0.2 },
      L: { label: "Distance to the screen", unit: "m", min: 0.5, max: 3, step: 0.05, value: 1.5 },
    },
    readouts: {
      dx: { label: "Space between bright bands", unit: "mm", of: (s) => phys("waves.doubleSlitSpacing", s) },
      angle: { label: "Angle to the first bright band", unit: "deg", of: (s) => phys("waves.brightAngle", { n: 1, ...s }) },
    },
    shows: { graph: "Brightness graph", spacing: "Spacing" },
    describe: (s) => `Light of wavelength ${say(s.lambda, "nm")} passes through two slits ${say(s.d, "mm")} apart and reaches a screen ${say(s.L, "m")} away. Bright bands appear every ${say(phys("waves.doubleSlitSpacing", s), "mm")}.`,
    scaleNote: "The screen shown is 40 mm wide. The slits and distances are not to scale.",
  },
  {
    id: "refraction",
    area: "waves",
    title: "Light at a boundary",
    use: "A ray meets the boundary between two materials. Refraction, Snell's law, partial reflection, critical angle, total internal reflection, fibre optics. Set up to 1 when the light starts below the surface, as from under water.",
    params: {
      angle: { label: "Angle from the normal", unit: "deg", min: 0, max: 89, step: 1, value: 40 },
      n1: { label: "Refractive index where the light starts", unit: "", min: 1, max: 2.5, step: 0.01, value: 1 },
      n2: { label: "Refractive index past the boundary", unit: "", min: 1, max: 2.5, step: 0.01, value: 1.5 },
      up: { label: "The light travels", unit: "", min: 0, max: 1, step: 1, value: 0, options: ["down", "up"] },
    },
    readouts: {
      out: { label: "Angle after the boundary", unit: "deg", of: (s) => bend(s) ?? Infinity },
      crit: { label: "Critical angle", unit: "deg", of: (s) => (s.n1 > s.n2 ? phys("waves.criticalAngle", s) : Infinity) },
      v2: { label: "Speed of light past the boundary", unit: "m/s", of: (s) => phys("waves.lightSpeedInMaterial", { n: s.n2 }) },
    },
    shows: { angles: "Angles", reflected: "Reflected ray" },
    describe: (s) => { const b = bend(s); return `A ray travelling ${s.up ? "up" : "down"} reaches the boundary at ${say(s.angle, "deg")} from the normal, going from index ${formatNumber(s.n1, 3)} into index ${formatNumber(s.n2, 3)}. ${b === null ? "All of it reflects back, because the angle is past the critical angle." : `It carries on at ${say(b, "deg")} from the normal${Math.abs(b - s.angle) < 1e-3 ? ", without bending" : b < s.angle ? ", bent toward the normal" : ", bent away from the normal"}.`}`; },
  },
  {
    id: "lens",
    area: "waves",
    title: "Images from a lens or mirror",
    use: "Ray diagram for a thin lens or curved mirror, converging or diverging. Focal length, image distance, magnification, real and virtual images. Suits 'covering half the lens hides half the image'.",
    params: {
      do: { label: "Distance to the object", unit: "cm", min: 2, max: 100, step: 1, value: 30 },
      f: { label: "Focal length (negative spreads light)", unit: "cm", min: -30, max: 30, step: 1, value: 10 },
      ho: { label: "Height of the object", unit: "cm", min: 1, max: 10, step: 0.5, value: 4 },
      kind: { label: "Device", unit: "", min: 0, max: 1, step: 1, value: 0, options: ["lens", "mirror"] },
    },
    readouts: {
      di: { label: "Distance to the image", unit: "cm", of: (s) => image(s).di, signs: ["real", "virtual"] },
      M: { label: "Magnification", unit: "", of: (s) => image(s).M, signs: ["upright", "upside down"] },
      hi: { label: "Height of the image", unit: "cm", of: (s) => image(s).M * s.ho, signs: ["upright", "upside down"] },
    },
    shows: { rays: "Rays", focus: "Focal points" },
    describe: (s) => { const i = image(s); return s.f === 0 ? "Set a focal length that isn't zero." : `An object ${say(s.ho, "cm", 2)} tall stands ${say(s.do, "cm")} from a ${s.f > 0 ? "converging" : "diverging"} ${s.kind ? "mirror" : "lens"} of focal length ${say(Math.abs(s.f), "cm")}. ${Number.isFinite(i.di) ? `The image is ${i.di > 0 ? "real" : "virtual"}, ${i.M > 0 ? "upright" : "upside down"}, ${say(Math.abs(i.di), "cm")} away and ${say(Math.abs(i.M * s.ho), "cm")} tall.` : "The rays leave parallel, so no image forms."}`; },
    scaleNote: "Heights are stretched to make the rays easier to see.",
  },
  {
    id: "doppler",
    area: "waves",
    title: "Sound from a moving source",
    use: "A sound source moves through still air at 340 m/s sound speed and its wave crests bunch up ahead. Doppler effect. Suits 'the pitch rises as it gets nearer' and 'moving sources make sound travel faster'.",
    params: {
      vs: { label: "Speed of the source", unit: "m/s", min: 0, max: 300, step: 5, value: 100 },
      f: { label: "Frequency it makes", unit: "Hz", min: 100, max: 2000, step: 10, value: 500 },
    },
    readouts: {
      ahead: { label: "Frequency heard ahead", unit: "Hz", of: (s) => phys("waves.dopplerSource", { f: s.f, v: SOUND, vs: s.vs }) },
      behind: { label: "Frequency heard behind", unit: "Hz", of: (s) => phys("waves.dopplerSource", { f: s.f, v: SOUND, vs: -s.vs }) },
    },
    shows: { listeners: "Listeners" },
    track: () => ({ frames: Array.from({ length: 241 }, (_, i) => [i / 240]), dt: 1 / 60, play: 5 }),
    describe: (s) => `A source of ${say(s.f, "Hz")} moves right at ${say(s.vs, "m/s")}. A listener ahead hears ${say(phys("waves.dopplerSource", { f: s.f, v: SOUND, vs: s.vs }), "Hz")} and one behind hears ${say(phys("waves.dopplerSource", { f: s.f, v: SOUND, vs: -s.vs }), "Hz")}.`,
    scaleNote: "Only a few crests are drawn, far more spread out than in real sound.",
  },
];

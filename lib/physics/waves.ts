import { defineArea } from "./engine";

type I = [string, string, number, number];
const f = (label = "frequency"): I => [label, "Hz", 1e-6, 1e22];
const lam: I = ["wavelength", "m", 1e-15, 1e8];
const n = (label: string): I => [label, "", 1, 5];
const angle = (label: string): I => [label, "rad", 0, Math.PI / 2];

export const waves = defineArea("waves", {
  speed: {
    title: "Wave speed",
    eq: "v = f*lambda",
    in: { f: f(), lambda: lam },
    out: ["wave speed", "m/s"],
    idea: "In one period a wave moves forward one wavelength.",
    fast: true,
  },
  wavelength: {
    title: "Wavelength from speed and frequency",
    eq: "lambda = v/f",
    in: { v: ["wave speed", "m/s", 1e-6, 3e8], f: f() },
    out: ["wavelength", "m"],
    idea: "The material sets the speed and the source sets the frequency. The wavelength follows from both.",
    fast: true,
  },
  frequencyFromPeriod: {
    title: "Frequency from period",
    eq: "f = 1/T",
    in: { T: ["period", "s", 1e-20, 1e8] },
    out: ["frequency", "Hz"],
    idea: "Frequency counts the cycles in one second.",
  },
  stringSpeed: {
    title: "Speed of a wave on a string",
    eq: "v = sqrt(FT/muL)",
    in: { FT: ["tension", "N", 1e-3, 1e7], muL: ["mass per metre", "kg/m", 1e-7, 1e3] },
    out: ["wave speed", "m/s"],
    idea: "Tension pulls the string back faster, and more mass per metre slows it down.",
  },
  stringHarmonic: {
    title: "Harmonics of a string fixed at both ends, or a pipe open at both ends",
    eq: "f = n*v/(2*L)",
    in: { n: ["harmonic number", "", 1, 100], v: ["wave speed", "m/s", 1e-3, 1e5], L: ["length", "m", 1e-4, 1e5] },
    out: ["frequency", "Hz"],
    idea: "A whole number of half-wavelengths must fit in the length.",
  },
  closedPipeHarmonic: {
    title: "Harmonics of a pipe closed at one end",
    eq: "f = n*v/(4*L)",
    in: { n: ["harmonic number, odd only", "", 1, 99], v: ["wave speed", "m/s", 1e-3, 1e5], L: ["length", "m", 1e-4, 1e5] },
    out: ["frequency", "Hz"],
    idea: "An odd number of quarter-wavelengths must fit, because one end can't move and the other moves most.",
  },
  beats: {
    title: "Beat frequency",
    eq: "fb = abs(f1-f2)",
    in: { f1: f("first frequency"), f2: f("second frequency") },
    out: ["beat frequency", "Hz"],
    idea: "Two close notes drift in and out of step. The beats count how often that happens each second.",
  },
  dopplerSource: {
    title: "Frequency heard from a moving source",
    eq: "fo = f*v/(v-vs)",
    in: { f: f("source frequency"), v: ["wave speed", "m/s", 1e-1, 1e5], vs: ["source speed toward the listener", "m/s", -1e4, 1e4] },
    out: ["frequency heard", "Hz"],
    idea: "A source moving toward you squeezes the waves together, so you meet them more often.",
  },
  doubleSlitSpacing: {
    title: "Spacing of double-slit fringes",
    eq: "dx = L*lambda/d",
    in: { L: ["distance to the screen", "m", 1e-3, 1e3], lambda: lam, d: ["slit separation", "m", 1e-8, 10] },
    out: ["fringe spacing", "m", "mm"],
    idea: "Bright fringes appear where the two paths differ by a whole number of wavelengths. Closer slits spread the pattern out.",
    check: ({ L, lambda, d }) => { const s = lambda / d; return s < 0.02 ? L * Math.tan(Math.asin(s)) : (L * lambda) / d; },
  },
  brightAngle: {
    title: "Angle of a bright fringe from two slits or a grating",
    eq: "theta = asin(n*lambda/d)",
    in: { n: ["order", "", 0, 100], lambda: lam, d: ["slit separation", "m", 1e-9, 10] },
    out: ["angle", "rad", "deg"],
    idea: "Waves from neighbouring slits arrive in step when the path difference is a whole number of wavelengths.",
  },
  singleSlitWidth: {
    title: "Width of the central bright band from one slit",
    eq: "w = 2*L*lambda/a",
    in: { L: ["distance to the screen", "m", 1e-3, 1e3], lambda: lam, a: ["slit width", "m", 1e-8, 10] },
    out: ["width of the central band", "m", "mm"],
    idea: "A narrower slit spreads the light more.",
  },
  refraction: {
    title: "Angle after refraction (Snell's law)",
    eq: "theta2 = asin(n1*sin(theta1)/n2)",
    in: { n1: n("first refractive index"), theta1: angle("angle of incidence"), n2: n("second refractive index") },
    out: ["angle of refraction", "rad", "deg"],
    idea: "Light bends toward the normal when it slows down, and away when it speeds up.",
  },
  criticalAngle: {
    title: "Critical angle",
    eq: "thetac = asin(n2/n1)",
    in: { n2: n("index of the faster material"), n1: n("index of the slower material") },
    out: ["critical angle", "rad", "deg"],
    idea: "At the critical angle the refracted ray runs along the surface. Beyond it, all the light reflects.",
  },
  lightSpeedInMaterial: {
    title: "Speed of light in a material",
    eq: "v = c/n",
    in: { n: n("refractive index") },
    use: ["c"],
    out: ["speed of light in the material", "m/s"],
    idea: "The refractive index says how many times slower light travels than in a vacuum.",
    fast: true,
  },
  imageDistance: {
    title: "Image distance for a lens or curved mirror",
    eq: "di = 1/(1/f-1/do)",
    in: { f: ["focal length", "m", -1e3, 1e3], do: ["object distance", "m", 1e-3, 1e6] },
    out: ["image distance", "m", "cm"],
    signs: ["a real image", "a virtual image"],
    idea: "The object, the image and the focal length are linked by the thin lens equation.",
    slips: [["di = f-do", "subtract the reciprocals, then turn the answer over", "algebra"], ["di = 1/f-1/do", "this is 1/di, so turn it over", "algebra"]],
  },
  magnification: {
    title: "Magnification",
    eq: "M = -di/do",
    in: { di: ["image distance", "m", -1e6, 1e6], do: ["object distance", "m", 1e-3, 1e6] },
    out: ["magnification", ""],
    signs: ["upright", "upside down"],
    idea: "Magnification compares image size with object size. A negative value means upside down.",
  },
});

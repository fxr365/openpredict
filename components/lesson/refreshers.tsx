import { Rich, Maths } from "@/components/rich-text";
import type { REFRESHERS } from "@/lib/lesson/schema";

type Name = (typeof REFRESHERS)[number];
/** Short maths help, written once for the whole site. */
export const REFRESHER_TEXT: Record<Name, { text: string; examples: [string, string][] }> = {
  "scientific notation": {
    text: "Very large and very small numbers are written as a number from 1 up to 10, times a power of ten. A positive power moves the decimal point right. A negative power moves it left.\n\nTo multiply, multiply the front numbers and add the powers. To divide, divide the front numbers and subtract the powers.",
    examples: [["Large", "45\\,000 = 4.5\\times10^{4}"], ["Small", "0.0032 = 3.2\\times10^{-3}"], ["Multiply", "(2\\times10^{3})(3\\times10^{-5}) = 6\\times10^{-2}"], ["Divide", "\\frac{8\\times10^{5}}{2\\times10^{2}} = 4\\times10^{3}"]],
  },
  ratios: {
    text: "A ratio compares two situations without needing every value. Write the equation for each, divide one by the other, and cancel whatever stays the same.\n\nWhat happens to the answer depends on the power. If the answer goes as x, tripling x triples it. If it goes as 1/x², tripling x leaves one ninth.",
    examples: [["Straight", "y = cx \\;\\Rightarrow\\; \\frac{y_2}{y_1} = \\frac{x_2}{x_1}"], ["Squared", "y = cx^2 \\;\\Rightarrow\\; \\frac{y_2}{y_1} = \\left(\\frac{x_2}{x_1}\\right)^2"], ["Inverse square", "y = \\frac{c}{x^2} \\;\\Rightarrow\\; \\frac{y_2}{y_1} = \\left(\\frac{x_1}{x_2}\\right)^2"]],
  },
  "vector components": {
    text: "Any arrow can be replaced by two arrows at right angles: one across and one up. Measure the angle from the horizontal, then use cosine for across and sine for up.\n\nAdd arrows by adding their across parts and their up parts separately. Then use Pythagoras for the length.",
    examples: [["Across", "A_x = A\\cos\\theta"], ["Up", "A_y = A\\sin\\theta"], ["Length", "A = \\sqrt{A_x^2 + A_y^2}"], ["Angle", "\\tan\\theta = \\frac{A_y}{A_x}"]],
  },
  "rearranging equations": {
    text: "Whatever you do to one side, do to the other. Undo things in reverse order: deal with what was added first, then what was multiplied, then powers.\n\nCheck the result by putting easy numbers into both versions.",
    examples: [["Divide both sides by a", "F = ma \\;\\Rightarrow\\; m = \\frac{F}{a}"], ["Multiply both sides by r²", "g = \\frac{GM}{r^2} \\;\\Rightarrow\\; gr^2 = GM"], ["Then divide and take the root", "r = \\sqrt{\\frac{GM}{g}}"]],
  },
};

export function Refresher({ name }: { name: Name }) {
  const r = REFRESHER_TEXT[name];
  return (
    <div className="space-y-4">
      <Rich>{r.text}</Rich>
      <dl className="space-y-3">{r.examples.map(([k, tex]) => <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd><Maths tex={tex} block /></dd></div>)}</dl>
    </div>
  );
}

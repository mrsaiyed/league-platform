// A phone keypad set to another script sends that script's digits (step 2.186): Eastern
// Arabic (٠ to ٩), Persian (۰ to ۹), Devanagari (० to ९), Bengali (০ to ৯) or full-width
// (０ to ９). A scorer who typed 7 meant 7, so the games area's boxes read each of those as
// the digit 0 to 9 before anything else.
// Nothing else changes: a box with anything but digits in it is still refused by name.

/** The first digit (zero) of each script read as 0 to 9. */
const zeros = [0x0660, 0x06f0, 0x0966, 0x09e6, 0xff10] as const;

/** The text with every digit of those scripts written as 0 to 9. */
export function westernDigits(text: string): string {
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const zero = zeros.find((z) => code >= z && code <= z + 9);
    out += zero === undefined ? char : String(code - zero);
  }
  return out;
}

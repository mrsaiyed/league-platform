// Whether a server's output holds a value the browser tests keep out of it (a sign-in
// code, a password, an address, a token). A value made only of digits (a 6-digit code)
// counts only where it stands as a number of its own: not inside a longer run of digits,
// and not as part of a decimal number such as a log line's `"durationMs":10.542482000000746`,
// which turned up a code by chance about once in a few dozen runs. Every way a code is
// logged still counts: alone, in JSON (`"123456"` or `:123456,`), in an address
// (`code=123456&`), in a sentence (`your code is 123456.`). Any other value counts wherever
// it appears.

/** Whether `output` holds `value`; an all-digit value only as a whole number. */
export function printsValue(output, value) {
  if (!value) return false;
  if (!/^\d+$/.test(value)) return output.includes(value);
  return new RegExp(`(?<!\\d)(?<!\\d\\.)${value}(?!\\d)(?!\\.\\d)`).test(output);
}

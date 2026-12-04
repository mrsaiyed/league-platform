// Contrast between text and background (T5 §1, C-1, P5 §2). The arithmetic lives in
// packages/contracts (design-contrast.ts) so that core refuses an unreadable design when it
// saves or publishes one (step 2.322, T-970); the site package draws by the same code.
export {
  contrastRatio,
  contrastWarnings,
  nearestReadableColor,
  type ContrastWarning,
} from '@srleagues/contracts';

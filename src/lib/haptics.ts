/**
 * Short vibrations for key wallet moments on the Seeker.
 * Silent no-op when the Vibration API is missing (desktop Safari, iOS, SSR).
 * In the Android shell it needs the VIBRATE permission (AndroidManifest.xml).
 */
const PATTERNS = {
  scan: [25],
  alert: [35, 35, 35],
  success: [20, 30, 45],
} as const;

export type HapticKind = keyof typeof PATTERNS;

export function haptic(kind: HapticKind): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate([...PATTERNS[kind]]);
  } catch {
    // Some browsers throw without a user gesture: vibration is optional.
  }
}

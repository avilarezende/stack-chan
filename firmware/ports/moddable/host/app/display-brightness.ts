export const DEFAULT_DISPLAY_BRIGHTNESS = 100

/** Clamp a stored brightness preference to the CoreS3 backlight range. Invalid values stay fully on. */
export function resolveDisplayBrightness(value: unknown): number {
  const numeric =
    typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : Number.NaN
  if (!Number.isFinite(numeric)) return DEFAULT_DISPLAY_BRIGHTNESS
  return Math.min(100, Math.max(1, Math.round(numeric)))
}

type BrightnessTarget = {
  brightness: number
}

/** Keep the panel lit at the configured level. This host does not auto-dim or follow the ambient sensor. */
export function applyDisplayBrightness(
  value: unknown,
  target: BrightnessTarget | undefined = (globalThis as { power?: BrightnessTarget }).power,
): number {
  const brightness = resolveDisplayBrightness(value)
  if (target) target.brightness = brightness
  return brightness
}

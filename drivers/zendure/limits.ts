/**
 * Model-aware power limits (watts).
 *
 * `power` is the limit for normal power control (set-power / set-output-limit),
 * `chargeMaxLimit` and `inverseMaxPower` are the ZENKI maximum charge / discharge limits.
 *
 * Models that are not listed keep the original community ceiling (2400 W).
 * Only add a model here after its limits have been verified on real hardware.
 */
export type ZenkiProperty = 'chargeMaxLimit' | 'inverseMaxPower';

export type PowerLimits = {
  power: number;
  chargeMaxLimit: number;
  inverseMaxPower: number;
};

export const DEFAULT_LIMITS: PowerLimits = {
  power: 2400,
  chargeMaxLimit: 2400,
  inverseMaxPower: 2400,
};

const MODEL_LIMITS: { name: string; match: RegExp; limits: PowerLimits }[] = [
  {
    // Matched against the normalised product string (lowercase, letters and digits only)
    name: 'SolarFlow 3000 Mix AC+',
    match: /3000/,
    limits: { power: 3000, chargeMaxLimit: 3000, inverseMaxPower: 3000 },
  },
];

function normalise(value: unknown): string {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Resolve the limits for a device from any identifying strings (product name, discovery id).
 */
export function resolveLimits(...identifiers: unknown[]): { model?: string; limits: PowerLimits } {
  for (const identifier of identifiers) {
    const text = normalise(identifier);
    if (!text) continue;
    const entry = MODEL_LIMITS.find((model) => model.match.test(text));
    if (entry) return { model: entry.name, limits: entry.limits };
  }
  return { limits: DEFAULT_LIMITS };
}

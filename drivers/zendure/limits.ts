/**
 * Model-aware power limits (watts).
 *
 * `power` is the limit for normal power control (set-power / set-output-limit).
 * `chargeMaxLimit` and `inverseMaxPower` are the ZENKI maximum charge / discharge limits.
 *
 * Models that are not listed keep the original community behaviour: normal power control
 * is limited to 2400 W and ZENKI limits are NOT writable, because their supported range
 * has not been established.
 */
export type ZenkiProperty = 'chargeMaxLimit' | 'inverseMaxPower';

export type PowerLimits = {
  power: number;
  chargeMaxLimit?: number;
  inverseMaxPower?: number;
};

export const DEFAULT_LIMITS: PowerLimits = {
  power: 2400,
};

type ModelEntry = {
  name: string;
  /**
   * Exact product identifiers as reported by the device (`product` in
   * http://<ip>/properties/report). Compared case-insensitively, ignoring
   * surrounding whitespace. No substring or pattern matching.
   */
  products: string[];
  limits: Required<PowerLimits>;
};

export const MODEL_LIMITS: ModelEntry[] = [
  {
    name: 'SolarFlow 3000 Mix AC+',
    // Verified against http://<ip>/properties/report
    products: ['solarFlow3000MixAC+'],
    limits: { power: 3000, chargeMaxLimit: 3000, inverseMaxPower: 3000 },
  },
];

function normalise(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

/**
 * Resolve the limits for a device from its exact product identifier.
 */
export function resolveLimits(product: unknown): { model?: string; limits: PowerLimits } {
  const id = normalise(product);
  if (id) {
    const entry = MODEL_LIMITS.find((model) => model.products.some((p) => normalise(p) === id));
    if (entry) return { model: entry.name, limits: entry.limits };
  }
  return { limits: DEFAULT_LIMITS };
}

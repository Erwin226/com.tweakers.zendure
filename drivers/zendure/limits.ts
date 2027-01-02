/**
 * Model-aware power limits (watts).
 *
 * `ChargePower` is the limit for normal charging power control (set-power / set-output-limit).
 * `DischargePower` is the limit for normal discharging power control (set-power / set-output-limit).
 * `chargeMaxLimit` and `inverseMaxPower` are the ZENKI maximum charge / discharge limits.
 *
 * Models that are not listed keep the original community behaviour: normal power control
 * is limited to 2400 W and ZENKI limits are NOT writable, because their supported range
 * has not been established.
 */
export type ZenkiProperty = 'chargeMaxLimit' | 'inverseMaxPower';

export type PowerLimits = {
  ChargePower: number;
  DischargePower: number;
  chargeMaxLimit?: number;
  inverseMaxPower?: number;
};

export const DEFAULT_LIMITS: PowerLimits = {
  ChargePower: 2400,
  DischargePower: 2400,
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
    name: 'SolarFlow 800',
    products: ['solarFlow800'],
    limits: { ChargePower: 800, DischargePower: 800, chargeMaxLimit: 800, inverseMaxPower: 800 },
  },

  {
    name: 'SolarFlow 800 Plus',
    // Verified against http://<ip>/properties/report
    products: ['solarFlow800+', 'solarFlow800Plus'],
    limits: { ChargePower: 1000, DischargePower: 800, chargeMaxLimit: 1000, inverseMaxPower: 800 },
  },

  {
    name: 'SolarFlow 800 Pro',
    products: ['solarFlow800Pro'],
    limits: { ChargePower: 2000, DischargePower: 800, chargeMaxLimit: 2000, inverseMaxPower: 800 },
  },

  {
    name: 'SolarFlow 800 Pro 2',
    products: ['solarFlow800Pro2'],
    limits: { ChargePower: 2000, DischargePower: 800, chargeMaxLimit: 2000, inverseMaxPower: 800 },
  },

  {
    name: 'SolarFlow 1600 AC+',
    // Verified against http://<ip>/properties/report
    products: ['solarFlow1600AC+'],
    limits: { ChargePower: 1600, DischargePower: 1600, chargeMaxLimit: 1600, inverseMaxPower: 1600 },
  },

  {
    name: 'SolarFlow 2400 AC',
    products: ['solarFlow2400AC'],
    limits: { ChargePower: 2400, DischargePower: 2400, chargeMaxLimit: 2400, inverseMaxPower: 2400 },
  },

  {
    name: 'SolarFlow 2400 AC+',
    // 'solarFlow2400AC+' verified against http://<ip>/properties/report
    products: ['solarFlow2400AC+', 'solarFlow2400ACPlus'],
    limits: { ChargePower: 2400, DischargePower: 2400, chargeMaxLimit: 2400, inverseMaxPower: 2400 },
  },

  {
    name: 'SolarFlow 2400 Pro',
    products: ['solarFlow2400Pro'],
    limits: { ChargePower: 2400, DischargePower: 2400, chargeMaxLimit: 2400, inverseMaxPower: 2400 },
  },

  {
    name: 'SolarFlow 3000 Mix AC+',
    // Verified against http://<ip>/properties/report
    products: ['solarFlow3000MixAC+'],
    limits: { ChargePower: 3000, DischargePower: 3000, chargeMaxLimit: 3000, inverseMaxPower: 3000 },
  },

  {
    name: 'SolarFlow 4000 Mix AC+',
    products: ['solarFlow4000MixAC+'],
    limits: { ChargePower: 4000, DischargePower: 4000, chargeMaxLimit: 4000, inverseMaxPower: 4000 },
  },

  {
    name: 'SolarFlow 4000 Mix Pro',
    products: ['solarFlow4000MixPro'],
    limits: { ChargePower: 4000, DischargePower: 4000, chargeMaxLimit: 4000, inverseMaxPower: 4000 },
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

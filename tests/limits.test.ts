// @ts-ignore Node built-in typings may not be included by this project's TypeScript config.
import assert from 'node:assert/strict';
// @ts-ignore Node built-in typings may not be included by this project's TypeScript config.
import { test } from 'node:test';
import { DEFAULT_LIMITS, MODEL_LIMITS, resolveLimits } from '../drivers/zendure/limits';

test('SolarFlow 3000 Mix AC+ is matched by its exact product identifier', () => {
  const { model, limits } = resolveLimits('solarFlow3000MixAC+');
  assert.equal(model, 'SolarFlow 3000 Mix AC+');
  assert.deepEqual(limits, { ChargePower: 3000, DischargePower: 3000, chargeMaxLimit: 3000, inverseMaxPower: 3000 });
});

test('matching ignores case and surrounding whitespace only', () => {
  assert.equal(resolveLimits('  SOLARFLOW3000MIXAC+ ').model, 'SolarFlow 3000 Mix AC+');
});

test('SolarFlow 2400 AC+ is matched by the identifier the device reports', () => {
  const { model, limits } = resolveLimits('solarFlow2400AC+');
  assert.equal(model, 'SolarFlow 2400 AC+');
  assert.deepEqual(limits, { ChargePower: 2400, DischargePower: 2400, chargeMaxLimit: 2400, inverseMaxPower: 2400 });
});

test('similar or partial identifiers do not match', () => {
  for (const product of [
    'solarFlow3000MixAC', // missing "+"
    'solarFlow3000',
    'SolarFlow 3000 Mix AC+', // spaces are not part of the identifier
    'solarFlow3000MixAC+2',
    'solarFlow4000MixAC+',
    '3000',
    'solarFlow2400',
  ]) {
    assert.equal(resolveLimits(product).model, undefined, product);
  }
});

test('unknown, missing and invalid products keep the community behaviour', () => {
  for (const product of ['unknownModel', '', undefined, null, 3000]) {
    const { model, limits } = resolveLimits(product);
    assert.equal(model, undefined);
    assert.equal(limits, DEFAULT_LIMITS);
    assert.equal(limits.ChargePower, 2400);
    assert.equal(limits.DischargePower, 2400);
    // ZENKI limits are not established, so ZENKI writes stay disabled
    assert.equal(limits.chargeMaxLimit, undefined);
    assert.equal(limits.inverseMaxPower, undefined);
  }
});

test('every model entry has a verified identifier and consistent limits', () => {
  for (const entry of MODEL_LIMITS) {
    assert.ok(entry.products.length > 0, `${entry.name} has no product identifier`);
    for (const value of Object.values(entry.limits)) {
      assert.ok(Number.isInteger(value) && value > 0);
    }
  }
});

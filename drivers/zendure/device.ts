import Homey, { DiscoveryResultMDNSSD } from 'homey';
import { PowerLimits, ZenkiProperty, resolveLimits } from './limits';

const ZENKI_MIN_CORRECTION_INTERVAL_MS = 10000;
const ZENDURE_POLLING_INTERVAL_MS = 15000;
const MIN_CONFIGURABLE_INTERVAL_SECONDS = 3;
const MAX_CONFIGURABLE_INTERVAL_SECONDS = 3600;

const ZENKI_PROPERTIES: ZenkiProperty[] = ['chargeMaxLimit', 'inverseMaxPower'];

const ZENKI_META: Record<ZenkiProperty, {
  suffix: 'charge' | 'discharge';
  target: { en: string; nl: string; de: string; fr: string };
  actual: { en: string; nl: string; de: string; fr: string };
}> = {
  chargeMaxLimit: {
    suffix: 'charge',
    target: {
      en: 'ZENKI requested charge limit', nl: 'ZENKI gevraagde laadlimiet',
      de: 'ZENKI angeforderte Ladegrenze', fr: 'Limite de charge ZENKI demandée',
    },
    actual: {
      en: 'ZENKI actual charge limit', nl: 'ZENKI actuele laadlimiet',
      de: 'ZENKI aktuelle Ladegrenze', fr: 'Limite de charge ZENKI actuelle',
    },
  },
  inverseMaxPower: {
    suffix: 'discharge',
    target: {
      en: 'ZENKI requested discharge limit', nl: 'ZENKI gevraagde ontlaadlimiet',
      de: 'ZENKI angeforderte Entladegrenze', fr: 'Limite de décharge ZENKI demandée',
    },
    actual: {
      en: 'ZENKI actual discharge limit', nl: 'ZENKI actuele ontlaadlimiet',
      de: 'ZENKI aktuelle Entladegrenze', fr: 'Limite de décharge ZENKI actuelle',
    },
  },
};

class ZendureDevice extends Homey.Device {

  private pollInterval?: NodeJS.Timeout;
  private polling = false;
  private zenkiMinCorrectionIntervalSeconds = ZENKI_MIN_CORRECTION_INTERVAL_MS / 1000;
  private dailyCycles = { day: '', kWh: 0 };
  private product?: string;
  // Requested ZENKI limits (persisted) and which ZENKI properties the device exposes
  private zenkiTargets: Partial<Record<ZenkiProperty, number>> = {};
  private zenkiSupported: Partial<Record<ZenkiProperty, boolean>> = {};
  // Optional watchdog (disabled by default, persisted) and time of the last correction attempt
  private zenkiMonitor: Partial<Record<ZenkiProperty, boolean>> = {};
  private zenkiLastCorrection: Partial<Record<ZenkiProperty, number>> = {};
  private zenkiListeners = new Set<ZenkiProperty>();
  // Bumped whenever a Flow/toggle changes a limit or monitoring, so queued corrections can detect they are outdated
  private zenkiRevision: Partial<Record<ZenkiProperty, number>> = {};
  private zenkiEnsured: Partial<Record<ZenkiProperty, 'read' | 'write'>> = {};
  // Every property write to the device (power control, ZENKI, watchdog, pass mode, smartMode, ...) goes through this chain
  private writeQueue: Promise<void> = Promise.resolve();
  private ip?: string;
  private sn?: string;

  private chargeMeter: number = 0;
  private dischargeMeter: number = 0;
  private lastPowerMeter?: number;
  private lastPowerMeterValue?: number;

  // Track last seen smartMode to avoid redundant writes
  private lastSmartMode?: number;

  private currentValues: {
    outputHomePower?: number;
    packInputPower?: number;
    outputPackPower?: number;
    gridInputPower?: number;
    solarInputPower?: number;
    gridOffPower?: number;
    gridOffMode?: number;
    electricLevel?: number;
    minSoc?: number;
    socSet?: number;
    hyperTmp?: number;
    passMode?: number;
    gridReverse?: number;
  } = {};
  private syncingOffGridSetting = false;
  private syncingSocSettings = false;

  onDiscoveryResult(discoveryResult: DiscoveryResultMDNSSD) {
    this.log(`Discovery result: ${JSON.stringify(this.getData().id)} ${JSON.stringify(discoveryResult)}`);
    return discoveryResult.id === this.getData().id;
  }

  async onDiscoveryAvailable(discoveryResult: DiscoveryResultMDNSSD) {
    if (!this.isValidIp(discoveryResult.address)) {
      this.log(`Ignoring invalid discovery address: ${discoveryResult.address}`);
      return;
    }

    this.ip = discoveryResult.address;
    await this.setStoreValue('ip', discoveryResult.address);
    await this.setSettings({ ip_address: discoveryResult.address });
    this.log(`Discovery available: ${JSON.stringify(discoveryResult)}`);
    this.startPolling();
  }

  async onDiscoveryAddressChanged(discoveryResult: DiscoveryResultMDNSSD) {
    if (!this.isValidIp(discoveryResult.address)) {
      this.log(`Ignoring invalid discovery address: ${discoveryResult.address}`);
      return;
    }

    this.ip = discoveryResult.address;
    await this.setStoreValue('ip', discoveryResult.address);
    await this.setSettings({ ip_address: discoveryResult.address });
    this.log(`Discovery address changed: ${discoveryResult.address}`);
  }

  onDiscoveryLastSeenChanged(discoveryResult: DiscoveryResultMDNSSD) {
    // When the device is offline, try to reconnect here
    // this.api.reconnect().catch(this.error);
  }

  /**
   * onInit is called when the device is initialized.
   */
  async onInit() {
    this.log('MyDevice has been initialized');

    if (!this.hasCapability('meter_power.charged')) {
      await this.addCapability('meter_power.charged');
    }
    if (!this.hasCapability('meter_power.discharged')) {
      await this.addCapability('meter_power.discharged');
    }
    if (!this.hasCapability('efficiency')) {
      await this.addCapability('efficiency');
    }
    if (!this.hasCapability('measure_power.charge')) {
      await this.addCapability('measure_power.charge');
    }
    if (!this.hasCapability('measure_power.discharge')) {
      await this.addCapability('measure_power.discharge');
    }
    if (!this.hasCapability('measure_power.solar')) {
      await this.addCapability('measure_power.solar');
    }
    if (!this.hasCapability('measure_power.offgrid')) {
      await this.addCapability('measure_power.offgrid');
    }

    for (const capability of ['battery_state', 'daily_cycles', 'measure_temperature.battery']) {
      if (!this.hasCapability(capability)) {
        await this.addCapability(capability);
      }
    }

    if (!this.hasCapability('pass_mode')) {
      await this.addCapability('pass_mode');
    }
    if (!this.hasCapability('grid_reverse')) {
      await this.addCapability('grid_reverse');
    }

    if (!this.hasCapability('target_power')) {
      await this.addCapability('target_power');
    }

    // Load persistent meter values from storage
    this.dailyCycles = this.getStoreValue('dailyCycles') || { day: '', kWh: 0 };
    const configuredIp = this.getSetting('ip_address');
    const storedIp = this.getStoreValue('ip');
    const dataAddress = this.getData().address;
    this.ip = undefined;
    if (this.isValidIp(configuredIp)) {
      this.ip = configuredIp;
    } else if (this.isValidIp(storedIp)) {
      this.ip = storedIp;
    } else if (this.isValidIp(dataAddress)) {
      this.ip = dataAddress;
    }
    if (this.isValidIp(this.ip) && configuredIp !== this.ip) {
      await this.setSettings({ ip_address: this.ip });
    }
    this.sn = this.getStoreValue('sn');
    this.product = this.getStoreValue('product') || undefined;
    this.zenkiMinCorrectionIntervalSeconds = this.getConfiguredIntervalSeconds(
      'zenki_min_correction_interval_seconds',
      ZENKI_MIN_CORRECTION_INTERVAL_MS / 1000
    );
    await this.setSettings({ model_name: resolveLimits(this.product).model ?? '' });
    await this.loadZenki();
    this.chargeMeter = this.getStoreValue('chargeMeter') || 0;
    this.dischargeMeter = this.getStoreValue('dischargeMeter') || 0;
    this.log(`Loaded persistent meters - charge: ${this.chargeMeter} kWh, discharge: ${this.dischargeMeter} kWh`);

    // Set initial capability values from stored data
    this.setCapabilityValue('meter_power.charged', this.chargeMeter);
    this.setCapabilityValue('meter_power.discharged', this.dischargeMeter);
    this.setCapabilityValue(
      'efficiency',
      this.chargeMeter > 0 ? Math.round(this.dischargeMeter / this.chargeMeter * 1000) / 10 : 100
    );

    if (this.ip) {
      this.startPolling();
    }

    this.registerCapabilityListener("target_power", async (value) => {
//      const mode = this.getCapabilityValue("target_power_mode");
//      if (mode !== "homey") return;
      await this.applyTargetPower(value);
    });

  }

  async applyTargetPower(value: number) {
   if (value > 0) {
     await this.setPower(-value);
     this.log(`Charging at ${-value}W`);
   } else if (value < 0) {
     await this.setPower(Math.abs(value));
     this.log(`Discharging at ${Math.abs(value)}W`);
   } else {
     await this.setPower(value);
     this.log("Battery idle");
   }
  }

  /**
   * Flow action: set-power
   * Rule:
   *  - power == 0  => smartMode = 0
   *  - power != 0  => smartMode = 1 (both charge/discharge) and keep it 1 for 100->200->300 etc.
   */
  async setPower(power: number) {
    if (!Number.isFinite(power)) {
      throw new Error('Invalid power value');
    }

    const minPower = -this.getLimits().ChargePower;
    const maxPower = this.getLimits().DischargePower;
    if (power > maxPower || power < minPower) {
      throw new Error(`Power must be between ${minPower} and ${maxPower} W for this device`);
    }

    this.log(`Setting power to: ${power}W`);

    try {
      // Non-zero => smartMode ON
      const request = {
        smartMode: power === 0 ? 0 : 1,
        acMode: power < 0 ? 1 : 2,
        inputLimit: power < 0 ? Math.abs(power) : 0,
        outputLimit: power > 0 ? power : 0,
      };

      await this.sendRequest(request);
    } catch (error) {
      this.error('Error setting power:', error);
      throw error;
    }
  }

  async setOutputLimit(rawLimit: number) {
    if (!Number.isFinite(rawLimit)) {
      throw new Error('Invalid output limit');
    }

    const limit = Math.max(0, Math.min(this.getLimits().DischargePower, Math.round(rawLimit)));
    this.log(`Setting output limit to: ${limit}W (raw=${rawLimit})`);

    try {
      await this.sendRequest({ outputLimit: limit });
    } catch (error) {
      this.error('Error setting output limit:', error);
      throw error;
    }
  }

  async setMinSoc(rawPercent: number) {
    if (!Number.isFinite(rawPercent)) {
      throw new Error('Invalid minimum SOC');
    }

    const percent = Math.max(5, Math.min(50, Math.round(rawPercent)));
    const rawValue = percent * 10;
    this.log(`Setting minSoc to: ${percent}% (raw=${rawValue})`);

    try {
      await this.sendRequest({ minSoc: rawValue });
    } catch (error) {
      this.error('Error setting minSoc:', error);
      throw error;
    }
  }

  async setMaxSoc(rawPercent: number) {
    if (!Number.isFinite(rawPercent)) {
      throw new Error('Invalid maximum SOC');
    }

    const percent = Math.max(70, Math.min(100, Math.round(rawPercent)));
    const rawValue = percent * 10;
    this.log(`Setting maxSoc to: ${percent}% (raw=${rawValue})`);

    try {
      await this.sendRequest({ socSet: rawValue });
    } catch (error) {
      this.error('Error setting maxSoc:', error);
      throw error;
    }
  }

  async setPassMode(rawMode: number) {
    if (!Number.isFinite(rawMode)) {
      throw new Error('Invalid bypass mode');
    }

    const mode = Math.max(0, Math.min(2, Math.round(rawMode)));
    this.log(`Setting passMode to: ${mode}`);

    try {
      await this.sendRequest({ passMode: mode });
    } catch (error) {
      this.error('Error setting passMode:', error);
      throw error;
    }
  }

  async setOffGridPort(rawState: number) {
    if (!Number.isFinite(rawState)) {
      throw new Error('Invalid off-grid port state');
    }

    const state = Math.round(rawState);
    if (state !== 0 && state !== 1 && state !== 2) {
      throw new Error('Off-grid port state must be 0 (On), 1 (Eco), or 2 (Off)');
    }
    this.log(`Setting gridOffMode to: ${state}`);

    try {
      await this.sendRequest({ gridOffMode: state });
    } catch (error) {
      this.error('Error setting gridOffMode:', error);
      throw error;
    }
  }

  async setGridReverse(rawMode: number) {
    if (!Number.isFinite(rawMode)) {
      throw new Error('Invalid grid export mode');
    }

    const mode = Math.max(0, Math.min(2, Math.round(rawMode)));
    this.log(`Setting gridReverse to: ${mode}`);

    try {
      await this.sendRequest({ gridReverse: mode });
    } catch (error) {
      this.error('Error setting gridReverse:', error);
      throw error;
    }
  }

  /**
   * Start polling the device at the configured interval.
   */
  private startPolling(intervalMs?: number) {
    if (this.pollInterval) return;
    const tick = async () => {
      // Skip this tick if the previous poll is still running (slow device/network)
      if (this.polling) return;
      this.polling = true;
      try {
        await this.pollDevice();
      } catch (error) {
        this.error('Error polling device:', error);
      } finally {
        this.polling = false;
      }
    };
    void tick();
    this.pollInterval = setInterval(
      tick,
      intervalMs ?? this.getConfiguredIntervalSeconds(
        'zendure_polling_interval_seconds',
        ZENDURE_POLLING_INTERVAL_MS / 1000
      ) * 1000
    );
  }

  /**
   * Stop polling the device
   */
  private stopPolling() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = undefined;
    }
  }

  /**
   * Set the power output of the device
   */
  private sendRequest(properties: any): Promise<any> {
    return this.enqueueWrite(() => this.sendRequestNow(properties));
  }

  /**
   * Performs the actual write including the existing single retry. Only call through the write queue.
   */
  private async sendRequestNow(properties: any, retry: number = 0): Promise<any> {
    if (!this.ip) {
      throw new Error('Device IP address not available');
    }

    const endpoint = `http://${this.ip}/properties/write`;
    const reqData = JSON.stringify({ sn: this.sn, properties: properties })
    this.log(`Setting power output to ${reqData} at ${endpoint}`);
    
    try {
      const fetch = (await import('node-fetch')).default;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: reqData,
      });

      if (!response.ok) {
        if (retry < 1) {
          return await this.sendRequestNow(properties, retry + 1);
        }
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const result = await response.json();
      this.log('Request successful:', result);
      return result;
    } catch (error) {
      this.error(`Error sending request: ${error}`);
      if (retry < 1) {
        return await this.sendRequestNow(properties, retry + 1);
      }
      throw error;
    }
  }

  /**
   * Query the device for current status
   */
  private async pollDevice(retry: number = 0) {
    this.log(`Polling device at ${this.ip}`);

    const endpoint = `http://${this.ip}/properties/report`;
    try {
      const fetch = (await import('node-fetch')).default;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      let response;
      let result: any;
      try {
        response = await fetch(endpoint, { method: 'GET', signal: controller.signal });
        if (response.ok) {
          result = await response.json() as any;
        }
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok) {
        if (retry < 1) {
          await this.pollDevice(retry + 1);
          return;
        }
        this.setUnavailable();
        return;
      }
    
      this.log(`Result: ${this.ip} ${JSON.stringify(result)}`);

      if (!result || !result.properties) {
        this.log(`No properties received`);
        if (retry < 1) {
          await this.pollDevice(retry + 1);
          return;
        }
        this.setUnavailable();
        return;
      }

      const {
        outputHomePower,
        packInputPower,
        outputPackPower,
        gridInputPower,
        solarInputPower,
        gridOffPower,
        gridOffMode,
        electricLevel,
        minSoc,
        socSet,
        hyperTmp,
        smartMode,
        outputLimit,
        passMode,
        gridReverse,
      } = result.properties;

      // Battery charge/discharge at pack level. Fall back to AC fields if missing.
      const batteryDischarge = packInputPower ?? outputHomePower;
      const batteryCharge = outputPackPower ?? gridInputPower;

      this.currentValues = {
        outputHomePower: outputHomePower > 0 ? outputHomePower + this.getOutputCorrection() : outputHomePower,
        packInputPower: batteryDischarge > 0 ? batteryDischarge + this.getOutputCorrection() : batteryDischarge,
        outputPackPower: batteryCharge,
        gridInputPower,
        solarInputPower,
        gridOffPower,
        gridOffMode,
        electricLevel,
        minSoc: typeof minSoc === 'number' && Number.isFinite(minSoc) ? minSoc / 10 : undefined,
        socSet: typeof socSet === 'number' && Number.isFinite(socSet) ? socSet / 10 : undefined,
        hyperTmp: (hyperTmp - 2731) / 10,
        passMode,
        gridReverse,
      };

      // Only treat as invalid when truly missing (0 is valid!)
      if (this.currentValues.outputHomePower === undefined || this.currentValues.gridInputPower === undefined) {
        this.log(`No power values received`);
        if (retry < 1) {
          await this.pollDevice(retry + 1);
          return;
        }
        this.setUnavailable();
        return;
      }

      // Store SN once
      if (!this.sn) {
        this.sn = result.sn;
        this.setStoreValue('sn', result.sn);
      }

      /**
       * smartMode policy:
       *  - When device is idle (outputLimit=0 and no import/export): smartMode must be 0
       *  - When device is active (any import/export OR outputLimit != 0): smartMode must be 1
       *
       * This also "catches" HA commands: if HA sets outputLimit=0, Homey will flip smartMode to 0 in max 15s.
       */
      const isIdle =
        (outputLimit === 0 || outputLimit === undefined) &&
        (outputHomePower === 0 || outputHomePower === undefined) &&
        (gridInputPower === 0 || gridInputPower === undefined);

      if (isIdle && smartMode !== undefined && smartMode !== 0 && this.lastSmartMode !== 0) {
        this.log(`Device idle and smartMode=${smartMode}; setting smartMode=0`);
        await this.sendRequest({ smartMode: 0 });
      }

      if (!isIdle && smartMode !== undefined && smartMode !== 1 && this.lastSmartMode !== 1) {
        this.log(`Device active and smartMode=${smartMode}; setting smartMode=1`);
        await this.sendRequest({ smartMode: 1 });
      }

      this.lastSmartMode = smartMode;

      await this.processCurrentValues();

      const powerPerHour = (this.currentValues.outputPackPower || 0) - (this.currentValues.packInputPower || 0);
      if (this.lastPowerMeter && this.lastPowerMeterValue !== undefined) {
        const avgPowerPerHour = (powerPerHour + this.lastPowerMeterValue) / 2;
        let timeDelta = (Date.now() - this.lastPowerMeter) / 1000;
        if (timeDelta < 60) {
          try {
            if (avgPowerPerHour >= 0) {
              this.chargeMeter += avgPowerPerHour / 3600 * timeDelta / 1000;
              await this.setStoreValue('chargeMeter', this.chargeMeter);
            } else {
              this.dischargeMeter += -avgPowerPerHour / 3600 * timeDelta / 1000;
              await this.setStoreValue('dischargeMeter', this.dischargeMeter);
            }
          } catch (error) {
            this.error('Error storing meter:', error);
          }

          this.setCapabilityValue(
            'efficiency',
            this.chargeMeter > 0 ? Math.round(this.dischargeMeter / this.chargeMeter * 1000) / 10 : 100
          );
          this.log(`Power in charge: ${this.chargeMeter} discharge: ${this.dischargeMeter} avg: ${avgPowerPerHour}`);
        }
      }
      this.setCapabilityValue('meter_power.charged', this.chargeMeter);
      this.setCapabilityValue('meter_power.discharged', this.dischargeMeter);
      // Optional extras must never make the device unavailable or break the core polling
      try {
        await this.updateBatteryInsights(result, batteryCharge, batteryDischarge, powerPerHour);
        await this.updateZenki(result);
      } catch (error) {
        this.error('Error updating battery insights / ZENKI:', error);
      }
      this.lastPowerMeterValue = powerPerHour;
      this.lastPowerMeter = Date.now();

      this.setAvailable(); 
    } catch (error) {
      this.log(`Error: ${error}`);
      if (retry < 1) {
        await this.pollDevice(retry + 1);
        return;
      }
      this.setUnavailable();
    }
  }

  /**
   * Power limits for this device. Unknown models keep the community default.
   */
  private getLimits(): PowerLimits {
    return resolveLimits(this.product).limits;
  }

  /**
   * ZENKI limits are only writable when the device exposes the property AND the model's
   * supported range is known. Returns the maximum, or undefined when not writable.
   */
  private getZenkiMax(property: ZenkiProperty): number | undefined {
    return this.zenkiSupported[property] ? this.getLimits()[property] : undefined;
  }

  private async loadZenki() {
    for (const property of ZENKI_PROPERTIES) {
      const saved = this.getStoreValue(`zenki_target_${property}`);
      const max = this.getLimits()[property];
      if (max !== undefined && Number.isInteger(saved) && saved >= 0 && saved <= max) {
        this.zenkiTargets[property] = saved;
      }
      this.zenkiMonitor[property] = this.getStoreValue(`zenki_monitor_${property}`) === true;
      if (this.getStoreValue(`zenki_supported_${property}`) === true) {
        this.zenkiSupported[property] = true;
        await this.ensureZenkiCapabilities(property);
      }
    }
  }

  /**
   * Add the ZENKI capabilities. The actual limit is read-only and shown whenever the device
   * reports the property. The requested limit and the watchdog toggle are only added when
   * the model's supported range is known, i.e. when writing is enabled.
   */
  private async ensureZenkiCapabilities(property: ZenkiProperty) {
    const meta = ZENKI_META[property];
    const writable = this.getZenkiMax(property) !== undefined;
    const level = writable ? 'write' : 'read';
    if (this.zenkiEnsured[property] === level || (this.zenkiEnsured[property] === 'write' && !writable)) return;

    const actualId = `measure_power.zenki_actual_${meta.suffix}`;
    if (!this.hasCapability(actualId)) await this.addCapability(actualId);
    await this.setCapabilityOptions(actualId, { title: meta.actual }).catch(this.error.bind(this));

    if (writable) {
      const targetId = `measure_power.zenki_target_${meta.suffix}`;
      if (!this.hasCapability(targetId)) await this.addCapability(targetId);
      await this.setCapabilityOptions(targetId, { title: meta.target }).catch(this.error.bind(this));
      await this.setCapabilityValue(targetId, this.zenkiTargets[property] ?? null).catch(this.error.bind(this));

      const monitorId = `zenki_monitor_${meta.suffix}`;
      if (!this.hasCapability(monitorId)) await this.addCapability(monitorId);
      await this.setCapabilityValue(monitorId, this.zenkiMonitor[property] === true).catch(this.error.bind(this));
      if (!this.zenkiListeners.has(property)) {
        this.zenkiListeners.add(property);
        this.registerCapabilityListener(monitorId, async (value: boolean) => {
          await this.setZenkiMonitoring(property, value);
        });
      }
    }
    this.zenkiEnsured[property] = level;
  }

  /**
   * Detect product name and ZENKI support from the report, and publish the actual limits.
   */
  private async updateZenki(result: any) {
    if (typeof result.product === 'string' && result.product && result.product !== this.product) {
      this.product = result.product;
      await this.setStoreValue('product', result.product).catch(this.error.bind(this));
      const { model } = resolveLimits(this.product);
      await this.setSettings({ model_name: model ?? '' });
      this.log(model
        ? `Product "${this.product}" is ${model}`
        : `Product "${this.product}" is not in the model table: community power limits apply and ZENKI limits are read-only`);
      // Limits may have changed now that the model is known
      for (const property of ZENKI_PROPERTIES) {
        if (this.zenkiSupported[property]) await this.ensureZenkiCapabilities(property);
      }
    }

    const properties = result.properties ?? {};
    for (const property of ZENKI_PROPERTIES) {
      const actual = properties[property];
      if (typeof actual !== 'number' || !Number.isFinite(actual)) continue;
      if (!this.zenkiSupported[property]) {
        this.zenkiSupported[property] = true;
        await this.setStoreValue(`zenki_supported_${property}`, true).catch(this.error.bind(this));
      }
      await this.ensureZenkiCapabilities(property);
      await this.setCapabilityValue(`measure_power.zenki_actual_${ZENKI_META[property].suffix}`, actual)
        .catch(this.error.bind(this));
      await this.enforceZenkiLimit(property, actual);
    }
  }

  /**
   * Watchdog: if monitoring is enabled and the device reports a limit above the requested
   * maximum, write the requested maximum back. Never raises a limit: a lower reported value
   * (e.g. intentionally reduced by ZENKI) is left alone. Corrections are at least 10 s apart
   * and a failed request never throws into the poll loop.
   */
  private async enforceZenkiLimit(property: ZenkiProperty, actual: number) {
    const target = this.zenkiTargets[property];
    if (this.getZenkiMax(property) === undefined || !this.zenkiMonitor[property] || target === undefined || actual <= target) return;

    const now = Date.now();
    if (now - (this.zenkiLastCorrection[property] ?? 0)
      < this.zenkiMinCorrectionIntervalSeconds * 1000) return;
    this.zenkiLastCorrection[property] = now;
    const revision = this.zenkiRevision[property] ?? 0;

    try {
      await this.enqueueWrite(async () => {
        // Re-check the latest state right before writing: skip if the requested limit or the
        // monitoring state changed while this correction was waiting in the queue.
        const current = this.zenkiTargets[property];
        if ((this.zenkiRevision[property] ?? 0) !== revision) return;
        if (!this.zenkiMonitor[property] || current === undefined || actual <= current) return;
        this.log(`ZENKI watchdog: ${property} is ${actual} W, requested maximum ${current} W; correcting`);
        await this.writeProperties({ [property]: current });
      });
    } catch (error) {
      this.error(`ZENKI watchdog: failed to correct ${property}:`, error);
    }
  }

  /**
   * Flow action / toggle: enable or disable the watchdog for one ZENKI limit.
   * Disabling only stops corrections; it never changes the limit on the device.
   */
  async setZenkiMonitoring(property: ZenkiProperty, enabled: boolean) {
    if (enabled) {
      this.assertZenkiWritable(property);
      if (this.zenkiTargets[property] === undefined) throw new Error('Set the ZENKI limit first');
    }
    this.zenkiRevision[property] = (this.zenkiRevision[property] ?? 0) + 1;
    this.zenkiMonitor[property] = enabled;
    this.zenkiLastCorrection[property] = undefined;
    await this.setStoreValue(`zenki_monitor_${property}`, enabled);
    if (this.hasCapability(`zenki_monitor_${ZENKI_META[property].suffix}`)) {
      await this.setCapabilityValue(`zenki_monitor_${ZENKI_META[property].suffix}`, enabled).catch(this.error.bind(this));
    }
  }

  private assertZenkiWritable(property: ZenkiProperty): number {
    if (!this.zenkiSupported[property]) throw new Error('This device does not report this ZENKI limit');
    const max = this.getLimits()[property];
    if (max === undefined) {
      throw new Error('ZENKI limits are not enabled for this device model: its supported range has not been established');
    }
    return max;
  }

  /**
   * Serialise all property writes to the device. A failed task never blocks later tasks:
   * the caller still receives the error, the chain itself continues.
   */
  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(task);
    this.writeQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  /**
   * Write properties and require an explicit acknowledgement. Throws on any failure.
   */
  private async writeProperties(properties: Record<string, number>): Promise<void> {
    if (!this.ip || !this.sn) throw new Error('Device not available');
    const fetch = (await import('node-fetch')).default;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(`http://${this.ip}/properties/write`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sn: this.sn, properties }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json() as any;
      if (result?.success !== true) throw new Error('Device did not acknowledge the write');
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Flow action: set the requested ZENKI maximum charge / discharge power (0 .. model limit).
   */
  async setZenkiLimit(property: ZenkiProperty, rawLimit: number) {
    if (!Number.isFinite(rawLimit)) throw new Error('Invalid limit');
    const limit = Math.round(rawLimit);
    const max = this.assertZenkiWritable(property);
    if (limit < 0 || limit > max) throw new Error(`Limit must be between 0 and ${max} W for this device`);
    // Invalidate any queued watchdog correction that was based on the previous limit
    this.zenkiRevision[property] = (this.zenkiRevision[property] ?? 0) + 1;

    await this.enqueueWrite(async () => {
      await this.writeProperties({ [property]: limit });
      this.zenkiTargets[property] = limit;
      await this.setStoreValue(`zenki_target_${property}`, limit);
      await this.setCapabilityValue(`measure_power.zenki_target_${ZENKI_META[property].suffix}`, limit)
        .catch(this.error.bind(this));
    });
    this.log(`ZENKI ${property} set to ${limit} W`);
  }

  private localDay(timestamp: number): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: this.homey.clock.getTimezone(), year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(timestamp);
  }

  /**
   * Battery state, cell temperature and cycles of today.
   * Must run before lastPowerMeter/lastPowerMeterValue are updated for this poll.
   */
  private async updateBatteryInsights(result: any, charge: number | undefined, discharge: number | undefined, powerPerHour: number) {
    const chargePower = Number(charge || 0);
    const dischargePower = Number(discharge || 0);
    const state = chargePower > dischargePower ? 'charging' : dischargePower > chargePower ? 'discharging' : 'idle';
    await this.setCapabilityValue('battery_state', state).catch(this.error.bind(this));

    // Hottest cell/pack temperature, if the device reports pack data
    const temps = (Array.isArray(result.packData) ? result.packData : [])
      .map((pack: any) => pack?.maxTemp)
      .filter((t: unknown): t is number => typeof t === 'number' && Number.isFinite(t) && t > 0);
    await this.setCapabilityValue('measure_temperature.battery', temps.length ? (Math.max(...temps) - 2731) / 10 : null)
      .catch(this.error.bind(this));

    // Cycles of today = discharged energy today / capacity (resets at local midnight)
    const now = Date.now();
    const day = this.localDay(now);
    if (this.dailyCycles.day !== day) this.dailyCycles = { day, kWh: 0 };
    if (this.lastPowerMeter && this.lastPowerMeterValue !== undefined
      && now > this.lastPowerMeter && now - this.lastPowerMeter < 60000
      && this.localDay(this.lastPowerMeter) === day) {
      // powerPerHour > 0 is charging, < 0 is discharging (W); trapezoid over the interval
      const avgDischarge = (Math.max(0, -powerPerHour) + Math.max(0, -this.lastPowerMeterValue)) / 2;
      this.dailyCycles.kWh += avgDischarge * (now - this.lastPowerMeter) / 3600000000;
    }
    await this.setStoreValue('dailyCycles', this.dailyCycles).catch(this.error.bind(this));
    const capacity = Number(this.getSetting('battery_capacity_kwh') || 0);
    await this.setCapabilityValue(
      'daily_cycles',
      capacity > 0 ? Math.round(this.dailyCycles.kWh / capacity * 1000) / 1000 : null,
    ).catch(this.error.bind(this));
  }

  private async processCurrentValues() {
    if (this.currentValues.outputHomePower !== undefined && this.currentValues.gridInputPower !== undefined && this.currentValues.electricLevel !== undefined && this.currentValues.minSoc !== undefined && this.currentValues.hyperTmp !== undefined)  {
      this.log(`Power: home=${this.currentValues.outputHomePower} packIn=${this.currentValues.packInputPower} packOut=${this.currentValues.outputPackPower} grid=${this.currentValues.gridInputPower} soc=${this.currentValues.electricLevel} minSoc=${this.currentValues.minSoc}`);
      this.setCapabilityValue('measure_power', this.currentValues.gridInputPower || -this.currentValues.outputHomePower)
        .catch(this.error.bind(this));
      this.setCapabilityValue('measure_power.charge', this.currentValues.outputPackPower || 0).catch(this.error.bind(this));
      this.setCapabilityValue('measure_power.discharge', this.currentValues.packInputPower || 0).catch(this.error.bind(this));
      this.setCapabilityValue('measure_power.solar', this.currentValues.solarInputPower ?? 0).catch(this.error.bind(this));
      this.setCapabilityValue('measure_power.offgrid', this.currentValues.gridOffPower ?? 0).catch(this.error.bind(this));
      this.setCapabilityValue('pass_mode', String(this.currentValues.passMode ?? 0)).catch(this.error.bind(this));
      this.setCapabilityValue('grid_reverse', String(this.currentValues.gridReverse ?? 0)).catch(this.error.bind(this));
      this.setCapabilityValue('measure_temperature', this.currentValues.hyperTmp);

      const reportedMode = Number(this.currentValues.gridOffMode);
      if (this.currentValues.gridOffMode !== undefined
        && Number.isInteger(reportedMode)
        && reportedMode >= 0
        && reportedMode <= 2) {
        const settingValue = String(this.getSetting('off_grid_port_state') ?? '0');
        const reportedValue = String(reportedMode);
        if (settingValue !== reportedValue) {
          this.syncingOffGridSetting = true;
          try {
            await this.setSettings({ off_grid_port_state: reportedValue });
          } catch (error) {
            this.error('Error syncing off-grid port setting:', error);
          } finally {
            this.syncingOffGridSetting = false;
          }
        }
      }

      const socSettings: { minimum_soc_percentage?: number; maximum_soc_percentage?: number } = {};
      const reportedMinSoc = Number(this.currentValues.minSoc);
      if (this.currentValues.minSoc !== undefined
        && Number.isInteger(reportedMinSoc)
        && reportedMinSoc >= 5
        && reportedMinSoc <= 50
        && Number(this.getSetting('minimum_soc_percentage')) !== reportedMinSoc) {
        socSettings.minimum_soc_percentage = reportedMinSoc;
      }
      const reportedMaxSoc = Number(this.currentValues.socSet);
      if (this.currentValues.socSet !== undefined
        && Number.isInteger(reportedMaxSoc)
        && reportedMaxSoc >= 70
        && reportedMaxSoc <= 100
        && Number(this.getSetting('maximum_soc_percentage')) !== reportedMaxSoc) {
        socSettings.maximum_soc_percentage = reportedMaxSoc;
      }
      if (Object.keys(socSettings).length > 0) {
        this.syncingSocSettings = true;
        try {
          await this.setSettings(socSettings);
        } catch (error) {
          this.error('Error syncing SoC settings:', error);
        } finally {
          this.syncingSocSettings = false;
        }
      }

      if (this.getMinSocCorrectionEnabled()) {
        const minSoc = this.currentValues.minSoc;
        let level = Math.round((this.currentValues.electricLevel - minSoc) / (100 - minSoc) * 100);
        if (level < 0) {
          level = 0;
        }
        this.log(`Setting battery level to ${minSoc} ${level}`);
        this.setCapabilityValue('measure_battery', level);
      } else {
        this.setCapabilityValue('measure_battery', this.currentValues.electricLevel);
      }
    }
  }

  /**
   * Reset the charge and discharge meters
   */
  async resetMeters() {
    this.log('Resetting charge and discharge meters');
    
    this.chargeMeter = 0;
    this.dischargeMeter = 0;
    
    try {
      await this.setStoreValue('chargeMeter', this.chargeMeter);
      await this.setStoreValue('dischargeMeter', this.dischargeMeter);
      
      this.setCapabilityValue('meter_power.charged', this.chargeMeter);
      this.setCapabilityValue('meter_power.discharged', this.dischargeMeter);
      
      this.log('Meters reset successfully');
    } catch (error) {
      this.error('Error resetting meters:', error);
      throw error;
    }
  }

  async onAdded() {
    this.log('MyDevice has been added');
  }

  async onSettings({
    oldSettings,
    newSettings,
    changedKeys,
  }: {
    oldSettings: { [key: string]: boolean | string | number | undefined | null };
    newSettings: { [key: string]: boolean | string | number | undefined | null };
    changedKeys: string[];
  }): Promise<string | void> {
    this.log('MyDevice settings were changed');

    let updatedPollingIntervalSeconds: number | undefined;
    let updatedZenkiCorrectionIntervalSeconds: number | undefined;
    for (const setting of ['zenki_min_correction_interval_seconds', 'zendure_polling_interval_seconds']) {
      if (!changedKeys.includes(setting)) continue;
      const interval = newSettings[setting];
      if (typeof interval !== 'number'
        || !Number.isInteger(interval)
        || interval < MIN_CONFIGURABLE_INTERVAL_SECONDS
        || interval > MAX_CONFIGURABLE_INTERVAL_SECONDS) {
        throw new Error(`Interval must be an integer between ${MIN_CONFIGURABLE_INTERVAL_SECONDS} and ${MAX_CONFIGURABLE_INTERVAL_SECONDS} seconds`);
      }
      if (setting === 'zendure_polling_interval_seconds') {
        updatedPollingIntervalSeconds = interval;
      } else {
        updatedZenkiCorrectionIntervalSeconds = interval;
      }
    }

    if (changedKeys.includes('minimum_soc_percentage')) {
      if (!this.syncingSocSettings) {
        const percentage = newSettings.minimum_soc_percentage;
        if (typeof percentage !== 'number'
          || !Number.isInteger(percentage)
          || percentage < 5
          || percentage > 50) {
          throw new Error('Minimum SoC must be an integer between 5% and 50%');
        }
        await this.setMinSoc(percentage);
      }
    }

    if (changedKeys.includes('maximum_soc_percentage')) {
      if (!this.syncingSocSettings) {
        const percentage = newSettings.maximum_soc_percentage;
        if (typeof percentage !== 'number'
          || !Number.isInteger(percentage)
          || percentage < 70
          || percentage > 100) {
          throw new Error('Maximum SoC must be an integer between 70% and 100%');
        }
        await this.setMaxSoc(percentage);
      }
    }

    if (changedKeys.includes('off_grid_port_state')) {
      if (!this.syncingOffGridSetting) {
        const state = Number(newSettings.off_grid_port_state);
        if (!Number.isInteger(state) || state < 0 || state > 2) {
          throw new Error('Off-grid port state must be On, Eco, or Off');
        }
        await this.setOffGridPort(state);
      }
    }

    if (updatedZenkiCorrectionIntervalSeconds !== undefined) {
      this.zenkiMinCorrectionIntervalSeconds = updatedZenkiCorrectionIntervalSeconds;
    }

    if (changedKeys.includes('ip_address')) {
      const configuredIp = String(newSettings.ip_address || '').trim();
      if (!this.isValidIp(configuredIp)) {
        throw new Error('Invalid IPv4 address');
      }

      this.ip = configuredIp;
      await this.setStoreValue('ip', configuredIp);
      this.log(`IP address changed to ${configuredIp}`);
      await this.pollDevice();
    }

    const pollingIntervalChanged = changedKeys.includes('zendure_polling_interval_seconds');
    if (pollingIntervalChanged) this.stopPolling();
    if (this.ip && (changedKeys.includes('ip_address') || pollingIntervalChanged)) {
      this.startPolling(
        updatedPollingIntervalSeconds === undefined ? undefined : updatedPollingIntervalSeconds * 1000
      );
    }
  }

  private getConfiguredIntervalSeconds(
    setting: 'zenki_min_correction_interval_seconds' | 'zendure_polling_interval_seconds',
    defaultValueSeconds: number
  ): number {
    const interval = this.getSetting(setting);
    if (typeof interval === 'number'
      && Number.isInteger(interval)
      && interval >= MIN_CONFIGURABLE_INTERVAL_SECONDS
      && interval <= MAX_CONFIGURABLE_INTERVAL_SECONDS) {
      return interval;
    }

    this.error(`Invalid ${setting} setting; using default value ${defaultValueSeconds} seconds`);
    return defaultValueSeconds;
  }

  private isValidIp(ip: unknown): ip is string {
    if (typeof ip !== 'string') return false;
    const normalizedIp = ip.trim();
    if (normalizedIp === '0.0.0.0') return false;
    const parts = normalizedIp.split('.');
    return parts.length === 4
      && parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255);
  }

  private getMinSocCorrectionEnabled(): boolean {
    return this.getSetting('minsoc_correction') || false;
  }

  private getOutputCorrection(): number {
    return this.getSetting('output_correction') || 0;
  }

  async getHomeyIP() {
    const localAddress = await this.homey.cloud.getLocalAddress();
    const [localIp] = localAddress.split(':');
    return localIp;
  }

  async onRenamed(name: string) {
    this.log('MyDevice was renamed');
  }

  async onDeleted() {
    this.log('MyDevice has been deleted');
    this.stopPolling();
  }

}

export = ZendureDevice;

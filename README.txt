Control your Zendure batteries directly via the home network, without the need for an internet connection or Zendure's cloud services.

This app supports the Zendure Solarflow Batteries and the Zendure energy meter.

Key features:
- Set input and output power
- Display state of charge
- Counts total charged and discharged energy (for calculating round trip efficiency)
- Battery status (standby, charging, discharging), battery temperature and cycles of today
- ZENKI maximum charge and discharge power Flow cards with requested and actual limits, plus an optional watchdog

The app supports the following models:
- P1 Meter
- 3CT-S Meter
- SolarFlow 800
- SolarFlow 800 Pro
- SolarFlow 800 Pro 2
- SolarFlow 800 Plus
- SolarFlow 1600 AC+
- SolarFlow 2400 AC
- SolarFlow 2400 AC+
- SolarFlow 2400 Pro
- SolarFlow 3000 Mix AC+
- SolarFlow 4000 Mix AC+
- SolarFlow 4000 Mix Pro

New capabilities:
- Battery status: standby, charging or discharging.
- Battery temperature: the hottest battery pack (only shown if the device reports pack data). The existing temperature shows the inverter.
- Cycles today: energy discharged today divided by the battery capacity. It resets at midnight (Homey time). Set the "Battery capacity (kWh)" in the device settings to the total usable capacity of the connected batteries; with 0 (default) cycles are not calculated.

ZENKI power limits (Flow cards):
- "Set ZENKI maximum charge power" and "Set ZENKI maximum discharge power" write chargeMaxLimit and inverseMaxPower (0 W up to the model maximum).
- The requested limit is remembered across app restarts and shown next to the actual limit reported by the device.
- These cards and the requested limit are only work when the device reports the property AND the supported range of that model has been verified. For all other models ZENKI limits are shown read-only.

Watchdog (optional, off by default, charge and discharge independent):
- Enable it with the "Monitor ZENKI charge/discharge limit" Flow cards or the toggle on the device.
- If the device reports a limit above the requested maximum (for example overwritten by another controller), the app writes the requested maximum back, at most once every 10 seconds.
- It never raises a limit that is lower than requested, for example one that ZENKI reduced intentionally. Failed requests are logged and retried on a later poll.
- Disabling it only stops corrections; it does not change the limit on the device.

Limitations:
- Normal power control is limited to 2400 W, except for the SolarFlow 3000 Mix AC+ (product identifier solarFlow3000MixAC+, verified against the local API): 0-3000 W for normal power control and for both ZENKI limits.
- Other models keep the existing behaviour. Higher limits are not assumed for models that have not been verified.

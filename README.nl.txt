Bedien je Zendure-batterijen rechtstreeks via het thuisnetwerk, zonder internetverbinding of de cloudservices van Zendure.

Deze app ondersteunt Zendure Solarflow-batterijen en de Zendure energiemeter.

Belangrijkste functies:
- Stel het laad- en uitlaadvermogen in
- Toon de laadstatus
- Telt de totale geladen en ontladen energie (voor het berekenen van het rendement op ronde-reisbasis)
- Batterijstatus (standby, laden, ontladen), batterijtemperatuur en cycli van vandaag
- ZENKI Flow-kaarten voor maximaal laad- en ontlaadvermogen met gevraagde en actuele limiet, plus een optionele bewaking

De app ondersteunt de volgende modellen:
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

Nieuwe mogelijkheden:
- Batterijstatus: standby, laden of ontladen.
- Batterijtemperatuur: het warmste batterijpack (alleen zichtbaar als het apparaat packdata meldt). De bestaande temperatuur toont de omvormer.
- Cycli vandaag: vandaag ontladen energie gedeeld door de batterijcapaciteit. Wordt om middernacht (Homey-tijd) gereset. Stel "Batterijcapaciteit (kWh)" in bij de apparaatinstellingen op de totale bruikbare capaciteit van de aangesloten batterijen; bij 0 (standaard) worden cycli niet berekend.

ZENKI-vermogenslimieten (Flow-kaarten):
- "ZENKI maximaal laadvermogen instellen" en "ZENKI maximaal ontlaadvermogen instellen" schrijven chargeMaxLimit en inverseMaxPower (0 W tot het maximum van het model).
- De gevraagde limiet blijft bewaard na een herstart van de app en wordt getoond naast de actuele limiet die het apparaat meldt.
- Deze kaarten en de gevraagde limiet werken alleen als het apparaat de eigenschap meldt EN het ondersteunde bereik van dat model is geverifieerd. Voor alle andere modellen zijn ZENKI-limieten alleen-lezen.

Bewaking (optioneel, standaard uit, laden en ontladen onafhankelijk):
- Schakel in met de Flow-kaarten "ZENKI laad-/ontlaadlimiet bewaken" of de schakelaar op het apparaat.
- Meldt het apparaat een hogere limiet dan het gevraagde maximum (bijvoorbeeld overschreven door een andere regelaar), dan schrijft de app het gevraagde maximum terug, ten hoogste eens per 10 seconden.
- Een lagere limiet dan gevraagd, bijvoorbeeld door ZENKI bewust verlaagd, wordt nooit verhoogd. Mislukte verzoeken worden gelogd en bij een latere meting opnieuw geprobeerd.
- Uitschakelen stopt alleen de correcties; de limiet op het apparaat wordt niet gewijzigd.

Beperkingen:
- Normale vermogensregeling is beperkt tot 2400 W, behalve voor de SolarFlow 3000 Mix AC+ (productidentificatie solarFlow3000MixAC+, geverifieerd via de lokale API): 0-3000 W voor normale vermogensregeling en voor beide ZENKI-limieten.
- Andere modellen behouden het bestaande gedrag. Hogere limieten worden niet aangenomen voor niet-geverifieerde modellen.

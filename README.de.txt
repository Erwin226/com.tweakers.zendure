Steuere deine Zendure-Batterien direkt über das Heimnetzwerk – ganz ohne Internetverbindung oder Zendures Cloud-Dienste.

Diese App unterstützt Zendure-SolarFlow-Batterien und den Zendure-Energiezähler.

Hauptfunktionen:
- Eingangs- und Ausgangsleistung einstellen
- Ladezustand anzeigen
- Insgesamt geladene und entladene Energie erfassen (zur Berechnung des Gesamtwirkungsgrads)
- Batteriestatus (Standby, Laden, Entladen), Batterietemperatur und Zyklen heute
- ZENKI-Flow-Karten für maximale Lade- und Entladeleistung mit angeforderter und aktueller Grenze sowie eine optionale Überwachung

Die App unterstützt folgende Modelle:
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

Neue Funktionen:
- Batteriestatus: Standby, Laden oder Entladen.
- Batterietemperatur: das wärmste Batteriepack (nur sichtbar, wenn das Gerät Pack-Daten meldet). Die bisherige Temperatur zeigt den Wechselrichter.
- Zyklen heute: heute entladene Energie geteilt durch die Batteriekapazität. Wird um Mitternacht (Homey-Zeit) zurückgesetzt. Stelle "Batteriekapazität (kWh)" in den Geräteeinstellungen auf die gesamte nutzbare Kapazität der angeschlossenen Batterien ein; bei 0 (Standard) werden keine Zyklen berechnet.

ZENKI-Leistungsgrenzen (Flow-Karten):
- "ZENKI maximale Ladeleistung einstellen" und "ZENKI maximale Entladeleistung einstellen" schreiben chargeMaxLimit und inverseMaxPower (0 W bis zum Maximum des Modells).
- Die angeforderte Grenze bleibt nach einem Neustart der App erhalten und wird neben der aktuellen, vom Gerät gemeldeten Grenze angezeigt.
- Diese Karten und die angeforderte Grenze funktionieren nur, wenn das Gerät die Eigenschaft meldet UND der unterstützte Bereich des Modells verifiziert wurde. Für alle anderen Modelle sind ZENKI-Grenzen nur lesbar.

Überwachung (optional, standardmäßig aus, Laden und Entladen unabhängig):
- Aktivierung über die Flow-Karten "ZENKI-Lade-/Entladegrenze überwachen" oder den Schalter am Gerät.
- Meldet das Gerät eine höhere Grenze als das angeforderte Maximum (z. B. von einem anderen Regler überschrieben), schreibt die App das angeforderte Maximum zurück, höchstens alle 10 Sekunden.
- Eine niedrigere Grenze als angefordert, z. B. von ZENKI bewusst gesenkt, wird nie erhöht. Fehlgeschlagene Anfragen werden protokolliert und bei einer späteren Abfrage erneut versucht.
- Das Deaktivieren stoppt nur die Korrekturen; die Grenze im Gerät wird nicht geändert.

Einschränkungen:
- Die normale Leistungssteuerung ist auf 2400 W begrenzt, außer beim SolarFlow 3000 Mix AC+ (Produktkennung solarFlow3000MixAC+, über die lokale API verifiziert): 0-3000 W für die normale Leistungssteuerung und für beide ZENKI-Grenzen.
- Andere Modelle behalten das bisherige Verhalten. Höhere Grenzen werden für nicht verifizierte Modelle nicht angenommen.

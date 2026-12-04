Contrôlez vos batteries Zendure directement via le réseau domestique, sans connexion Internet ni recours aux services cloud de Zendure.

Cette application prend en charge les batteries Zendure SolarFlow ainsi que le compteur d’énergie Zendure.

Fonctionnalités principales :
- Régler la puissance d’entrée et de sortie
- Afficher l’état de charge
- Comptabiliser l’énergie totale chargée et déchargée (pour calculer le rendement aller-retour)
- État de la batterie (veille, charge, décharge), température de la batterie et cycles du jour
- Cartes Flow ZENKI pour la puissance maximale de charge et de décharge avec limite demandée et réelle, plus une surveillance optionnelle

L’application prend en charge les modèles suivants :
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

Nouvelles fonctionnalités :
- État de la batterie : veille, charge ou décharge.
- Température de la batterie : le pack le plus chaud (affichée uniquement si l’appareil fournit les données des packs). La température existante correspond à l’onduleur.
- Cycles du jour : énergie déchargée aujourd’hui divisée par la capacité de la batterie. Remis à zéro à minuit (heure de Homey). Réglez « Capacité de la batterie (kWh) » dans les paramètres de l’appareil sur la capacité utilisable totale des batteries connectées ; à 0 (par défaut), les cycles ne sont pas calculés.

Limites de puissance ZENKI (cartes Flow) :
- « Régler la puissance de charge maximale ZENKI » et « Régler la puissance de décharge maximale ZENKI » écrivent chargeMaxLimit et inverseMaxPower (de 0 W jusqu’au maximum du modèle).
- La limite demandée est conservée après un redémarrage de l’application et affichée à côté de la limite réelle signalée par l’appareil.
- Ces cartes et la limite demandée ne fonctionnent que si l’appareil signale la propriété ET que la plage prise en charge de ce modèle a été vérifiée. Pour tous les autres modèles, les limites ZENKI sont en lecture seule.

Surveillance (optionnelle, désactivée par défaut, charge et décharge indépendantes) :
- Activez-la avec les cartes Flow « Surveiller la limite de charge/décharge ZENKI » ou le commutateur de l’appareil.
- Si l’appareil signale une limite supérieure au maximum demandé (par ex. écrasée par un autre contrôleur), l’application réécrit le maximum demandé, au plus une fois toutes les 10 secondes.
- Une limite inférieure à celle demandée, par exemple abaissée volontairement par ZENKI, n’est jamais relevée. Les requêtes échouées sont consignées et retentées lors d’une mesure ultérieure.
- La désactivation arrête seulement les corrections ; la limite sur l’appareil n’est pas modifiée.

Limitations :
- Le contrôle de puissance normal est limité à 2400 W, sauf pour le SolarFlow 3000 Mix AC+ (identifiant de produit solarFlow3000MixAC+, vérifié via l’API locale) : 0-3000 W pour le contrôle de puissance normal et pour les deux limites ZENKI.
- Les autres modèles conservent le comportement existant. Aucune limite plus élevée n’est supposée pour les modèles non vérifiés.

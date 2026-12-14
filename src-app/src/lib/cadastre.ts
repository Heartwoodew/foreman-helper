/**
 * Lot 9006 on SP351253, Greenbank. Queensland DCDB cadastral parcel
 * (Land Parcel Property Framework, layer 4), GDA2020 expressed as WGS84.
 * The open address at this block is 150 Teviot Road. 142 Teviot Road is not
 * a current DCDB address.
 *
 * Local metres are the Trimble site calibration used by the pipe book.
 */
import { wgsToLocal } from './mga.ts';

/** Longitude, latitude. The ring is closed by the caller. */
export const LOT_9006 = {
  lot: '9006',
  plan: 'SP351253',
  area: 37770,
  ring: [
    [152.9872443819, -27.7342440975],
    [152.9851608571, -27.7339348533],
    [152.9851878212, -27.7333940833],
    [152.9849979583, -27.7326298842],
    [152.9849734383, -27.7325310222],
    [152.9850219343, -27.7325324232],
    [152.9851499053, -27.7325173802],
    [152.9855213013, -27.7324443873],
    [152.9856027073, -27.7324425093],
    [152.9871268271, -27.7326691044],
    [152.987449311, -27.7327170415],
    [152.987449772, -27.7327171085],
    [152.987475745, -27.7328234505],
    [152.9872323719, -27.7342025155],
    [152.9872335569, -27.7342244055],
  ] as const,
};

/** Longitude, latitude of the DCDB ring on WGS84. Closed. */
export const LOT_9006_WGS84 = [
  [152.9872443819, -27.7342440983],
  [152.9851608571, -27.733934854],
  [152.9851878212, -27.733394084],
  [152.9849979583, -27.732629885],
  [152.9849734383, -27.732531023],
  [152.9850219343, -27.732532424],
  [152.9851499053, -27.732517381],
  [152.9855213013, -27.7324443881],
  [152.9856027073, -27.7324425101],
  [152.9871268271, -27.7326691052],
  [152.987449311, -27.7327170423],
  [152.987449772, -27.7327171093],
  [152.987475745, -27.7328234513],
  [152.9872323719, -27.7342025162],
  [152.9872335569, -27.7342244062],
  [152.9872443819, -27.7342440983],
] as const;

/** Local easting, northing of LOT_9006_WGS84 through the site calibration. Closed. */
export const LOT_9006_LOCAL_RING = LOT_9006_WGS84.map(([lon, lat]) => {
  const point = wgsToLocal(lat, lon);
  return [Math.round(point.e * 1000) / 1000, Math.round(point.n * 1000) / 1000] as const;
});

export function lotFitLabel(): string {
  return 'Lot 9006 SP351253 from QLD DCDB, on the Trimble site calibration.';
}

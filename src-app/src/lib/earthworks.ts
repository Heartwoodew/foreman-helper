/** OPW-C-201 rev C1, read 8 Dec 2026. A blank value was not readable on the sheet. */

export const EARTHWORKS_SHEET = {
  number: 'OPW-C-201',
  title: 'Earthworks plan',
  revision: 'C1',
  updated: '8 Dec 2026',
  href: './plans/earthworks-plan.jpg',
  bandsHref: './plans/earthworks-bands.png',
} as const;

export type EarthworksBand = {
  id: string;
  kind: 'cut' | 'fill';
  label: string;
  color: string;
};

/** Depth bands in the proposed legend, shallow to deep. */
export const EARTHWORKS_BANDS: EarthworksBand[] = [
  { id: 'cut-0', kind: 'cut', label: 'Cut 0.00–0.25 m', color: '#ecd89c' },
  { id: 'cut-1', kind: 'cut', label: 'Cut 0.25–0.50 m', color: '#e4ba70' },
  { id: 'cut-2', kind: 'cut', label: 'Cut 0.50–0.75 m', color: '#d89660' },
  { id: 'cut-3', kind: 'cut', label: 'Cut 0.75–1.00 m', color: '#c67050' },
  { id: 'cut-4', kind: 'cut', label: 'Cut 1.00–1.25 m', color: '#b05246' },
  { id: 'cut-5', kind: 'cut', label: 'Cut 1.25–1.50 m', color: '#963a38' },
  { id: 'cut-6', kind: 'cut', label: 'Cut 1.50 m or greater', color: '#7a2a30' },
  { id: 'fill-0', kind: 'fill', label: 'Fill 0.00–0.25 m', color: '#d6e2ba' },
  { id: 'fill-1', kind: 'fill', label: 'Fill 0.25–0.50 m', color: '#bad29a' },
  { id: 'fill-2', kind: 'fill', label: 'Fill 0.50–0.75 m', color: '#96be84' },
  { id: 'fill-3', kind: 'fill', label: 'Fill 0.75–1.00 m', color: '#70a876' },
  { id: 'fill-4', kind: 'fill', label: 'Fill 1.00–1.25 m', color: '#4e8e6c' },
  { id: 'fill-5', kind: 'fill', label: 'Fill 1.25–1.50 m', color: '#347264' },
  { id: 'fill-6', kind: 'fill', label: 'Fill 1.50 m or greater', color: '#1e5254' },
];

export type EarthworksQuantity = { label: string; value: string };

export const EARTHWORKS_QUANTITIES: EarthworksQuantity[] = [
  { label: 'Topsoil strip depth', value: '0.15 m' },
  { label: 'Topsoil strip area', value: '29,703 m²' },
  { label: 'Topsoil strip volume', value: '4,455 m³' },
  { label: 'Earthworks cut', value: '−3,229 m³' },
  { label: 'Earthworks fill', value: '4,464 m³' },
  { label: 'Balance (excl. topsoil)', value: '1,235 m³' },
];

export const EARTHWORKS_NOTES = [
  'All volumes indicated are solid volumes.',
  'Quantities compare the proposed subgrade with the stripped existing surface.',
  'Assumed 150 mm topsoil re-spread on landscape areas.',
];

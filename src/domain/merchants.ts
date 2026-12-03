import { BucketId } from './budget';

/**
 * Well-known Ethiopian billers and brands, so payments to them land in a sensible bucket even when the user's bucket
 * keywords don't mention them (a classic Needs / Wants plan, or buckets they made themselves).
 *
 * `names` match the start of a word in the payee name, like keywords do. `buckets` lists where the payment belongs,
 * best first: an everyday-category id, then the classic plan's id, so whichever set the user has is covered.
 */
export interface KnownMerchant {
  label: string;
  names: readonly string[];
  buckets: readonly BucketId[];
}

const UTILITY = ['UTILITIES', 'NEEDS'];
const TRANSPORT = ['TRANSPORT', 'NEEDS'];
const GROCERY = ['GROCERIES', 'NEEDS'];
const EATING = ['FOOD', 'WANTS'];
const SHOPPING = ['SHOPPING', 'WANTS'];
const HEALTH = ['HEALTH', 'NEEDS'];

export const KNOWN_MERCHANTS: readonly KnownMerchant[] = [
  // Telecom, power, water and TV.
  { label: 'Ethio telecom', names: ['ethio telecom', 'ethiotelecom', 'telebirr package'], buckets: UTILITY },
  { label: 'Safaricom Ethiopia', names: ['safaricom'], buckets: UTILITY },
  { label: 'Ethiopian Electric Utility', names: ['ethiopian electric', 'eeu', 'eepco'], buckets: UTILITY },
  { label: 'Addis Ababa Water', names: ['aawsa', 'addis ababa water', 'water and sewerage', 'water & sewerage'], buckets: UTILITY },
  { label: 'DStv / GOtv', names: ['multichoice', 'dstv', 'gotv'], buckets: UTILITY },
  { label: 'Canal+', names: ['canal+', 'canal plus'], buckets: UTILITY },
  // Getting around.
  { label: 'Ethiopian Airlines', names: ['ethiopian airlines', 'ethiopian airline'], buckets: TRANSPORT },
  { label: 'Ride', names: ['ride plc'], buckets: TRANSPORT },
  { label: 'Feres', names: ['feres'], buckets: TRANSPORT },
  { label: 'ZayRide', names: ['zayride', 'zay ride'], buckets: TRANSPORT },
  { label: 'Yango', names: ['yango'], buckets: TRANSPORT },
  { label: 'Fuel stations', names: ['totalenergies', 'total ethiopia', 'noc ', 'national oil', 'oilibya', 'ola energy', 'nile petroleum', 'kobil'], buckets: TRANSPORT },
  // Shops and food.
  { label: 'Supermarkets', names: ['shoa', 'queens', 'safeway', 'fresh corner'], buckets: GROCERY },
  { label: 'Cafés', names: ['tomoca', 'kaldi', 'galani', 'garden of coffee', 'mokarar'], buckets: EATING },
  { label: 'Food delivery', names: ['deliver addis', 'beu delivery', 'zmall'], buckets: EATING },
  { label: 'Malls', names: ['edna mall', 'friendship', 'century mall', 'dembel', 'getu commercial'], buckets: SHOPPING },
  { label: 'Pharmacies', names: ['kenema', 'red cross pharmacy'], buckets: HEALTH },
];

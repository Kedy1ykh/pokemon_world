/**
 * Ability handler ids with a working implementation. The slice ability/item
 * handler ticket (#77 / #92) appends every slice-reachable ability handler
 * here after its behavior and tests land; non-slice abilities stay M2.
 */
import { ABILITY_M2_A1_IMPLEMENTATIONS } from './m2/ability-m2-a1';
import { ABILITY_M2_A2_IMPLEMENTATIONS } from './m2/ability-m2-a2';
import { ABILITY_M2_B1_IMPLEMENTATIONS } from './m2/ability-m2-b1';
import { ABILITY_M2_B2_IMPLEMENTATIONS } from './m2/ability-m2-b2';
import { ABILITY_M2_C1_IMPLEMENTATIONS } from './m2/ability-m2-c1';
import { ABILITY_M2_C2_IMPLEMENTATIONS } from './m2/ability-m2-c2';
import { FORM_TRIGGER_ABILITY_IMPLEMENTATIONS } from './m2/form-triggers-m2';

const SLICE_ABILITY_HANDLER_IMPLEMENTATIONS: readonly string[] = [
  'adaptability',
  'analytic',
  'anticipation',
  'aroma-veil',
  'big-pecks',
  'bulletproof',
  'cheek-pouch',
  'chlorophyll',
  'clear-body',
  'competitive',
  'cotton-down',
  'cute-charm',
  'dancer',
  'early-bird',
  'effect-spore',
  'flame-body',
  'flower-veil',
  'fluffy',
  'forewarn',
  'gale-wings',
  'gluttony',
  'guts',
  'harvest',
  'huge-power',
  'hustle',
  'illuminate',
  'inner-focus',
  'insomnia',
  'intimidate',
  'keen-eye',
  'klutz',
  'lightning-rod',
  'magic-bounce',
  'mirror-armor',
  'moody',
  'natural-cure',
  'normalize',
  'overgrow',
  'own-tempo',
  'pickup',
  'pixilate',
  'pressure',
  'protean',
  'regenerator',
  'run-away',
  'sand-rush',
  'sap-sipper',
  'scrappy',
  'seed-sower',
  'serene-grace',
  'shed-skin',
  'sheer-force',
  'simple',
  'skill-link',
  'static',
  'steadfast',
  'sweet-veil',
  'synchronize',
  'tangled-feet',
  'technician',
  'thick-fat',
  'triage',
  'unaware',
  'unburden',
  'unnerve',
  'vital-spirit',
  'well-baked-body',
  'wonder-skin',
];

/** Every implemented id, sorted; the M2 batches append their ids above. */
export const ABILITY_HANDLER_IMPLEMENTATIONS: readonly string[] = [
  ...SLICE_ABILITY_HANDLER_IMPLEMENTATIONS,
  ...ABILITY_M2_A1_IMPLEMENTATIONS,
  ...ABILITY_M2_A2_IMPLEMENTATIONS,
  ...ABILITY_M2_B1_IMPLEMENTATIONS,
  ...ABILITY_M2_B2_IMPLEMENTATIONS,
  ...ABILITY_M2_C1_IMPLEMENTATIONS,
  ...ABILITY_M2_C2_IMPLEMENTATIONS,
  ...FORM_TRIGGER_ABILITY_IMPLEMENTATIONS,
].sort();

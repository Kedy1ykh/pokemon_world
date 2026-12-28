import { z } from 'zod';

/**
 * The eight accepted #29 battle-stage environment archetypes.  M1 shipped the
 * shared `env:backdrop-battle` (the grassland archetype); M2 delivers the
 * seven remaining archetypes.  The archetype is presentation metadata that
 * authored habitat and zone records name; this module only owns the closed
 * vocabulary, never a content-id list.
 */
export const BATTLE_BACKDROP_ARCHETYPES = [
  'grassland',
  'forest',
  'cave',
  'water',
  'snow',
  'volcanic',
  'ruins',
  'anomaly',
] as const;
export type BattleBackdropArchetype = (typeof BATTLE_BACKDROP_ARCHETYPES)[number];
export const battleBackdropArchetypeSchema = z.enum(BATTLE_BACKDROP_ARCHETYPES);

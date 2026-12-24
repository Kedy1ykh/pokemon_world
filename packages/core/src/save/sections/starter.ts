import { z } from 'zod';
import { pokemonGenderSchema } from '../records';
import { speciesIdSchema } from '../../content/records/species';
import {
  formKeySchema,
  kebabIdSchema,
  natureIdSchema,
} from './starter-ids';

export const STARTER_ROLL_SIZE = 6 as const;
export const STARTER_LEVEL = 5 as const;

/**
 * One rolled candidate. Every rolled value is stored as a value: species id,
 * default form key, the rolled standard ability, the rolled nature and the
 * rolled gender. The starting moves and level are canonical for the species
 * and are derived from content at selection time.
 */
export const starterCandidateSchema = z.strictObject({
  speciesId: speciesIdSchema,
  formKey: formKeySchema,
  abilityId: kebabIdSchema,
  nature: natureIdSchema,
  gender: pokemonGenderSchema,
});
export type StarterCandidate = z.infer<typeof starterCandidateSchema>;

export const starterRollSchema = z
  .strictObject({
    candidates: z.array(starterCandidateSchema).length(STARTER_ROLL_SIZE),
  })
  .refine(
    (roll) =>
      new Set(roll.candidates.map((candidate) => candidate.speciesId)).size ===
      STARTER_ROLL_SIZE,
    { message: 'The starter roll holds six distinct species.' },
  );
export type StarterRoll = z.infer<typeof starterRollSchema>;

/** Reference to the committed starter; the owned instance holds the rest. */
export const chosenStarterSchema = z.strictObject({
  instanceId: z.string().min(1),
  speciesId: speciesIdSchema,
});
export type ChosenStarter = z.infer<typeof chosenStarterSchema>;

/**
 * The rival's starter is fixed for the save. It is not an owned instance and
 * is never in the player's dex/party; level and moves follow from the
 * accepted level-5 starting state.
 */
export const rivalStarterSchema = z.strictObject({
  speciesId: speciesIdSchema,
  formKey: formKeySchema,
  abilityId: kebabIdSchema,
  nature: natureIdSchema,
  gender: pokemonGenderSchema,
  level: z.literal(STARTER_LEVEL),
});
export type RivalStarter = z.infer<typeof rivalStarterSchema>;

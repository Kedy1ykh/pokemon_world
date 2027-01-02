import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen IV-B Legendary quests (#206):
 * `legendary.palkia`, `legendary.heatran`, `legendary.regigigas`, and
 * `legendary.giratina`.
 *
 * The fold, sluice, eye-pattern, and mirror-crack trials reuse the exclusive
 * held/reset group pattern from Diancie and the earlier legendary batches. The
 * Palkia and Giratina handlers reset only the attempted piece; Heatran's
 * wrong sluice resets the whole tide and Regigigas's off-beat step resets the
 * pattern to its first length, as their designs require. The handlers never
 * mutate the save: they return effects through the shared vocabulary, and the
 * interaction conditions gate each step to its own beat.
 */
export const PALKIA_FOLDED_DISTRICTS_HANDLER_ID =
  'legendary.palkia.folded-districts';
export const HEATRAN_MAGMA_TIDE_HANDLER_ID = 'legendary.heatran.magma-tide';
export const REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID =
  'legendary.regigigas.seven-eyed-pattern';
export const GIRATINA_MIRROR_STEP_HANDLER_ID =
  'legendary.giratina.mirror-step';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

function orderedStepEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly TrialStep[],
): readonly Effect[] {
  const stepIndex = steps.findIndex(
    (step) => step.interactionId === invocation.interactionId,
  );
  if (stepIndex < 0) return [];
  const step = steps[stepIndex]!;
  const earlierHeld = steps
    .slice(0, stepIndex)
    .every((earlier) => hasFlag(invocation.snapshot, earlier.heldFlag));
  const laterHeld = steps
    .slice(stepIndex + 1)
    .some((later) => hasFlag(invocation.snapshot, later.heldFlag));
  return [
    {
      choose: earlierHeld && !laterHeld ? step.heldFlag : step.resetFlag,
    },
  ];
}

function resetAllSteps(steps: readonly TrialStep[]): readonly Effect[] {
  return steps.map((step) => ({ choose: step.resetFlag }));
}

const PALKIA_HINGE_FLAGS: Readonly<Record<string, string>> = {
  'palkia-hinge-street': 'legendary.palkia.hinge-street',
  'palkia-hinge-stair': 'legendary.palkia.hinge-stair',
  'palkia-hinge-rail': 'legendary.palkia.hinge-rail',
};

const PALKIA_FOLD_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'palkia-fold-street',
    heldFlag: 'legendary.palkia.fold-street-held',
    resetFlag: 'legendary.palkia.fold-street-unheld',
  },
  {
    interactionId: 'palkia-fold-stair',
    heldFlag: 'legendary.palkia.fold-stair-held',
    resetFlag: 'legendary.palkia.fold-stair-unheld',
  },
  {
    interactionId: 'palkia-fold-rail',
    heldFlag: 'legendary.palkia.fold-rail-held',
    resetFlag: 'legendary.palkia.fold-rail-unheld',
  },
];

const PALKIA_SEAM_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'palkia-seam-1',
    heldFlag: 'legendary.palkia.seam-1-held',
    resetFlag: 'legendary.palkia.seam-1-unheld',
  },
  {
    interactionId: 'palkia-seam-2',
    heldFlag: 'legendary.palkia.seam-2-held',
    resetFlag: 'legendary.palkia.seam-2-unheld',
  },
  {
    interactionId: 'palkia-seam-3',
    heldFlag: 'legendary.palkia.seam-3-held',
    resetFlag: 'legendary.palkia.seam-3-unheld',
  },
];

function palkiaFoldedDistricts(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const interactionId = invocation.interactionId;
  if (interactionId === undefined) return [];
  const hingeFlag = PALKIA_HINGE_FLAGS[interactionId];
  if (hingeFlag !== undefined) {
    return hasFlag(invocation.snapshot, hingeFlag) ? [] : [{ setFlag: hingeFlag }];
  }
  if (
    PALKIA_FOLD_STEPS.some((step) => step.interactionId === interactionId)
  ) {
    return orderedStepEffects(invocation, PALKIA_FOLD_STEPS);
  }
  if (
    PALKIA_SEAM_STEPS.some((step) => step.interactionId === interactionId)
  ) {
    return orderedStepEffects(invocation, PALKIA_SEAM_STEPS);
  }
  return [];
}

const HEATRAN_SLUICE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'heatran-sluice-wheel-1',
    heldFlag: 'legendary.heatran.sluice-1-held',
    resetFlag: 'legendary.heatran.sluice-1-unheld',
  },
  {
    interactionId: 'heatran-sluice-wheel-2',
    heldFlag: 'legendary.heatran.sluice-2-held',
    resetFlag: 'legendary.heatran.sluice-2-unheld',
  },
  {
    interactionId: 'heatran-sluice-wheel-3',
    heldFlag: 'legendary.heatran.sluice-3-held',
    resetFlag: 'legendary.heatran.sluice-3-unheld',
  },
];

function heatranMagmaTide(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const interactionId = invocation.interactionId;
  if (interactionId === 'heatran-vent-socket') {
    return hasFlag(invocation.snapshot, 'legendary.heatran.stone-seated')
      ? []
      : [{ setFlag: 'legendary.heatran.stone-seated' }];
  }
  const stepIndex = HEATRAN_SLUICE_STEPS.findIndex(
    (step) => step.interactionId === interactionId,
  );
  if (stepIndex < 0) return [];
  const step = HEATRAN_SLUICE_STEPS[stepIndex]!;
  const earlierHeld = HEATRAN_SLUICE_STEPS.slice(0, stepIndex).every(
    (earlier) => hasFlag(invocation.snapshot, earlier.heldFlag),
  );
  const laterHeld = HEATRAN_SLUICE_STEPS.slice(stepIndex + 1).some((later) =>
    hasFlag(invocation.snapshot, later.heldFlag),
  );
  return earlierHeld && !laterHeld
    ? [{ choose: step.heldFlag }]
    : resetAllSteps(HEATRAN_SLUICE_STEPS);
}

interface RegigigasToken {
  readonly tokenFlag: string;
  readonly tokenInteractionId: string;
  readonly socketInteractionId: string;
  readonly lampFlags: readonly string[];
}

const REGIGIGAS_TOKENS: readonly RegigigasToken[] = [
  {
    tokenFlag: 'legendary.regigigas.token-stone',
    tokenInteractionId: 'regigigas-token-stone',
    socketInteractionId: 'regigigas-socket-stone',
    lampFlags: [
      'legendary.regigigas.eye-lamp-1',
      'legendary.regigigas.eye-lamp-2',
      'legendary.regigigas.eye-lamp-7',
    ],
  },
  {
    tokenFlag: 'legendary.regigigas.token-ice',
    tokenInteractionId: 'regigigas-token-ice',
    socketInteractionId: 'regigigas-socket-ice',
    lampFlags: [
      'legendary.regigigas.eye-lamp-3',
      'legendary.regigigas.eye-lamp-4',
      'legendary.regigigas.eye-lamp-7',
    ],
  },
  {
    tokenFlag: 'legendary.regigigas.token-iron',
    tokenInteractionId: 'regigigas-token-iron',
    socketInteractionId: 'regigigas-socket-iron',
    lampFlags: [
      'legendary.regigigas.eye-lamp-5',
      'legendary.regigigas.eye-lamp-6',
      'legendary.regigigas.eye-lamp-7',
    ],
  },
];

const REGIGIGAS_PATTERN_STEPS: readonly TrialStep[] = [1, 2, 3, 4, 5, 6, 7].map(
  (n) => ({
    interactionId: `regigigas-pattern-${n}`,
    heldFlag: `legendary.regigigas.pattern-${n}-held`,
    resetFlag: `legendary.regigigas.pattern-${n}-unheld`,
  }),
);

function regigigasSevenEyedPattern(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const interactionId = invocation.interactionId;
  if (interactionId === undefined) return [];
  const token = REGIGIGAS_TOKENS.find(
    (candidate) => candidate.tokenInteractionId === interactionId,
  );
  if (token !== undefined) {
    return hasFlag(invocation.snapshot, token.tokenFlag)
      ? []
      : [{ setFlag: token.tokenFlag }];
  }
  const socket = REGIGIGAS_TOKENS.find(
    (candidate) => candidate.socketInteractionId === interactionId,
  );
  if (socket !== undefined) {
    if (!hasFlag(invocation.snapshot, socket.tokenFlag)) return [];
    return socket.lampFlags
      .filter((flagId) => !hasFlag(invocation.snapshot, flagId))
      .map((flagId) => ({ setFlag: flagId }));
  }
  if (
    REGIGIGAS_PATTERN_STEPS.some(
      (step) => step.interactionId === interactionId,
    )
  ) {
    const stepIndex = REGIGIGAS_PATTERN_STEPS.findIndex(
      (step) => step.interactionId === interactionId,
    );
    const step = REGIGIGAS_PATTERN_STEPS[stepIndex]!;
    const earlierHeld = REGIGIGAS_PATTERN_STEPS.slice(0, stepIndex).every(
      (earlier) => hasFlag(invocation.snapshot, earlier.heldFlag),
    );
    const laterHeld = REGIGIGAS_PATTERN_STEPS.slice(stepIndex + 1).some(
      (later) => hasFlag(invocation.snapshot, later.heldFlag),
    );
    return earlierHeld && !laterHeld
      ? [{ choose: step.heldFlag }]
      : resetAllSteps(REGIGIGAS_PATTERN_STEPS);
  }
  return [];
}

const GIRATINA_CRACK_STEPS: readonly TrialStep[] = [1, 2, 3].map((n) => ({
  interactionId: `giratina-crack-${n}`,
  heldFlag: `legendary.giratina.crack-${n}-held`,
  resetFlag: `legendary.giratina.crack-${n}-unheld`,
}));

function giratinaMirrorStep(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const interactionId = invocation.interactionId;
  if (interactionId === undefined) return [];
  const hasShard = hasFlag(
    invocation.snapshot,
    'world.giratina.mirror-shard',
  );
  if (interactionId === 'giratina-summit-reflection') {
    if (!hasShard) return [];
    return hasFlag(invocation.snapshot, 'legendary.giratina.inverse-entered')
      ? []
      : [{ setFlag: 'legendary.giratina.inverse-entered' }];
  }
  if (interactionId === 'giratina-anti-altar') {
    if (!hasShard) return [];
    return hasFlag(invocation.snapshot, 'legendary.giratina.anti-altar-set')
      ? []
      : [{ setFlag: 'legendary.giratina.anti-altar-set' }];
  }
  if (
    GIRATINA_CRACK_STEPS.some(
      (step) => step.interactionId === interactionId,
    )
  ) {
    return hasShard ? orderedStepEffects(invocation, GIRATINA_CRACK_STEPS) : [];
  }
  return [];
}

export const GEN4B_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [PALKIA_FOLDED_DISTRICTS_HANDLER_ID]: palkiaFoldedDistricts,
    [HEATRAN_MAGMA_TIDE_HANDLER_ID]: heatranMagmaTide,
    [REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID]: regigigasSevenEyedPattern,
    [GIRATINA_MIRROR_STEP_HANDLER_ID]: giratinaMirrorStep,
  };

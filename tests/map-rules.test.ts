import { describe, expect, it } from 'vitest';
import {
  interactionLabel,
  interactionTarget,
  isTileBlocked,
  parsePositionAnchorId,
  positionAnchorId,
  resolveAnchor,
  stepPlayer,
  tileAt,
} from '@pokeworld/core';
import { TOWN_START, testTownMap } from './support/world-fixtures';

const town = testTownMap();

describe('tile-stepped movement', () => {
  it('steps onto a walkable tile and records the new facing', () => {
    const result = stepPlayer(town, TOWN_START, 'down');
    expect(result.moved).toBe(true);
    expect(result.player).toEqual({ tileX: 2, tileY: 3, facing: 'down' });
    expect(result.transition).toBeNull();
  });

  it('faces a blocked direction without moving', () => {
    // (3, 2) is water.
    const result = stepPlayer(town, TOWN_START, 'right');
    expect(result.moved).toBe(false);
    expect(result.player).toEqual({ ...TOWN_START, facing: 'right' });
  });

  it('treats the map edge and off-map coordinates as blocked', () => {
    expect(
      stepPlayer(town, { tileX: 6, tileY: 2, facing: 'left' }, 'right').moved,
    ).toBe(false);
    expect(isTileBlocked(town, -1, 0)).toBe(true);
    expect(isTileBlocked(town, 0, -1)).toBe(true);
  });

  it('collides with a blocking prop and with an NPC footprint', () => {
    expect(isTileBlocked(town, 0, 0)).toBe(true);
    const result = stepPlayer(town, TOWN_START, 'up');
    expect(result.moved).toBe(false);
    expect(result.player.facing).toBe('up');
  });

  it('reports an enter transition on the destination tile', () => {
    const result = stepPlayer(
      town,
      { tileX: 6, tileY: 3, facing: 'down' },
      'up',
    );
    expect(result.moved).toBe(true);
    expect(result.transition?.id).toBe('to-lab');
    expect(result.transition?.target).toEqual({
      zoneId: 'hearthplain',
      subAreaId: 'starter-archive',
      anchorId: 'lab-entry',
    });
  });

  it('gates an enter transition on its authored flag', () => {
    const gated = {
      ...town,
      objects: town.objects.map((object) =>
        object.kind === 'transition' && object.id === 'to-lab'
          ? { ...object, visibleWhenFlag: 'test.gate' }
          : object,
      ),
    };
    const start = { tileX: 6, tileY: 3, facing: 'down' as const };
    expect(stepPlayer(gated, start, 'up').transition).toBeNull();
    expect(
      stepPlayer(gated, start, 'up', new Set(['test.gate'])).transition?.id,
    ).toBe('to-lab');
  });

  it('reads tile layers by cell and returns null off-map', () => {
    expect(tileAt(town, 'ground', 0, 0)).toBe(1);
    expect(tileAt(town, 'ground', 3, 2)).toBe(2);
    expect(tileAt(town, 'ground', 99, 99)).toBeNull();
  });
});

describe('facing interaction', () => {
  it('targets the NPC in the faced tile and labels it', () => {
    const target = interactionTarget(town, { ...TOWN_START, facing: 'up' });
    expect(target).toMatchObject({ kind: 'npc', id: 'townsfolk' });
    expect(target === null ? '' : interactionLabel(target)).toBe('Townsfolk');
  });

  it('targets a site in the faced tile', () => {
    const target = interactionTarget(
      town,
      { tileX: 4, tileY: 2, facing: 'up' },
    );
    expect(target).toMatchObject({
      kind: 'site',
      id: 'hearthmark',
      siteKind: 'hearthmark',
      label: 'The Hearthmark',
    });
  });

  it('returns nothing when the faced tile is empty', () => {
    expect(interactionTarget(town, { ...TOWN_START, facing: 'right' })).toBeNull();
  });
});

describe('saved anchors', () => {
  it('round-trips a walked position anchor', () => {
    const anchor = positionAnchorId(4, 3);
    expect(parsePositionAnchorId(anchor)).toEqual({ tileX: 4, tileY: 3 });
    expect(parsePositionAnchorId('town-start')).toBeNull();
  });

  it('resolves authored spawn anchors and walked tiles', () => {
    expect(resolveAnchor(town, 'town-start')).toEqual(TOWN_START);
    expect(resolveAnchor(town, positionAnchorId(2, 3))).toEqual({
      tileX: 2,
      tileY: 3,
      facing: 'down',
    });
    expect(resolveAnchor(town, positionAnchorId(3, 2))).toBeNull();
    expect(resolveAnchor(town, 'missing-anchor')).toBeNull();
  });
});

import type { LocationState, SaveSlotSummary } from '@pokeworld/core';
import type { StarterCatalog } from '@pokeworld/application';
import { UI_STRINGS } from './strings';

export function slotNumber(slotId: string): number {
  const match = /^slot-(\d+)$/.exec(slotId);
  return match === null ? 0 : Number(match[1]);
}

export function slotLabel(slotId: string): string {
  return UI_STRINGS.saveList.slotLabel(slotNumber(slotId));
}

/** Foreground playtime label; foreground only, so the value is simply shown. */
export function formatPlaytime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  return `${minutes}m ${String(secs).padStart(2, '0')}s`;
}

export function formatSavedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return iso;
  }
}

export function locationLabel(
  catalog: StarterCatalog,
  location: LocationState | null,
): string {
  if (location === null) return UI_STRINGS.saveList.notYetInWorld;
  return catalog.locations[location.zoneId]?.name ?? location.zoneId;
}

export function completionMarkLabel(mark: string): string {
  return UI_STRINGS.completionMarks[mark] ?? mark;
}

export function typeLabel(type: string): string {
  return type.length === 0 ? type : `${type[0]!.toUpperCase()}${type.slice(1)}`;
}

export function genderLabel(gender: 'male' | 'female' | 'genderless'): string {
  return UI_STRINGS.starterSelect.genders[gender];
}

export function summaryLocationLabel(
  catalog: StarterCatalog,
  summary: SaveSlotSummary,
): string {
  if (summary.starterPending && summary.location === null) {
    return UI_STRINGS.saveList.starterPendingLocation;
  }
  return locationLabel(catalog, summary.location);
}

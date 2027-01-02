import type {
  CompletionStatsView,
  CompletionTrackView,
} from '@pokeworld/application';
import type { ReactElement } from 'react';
import { completionMarkLabel, formatPlaytime } from './format';
import { formatCount, UI_STRINGS } from './strings';

/** The save journey facts shared by the certificate and the credits roll. */
export function JourneyStats({
  stats,
}: {
  readonly stats: CompletionStatsView;
}): ReactElement {
  const copy = UI_STRINGS.journey;
  return (
    <dl className="pw-journey-stats">
      <div>
        <dt>{copy.speciesSeen}</dt>
        <dd>{formatCount(stats.speciesSeen)}</dd>
      </div>
      <div>
        <dt>{copy.speciesCaught}</dt>
        <dd>{copy.speciesPair(stats.speciesCaught, stats.speciesTotal)}</dd>
      </div>
      <div>
        <dt>{copy.badges}</dt>
        <dd>{formatCount(stats.badges)}</dd>
      </div>
      <div>
        <dt>{copy.chapters}</dt>
        <dd>
          {copy.chapterPair(stats.chaptersCompleted, stats.chaptersTotal)}
        </dd>
      </div>
      <div>
        <dt>{copy.playtime}</dt>
        <dd>{formatPlaytime(stats.playtimeSeconds)}</dd>
      </div>
    </dl>
  );
}

/** The three completion tracks in canonical order, achieved or locked. */
export function CompletionTrackList({
  tracks,
}: {
  readonly tracks: readonly CompletionTrackView[];
}): ReactElement {
  const copy = UI_STRINGS.completion;
  return (
    <ul className="pw-completion-tracks">
      {tracks.map((track) => (
        <li
          key={track.id}
          data-completion-track={track.id}
          data-achieved={track.achieved ? 'true' : 'false'}
        >
          <h3>
            {completionMarkLabel(track.id)}{' '}
            <span className="pw-completion-status">
              {track.achieved ? copy.achieved : copy.locked}
            </span>
          </h3>
          <p className="pw-hint">
            {track.achieved
              ? copy.acknowledgements[track.id]
              : copy.lockedNote}
          </p>
        </li>
      ))}
    </ul>
  );
}

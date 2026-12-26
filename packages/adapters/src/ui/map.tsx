import type { ReactElement } from 'react';
import {
  selectMapScreenView,
  type MapSiteView,
  type MapWaypointView,
  type WorldCatalog,
} from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

function SiteList({ sites }: { readonly sites: readonly MapSiteView[] }): ReactElement {
  return (
    <ul className="pw-map-list">
      {sites.map((site) => (
        <li key={site.id}>
          {site.label} <span className="pw-hint">— {site.subAreaName}</span>
        </li>
      ))}
    </ul>
  );
}

function WaypointList({
  waypoints,
  dispatch,
}: {
  readonly waypoints: readonly MapWaypointView[];
  readonly dispatch: MenuScreenProps['dispatch'];
}): ReactElement {
  const copy = UI_STRINGS.menus.map;
  return (
    <ul className="pw-map-list">
      {waypoints.map((waypoint) => (
        <li key={waypoint.id}>
          <button
            type="button"
            disabled={!waypoint.available}
            aria-describedby={
              waypoint.reason === null
                ? undefined
                : `pw-map-waypoint-${waypoint.id}-reason`
            }
            onClick={() =>
              dispatch({ type: 'world.fastTravel', waypointId: waypoint.id })
            }
          >
            {copy.fastTravel(waypoint.label)}
          </button>
          {waypoint.reason !== null && (
            <span id={`pw-map-waypoint-${waypoint.id}-reason`} className="pw-hint">
              {' '}
              {copy.reasons[waypoint.reason]}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * The Hearthplain Map overlay: known zone name/band, discovered waypoints,
 * healing points and POIs, plus the revealed fog of every visited sub-area.
 * Fast travel is enabled only for discovered waypoints of this zone and is
 * blocked with the content reason when the current map disallows it.
 */
export function MapScreen({
  state,
  dispatch,
  world,
}: MenuScreenProps & { readonly world?: WorldCatalog }): ReactElement {
  const view = world === undefined ? null : selectMapScreenView(state, world);
  const copy = UI_STRINGS.menus.map;
  const discoveredWaypoints =
    view === null
      ? []
      : view.waypoints.filter((waypoint) => waypoint.discovered);
  return (
    <MenuFrame screen="map" heading={copy.heading} dispatch={dispatch}>
      {view === null ? (
        <p className="pw-intro">{copy.noFog}</p>
      ) : (
        <>
          <p className="pw-map-zone">
            <strong>{view.zoneName}</strong>
            {view.levelBand === null
              ? null
              : `  Lv ${view.levelBand.min}–${view.levelBand.max}`}
          </p>
          {view.fastTravelBlockedReason !== null && (
            <p className="pw-warning">{view.fastTravelBlockedReason}</p>
          )}
          <h2>{copy.waypoints}</h2>
          {discoveredWaypoints.length === 0 ? (
            <p className="pw-hint">{copy.noWaypoints}</p>
          ) : (
            <WaypointList waypoints={discoveredWaypoints} dispatch={dispatch} />
          )}
          <h2>{copy.healingPoints}</h2>
          {view.healingPoints.length === 0 ? (
            <p className="pw-hint">{copy.noSites}</p>
          ) : (
            <SiteList sites={view.healingPoints} />
          )}
          <h2>{copy.pois}</h2>
          {view.pois.length === 0 ? (
            <p className="pw-hint">{copy.noSites}</p>
          ) : (
            <SiteList sites={view.pois} />
          )}
          <h2>{copy.fog}</h2>
          {view.fog.length === 0 ? (
            <p className="pw-hint">{copy.noFog}</p>
          ) : (
            <div className="pw-fog-maps">
              {view.fog.map((fog) => (
                <figure key={fog.mapId} className="pw-fog-figure">
                  <figcaption>{fog.name}</figcaption>
                  <div
                    className="pw-fog-grid"
                    role="img"
                    aria-label={copy.fogAlt(fog.name)}
                    style={{
                      gridTemplateColumns: `repeat(${fog.columns}, 6px)`,
                    }}
                  >
                    {fog.cells.map((seen, index) => (
                      <span
                        key={index}
                        className={
                          seen
                            ? 'pw-fog-cell pw-fog-cell--seen'
                            : 'pw-fog-cell'
                        }
                      />
                    ))}
                  </div>
                </figure>
              ))}
            </div>
          )}
        </>
      )}
    </MenuFrame>
  );
}

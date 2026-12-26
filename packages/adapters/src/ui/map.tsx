import type { ReactElement } from 'react';
import {
  selectMapScreenView,
  type MapScreenView,
  type MapSiteView,
  type MapWaypointView,
  type WorldCatalog,
} from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

function PinSiteButton({
  site,
  atLimit,
  dispatch,
}: {
  readonly site: MapSiteView;
  readonly atLimit: boolean;
  readonly dispatch: MenuScreenProps['dispatch'];
}): ReactElement {
  const copy = UI_STRINGS.menus.map;
  const disabled = !site.pinned && atLimit;
  return (
    <button
      type="button"
      className="pw-pin-toggle"
      disabled={disabled}
      aria-label={
        site.pinned ? copy.unpinNamed(site.label) : copy.pinNamed(site.label)
      }
      aria-describedby={disabled ? 'pw-map-pin-limit' : undefined}
      onClick={() =>
        dispatch(
          site.pinned
            ? { type: 'map.removePin', locationId: site.id }
            : { type: 'map.placePin', locationId: site.id },
        )
      }
    >
      {site.pinned ? copy.unpin : copy.pin}
    </button>
  );
}

function SiteList({
  sites,
  dispatch,
  atLimit,
}: {
  readonly sites: readonly MapSiteView[];
  readonly dispatch: MenuScreenProps['dispatch'];
  readonly atLimit: boolean;
}): ReactElement {
  return (
    <ul className="pw-map-list">
      {sites.map((site) => (
        <li key={site.id}>
          {site.label} <span className="pw-hint">— {site.subAreaName}</span>{' '}
          <PinSiteButton site={site} atLimit={atLimit} dispatch={dispatch} />
        </li>
      ))}
    </ul>
  );
}

function WaypointList({
  waypoints,
  dispatch,
  atLimit,
}: {
  readonly waypoints: readonly MapWaypointView[];
  readonly dispatch: MenuScreenProps['dispatch'];
  readonly atLimit: boolean;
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
          </button>{' '}
          <PinSiteButton
            site={waypoint}
            atLimit={atLimit}
            dispatch={dispatch}
          />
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

function PinList({
  view,
  dispatch,
}: {
  readonly view: MapScreenView;
  readonly dispatch: MenuScreenProps['dispatch'];
}): ReactElement {
  const copy = UI_STRINGS.menus.map;
  const atLimit = view.pins.length >= view.pinLimit;
  return (
    <section className="pw-map-pins" aria-labelledby="pw-map-pins-heading">
      <h2 id="pw-map-pins-heading">{copy.pins}</h2>
      <p className="pw-hint" role="status">
        {copy.pinCount(view.pins.length, view.pinLimit)}
      </p>
      <p className="pw-hint">{copy.pinHint}</p>
      {atLimit && (
        <p id="pw-map-pin-limit" className="pw-warning">
          {copy.pinLimitReached}
        </p>
      )}
      {view.pinLocations.length === 0 ? (
        <p className="pw-hint">{copy.noPins}</p>
      ) : (
        <ul className="pw-map-pin-list" aria-label={copy.pinListLabel}>
          {view.pinLocations.map((location) => {
            const disabled = !location.pinned && atLimit;
            return (
              <li key={location.id}>
                <span>{location.label}</span>
                <span className="pw-hint">
                  {' '}
                  —{' '}
                  {copy.pinLocationMeta(
                    location.zoneName,
                    location.subAreaName,
                  )}
                </span>{' '}
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={
                    location.pinned
                      ? copy.removePinFrom(location.label)
                      : copy.placePinAt(location.label)
                  }
                  aria-describedby={
                    disabled ? 'pw-map-pin-limit' : undefined
                  }
                  onClick={() =>
                    dispatch(
                      location.pinned
                        ? { type: 'map.removePin', locationId: location.id }
                        : { type: 'map.placePin', locationId: location.id },
                    )
                  }
                >
                  {location.pinned ? copy.removePin : copy.placePin}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * The Hearthplain Map overlay: known zone name/band, discovered waypoints,
 * healing points and POIs, plus the revealed fog of every visited sub-area.
 * Fast travel is enabled only for discovered waypoints of this zone and is
 * blocked with the content reason when the current map disallows it. Player
 * pins are placed and removed from the discovered-location rows and from the
 * keyboard-accessible pin list; at most ten pins are kept per save.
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
  const atLimit = view !== null && view.pins.length >= view.pinLimit;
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
            <WaypointList
              waypoints={discoveredWaypoints}
              dispatch={dispatch}
              atLimit={atLimit}
            />
          )}
          <h2>{copy.healingPoints}</h2>
          {view.healingPoints.length === 0 ? (
            <p className="pw-hint">{copy.noSites}</p>
          ) : (
            <SiteList
              sites={view.healingPoints}
              dispatch={dispatch}
              atLimit={atLimit}
            />
          )}
          <h2>{copy.pois}</h2>
          {view.pois.length === 0 ? (
            <p className="pw-hint">{copy.noSites}</p>
          ) : (
            <SiteList
              sites={view.pois}
              dispatch={dispatch}
              atLimit={atLimit}
            />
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
          <PinList view={view} dispatch={dispatch} />
        </>
      )}
    </MenuFrame>
  );
}

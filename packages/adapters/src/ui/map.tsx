import { useState, type ReactElement } from 'react';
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

interface PinToggleCopy {
  readonly pin: string;
  readonly unpin: string;
  readonly pinLabel: (label: string) => string;
  readonly unpinLabel: (label: string) => string;
}

const SITE_PIN_COPY: PinToggleCopy = {
  pin: UI_STRINGS.menus.map.pin,
  unpin: UI_STRINGS.menus.map.unpin,
  pinLabel: UI_STRINGS.menus.map.pinNamed,
  unpinLabel: UI_STRINGS.menus.map.unpinNamed,
};

const PIN_LIST_COPY: PinToggleCopy = {
  pin: UI_STRINGS.menus.map.placePin,
  unpin: UI_STRINGS.menus.map.removePin,
  pinLabel: UI_STRINGS.menus.map.placePinAt,
  unpinLabel: UI_STRINGS.menus.map.removePinFrom,
};

function PinToggle({
  locationId,
  label,
  pinned,
  atLimit,
  dispatch,
  copy,
  className,
}: {
  readonly locationId: string;
  readonly label: string;
  readonly pinned: boolean;
  readonly atLimit: boolean;
  readonly dispatch: MenuScreenProps['dispatch'];
  readonly copy: PinToggleCopy;
  readonly className?: string;
}): ReactElement {
  const disabled = !pinned && atLimit;
  return (
    <button
      type="button"
      className={className}
      disabled={disabled}
      aria-label={pinned ? copy.unpinLabel(label) : copy.pinLabel(label)}
      aria-describedby={disabled ? 'pw-map-pin-limit' : undefined}
      onClick={() =>
        dispatch(
          pinned
            ? { type: 'map.removePin', locationId }
            : { type: 'map.placePin', locationId },
        )
      }
    >
      {pinned ? copy.unpin : copy.pin}
    </button>
  );
}

function SiteList({
  sites,
  dispatch,
  atLimit,
  selectedId,
  onSelect,
}: {
  readonly sites: readonly MapSiteView[];
  readonly dispatch: MenuScreenProps['dispatch'];
  readonly atLimit: boolean;
  readonly selectedId: string | null;
  readonly onSelect: (locationId: string) => void;
}): ReactElement {
  return (
    <ul className="pw-map-list">
      {sites.map((site) => (
        <li key={site.id}>
          <button
            type="button"
            aria-pressed={selectedId === site.id}
            onClick={() => onSelect(site.id)}
          >
            {site.label}
          </button>{' '}
          <span className="pw-hint">— {site.subAreaName}</span>{' '}
          <PinToggle
            locationId={site.id}
            label={site.label}
            pinned={site.pinned}
            atLimit={atLimit}
            dispatch={dispatch}
            copy={SITE_PIN_COPY}
            className="pw-pin-toggle"
          />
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
          <PinToggle
            locationId={waypoint.id}
            label={waypoint.label}
            pinned={waypoint.pinned}
            atLimit={atLimit}
            dispatch={dispatch}
            copy={SITE_PIN_COPY}
            className="pw-pin-toggle"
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
                <PinToggle
                  locationId={location.id}
                  label={location.label}
                  pinned={location.pinned}
                  atLimit={atLimit}
                  dispatch={dispatch}
                  copy={PIN_LIST_COPY}
                />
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
 * keyboard-accessible pin list; the save pin limit caps how many are kept.
 */
export function MapScreen({
  state,
  dispatch,
  world,
}: MenuScreenProps & { readonly world?: WorldCatalog }): ReactElement {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const view = world === undefined ? null : selectMapScreenView(state, world);
  const changeZoom = (delta: number): void => {
    setZoom((current) => Math.min(3, Math.max(1, current + delta)));
  };
  const panBy = (x: number, y: number): void => {
    setPan((current) => ({ x: current.x + x, y: current.y + y }));
  };
  const copy = UI_STRINGS.menus.map;
  const discoveredWaypoints =
    view === null
      ? []
      : view.waypoints.filter((waypoint) => waypoint.discovered);
  const atLimit = view !== null && view.pins.length >= view.pinLimit;
  const selectedSite =
    view === null
      ? undefined
      : [...view.healingPoints, ...view.pois].find(
          (site) => site.id === selectedSiteId,
        );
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
          <section aria-label={copy.viewControls} className="pw-map-view">
            <button
              type="button"
              aria-label={copy.zoomOut}
              disabled={zoom <= 1}
              aria-describedby={zoom <= 1 ? 'pw-map-zoom-level' : undefined}
              onClick={() => changeZoom(-0.25)}
            >
              −
            </button>
            <span id="pw-map-zoom-level" role="status">
              {copy.zoomLevel(zoom)}
            </span>
            <button
              type="button"
              aria-label={copy.zoomIn}
              disabled={zoom >= 3}
              aria-describedby={zoom >= 3 ? 'pw-map-zoom-level' : undefined}
              onClick={() => changeZoom(0.25)}
            >
              +
            </button>
            <button
              type="button"
              aria-label={copy.panUp}
              onClick={() => panBy(0, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={copy.panDown}
              onClick={() => panBy(0, 1)}
            >
              ↓
            </button>
            <button
              type="button"
              aria-label={copy.panLeft}
              onClick={() => panBy(-1, 0)}
            >
              ←
            </button>
            <button
              type="button"
              aria-label={copy.panRight}
              onClick={() => panBy(1, 0)}
            >
              →
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              {copy.resetView}
            </button>
          </section>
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
              selectedId={selectedSiteId}
              onSelect={setSelectedSiteId}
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
              selectedId={selectedSiteId}
              onSelect={setSelectedSiteId}
            />
          )}
          {selectedSite !== undefined && (
            <p className="pw-hint" role="status">
              {copy.selectedSite(
                selectedSite.label,
                selectedSite.subAreaName,
              )}
            </p>
          )}
          <h2>{copy.fog}</h2>
          {view.fog.length === 0 ? (
            <p className="pw-hint">{copy.noFog}</p>
          ) : (
            <div
              className="pw-fog-maps"
              data-map-view
              style={{
                transform: `translate(${pan.x}rem, ${pan.y}rem) scale(${zoom})`,
                transformOrigin: 'top left',
              }}
            >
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
                  <p className="pw-hint">
                    {copy.fogSeen(
                      fog.cells.filter((seen) => seen).length,
                      fog.cells.length,
                    )}
                  </p>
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

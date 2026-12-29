import { useEffect, useState, type ReactElement } from 'react';
import type {
  OfflineContentService,
  OfflineContentStatus,
  OfflineDownloadProgress,
} from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

export interface OfflineContentPanelProps {
  /** Absent in hosts that have no offline pack (for example headless tests). */
  readonly offline?: OfflineContentService;
}

function statusText(status: OfflineContentStatus): string {
  const strings = UI_STRINGS.menus.settings.offline;
  switch (status.state) {
    case 'not-downloaded':
      return strings.notDownloaded;
    case 'incomplete':
      return strings.incomplete;
    case 'current':
      return status.appShellReady ? strings.current : strings.shellNotReady;
    case 'update-available':
      return strings.updateAvailable;
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KiB', 'MiB', 'GiB'] as const;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

/**
 * The Settings Offline actions and the Download All Content screen share this
 * panel. Download replaces the offline pack only after every file succeeds;
 * clearing or updating it never touches IndexedDB saves.
 */
export function OfflineContentPanel({
  offline,
}: OfflineContentPanelProps): ReactElement {
  const strings = UI_STRINGS.menus.settings.offline;
  const [status, setStatus] = useState<OfflineContentStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<OfflineDownloadProgress | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (offline === undefined) {
      setStatus(null);
      return undefined;
    }
    void offline
      .status()
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch(() => {
        if (!cancelled) setError(strings.loadFailed);
      });
    return () => {
      cancelled = true;
    };
  }, [offline, strings.loadFailed]);

  const refreshStatus = async (
    service: OfflineContentService,
  ): Promise<void> => {
    try {
      setStatus(await service.status());
    } catch {
      setError(strings.loadFailed);
    }
  };

  const download = async (service: OfflineContentService): Promise<void> => {
    setBusy(true);
    setError(null);
    setProgress({
      completed: 0,
      total: status?.totalEntries ?? 0,
      path: '',
    });
    try {
      setStatus(await service.downloadAll({ onProgress: setProgress }));
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : strings.failed,
      );
      await refreshStatus(service);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const clear = async (service: OfflineContentService): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      setStatus(await service.clear());
    } catch {
      setError(strings.clearFailed);
    } finally {
      setBusy(false);
    }
  };

  const unavailable = offline === undefined;
  const supported = status?.supported ?? false;
  const cached =
    status !== null &&
    (status.cachedVersion !== null || status.cachedEntries > 0);

  return (
    <div
      className="pw-offline"
      data-offline-panel
      data-offline-state={status?.state ?? 'unknown'}
    >
      {unavailable || (status !== null && !status.supported) ? (
        <p role="status" className="pw-hint">
          {strings.unavailable}
        </p>
      ) : status === null ? (
        <p role="status" className="pw-hint">
          {UI_STRINGS.loading}
        </p>
      ) : (
        <p
          role="status"
          className="pw-hint"
          data-offline-status={status.state}
        >
          {statusText(status)}
        </p>
      )}
      {status !== null && (
        <p className="pw-hint" data-offline-size>
          {strings.packSummary(
            status.totalEntries,
            formatBytes(status.chunkBytes),
          )}
        </p>
      )}
      <div className="pw-setting-row">
        <button
          type="button"
          className="pw-primary"
          disabled={
            busy || offline === undefined || status === null || !supported
          }
          onClick={() => {
            if (offline !== undefined) void download(offline);
          }}
        >
          {strings.download}
        </button>
        {cached && (
          <button
            type="button"
            disabled={busy || offline === undefined}
            onClick={() => {
              if (offline !== undefined) void clear(offline);
            }}
          >
            {strings.clear}
          </button>
        )}
      </div>
      {busy && progress !== null && (
        <p
          className="pw-hint"
          role="status"
          aria-live="polite"
          aria-label={strings.progressLabel}
          data-offline-progress={`${progress.completed}/${progress.total}`}
        >
          {strings.downloading(progress.completed, progress.total)}
        </p>
      )}
      {error !== null && (
        <p className="pw-hint pw-control-conflict" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function DownloadAllContentScreen({
  offline,
  dispatch,
}: MenuScreenProps): ReactElement {
  const strings = UI_STRINGS.menus.downloadAllContent;
  return (
    <MenuFrame
      screen="download-all-content"
      heading={strings.heading}
      dispatch={dispatch}
    >
      <p className="pw-intro">{strings.intro}</p>
      <p className="pw-hint">{strings.complete}</p>
      <OfflineContentPanel offline={offline} />
      <p className="pw-hint">{strings.note}</p>
    </MenuFrame>
  );
}

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type {
  OfflineContentService,
  OfflineContentStatus,
  OfflineDownloadOptions,
} from '@pokeworld/application';
import { renderUiApp } from './support/ui-harness';

afterEach(cleanup);

const VERSION = `sha256-${'a'.repeat(64)}`;

interface FakeOffline extends OfflineContentService {
  downloads: number;
  clears: number;
}

function fakeOffline(
  initial: OfflineContentStatus = {
    supported: true,
    currentVersion: VERSION,
    cachedVersion: null,
    complete: false,
    appShellReady: true,
    state: 'not-downloaded',
    totalEntries: 3,
    cachedEntries: 0,
    chunkBytes: 120,
  },
): FakeOffline {
  let status = initial;
  const service: FakeOffline = {
    downloads: 0,
    clears: 0,
    status: async () => status,
    downloadAll: async (options?: OfflineDownloadOptions) => {
      service.downloads += 1;
      options?.onProgress?.({ completed: 1, total: 3, path: 'manifest.json' });
      status = {
        ...status,
        cachedVersion: VERSION,
        complete: true,
        state: 'current',
        cachedEntries: 3,
      };
      return status;
    },
    clear: async () => {
      service.clears += 1;
      status = {
        ...status,
        cachedVersion: null,
        complete: false,
        state: 'not-downloaded',
        cachedEntries: 0,
      };
      return status;
    },
  };
  return service;
}

async function openSettings(): Promise<HTMLElement> {
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  return screen.findByRole('dialog', { name: 'Settings' });
}

describe('Offline Settings section and Download All Content screen', () => {
  it('opens Download All Content from the title and returns focus to the title action', async () => {
    const offline = fakeOffline();
    await renderUiApp({ offline });
    const titleAction = screen.getByRole('button', {
      name: 'Download All Content',
    });
    titleAction.focus();
    fireEvent.click(titleAction);
    const downloadScreen = await screen.findByRole('dialog', {
      name: 'Download All Content',
    });
    expect(
      within(downloadScreen).getByText('Complete Offline pack'),
    ).toBeTruthy();
    fireEvent.click(
      within(downloadScreen).getByRole('button', { name: 'Back' }),
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Download All Content' }),
      ),
    );
  });

  it('downloads and clears the offline pack from Settings', async () => {
    const offline = fakeOffline();
    await renderUiApp({ offline });
    const dialog = await openSettings();
    const section = dialog.querySelector(
      '[data-settings-section="offline"]',
    ) as HTMLElement;
    await waitFor(() =>
      expect(
        within(section).getByText('Content is not downloaded for offline play.'),
      ).toBeTruthy(),
    );
    expect(
      within(section).getByText(
        'Offline pack: 3 files, 120 B of content chunks.',
      ),
    ).toBeTruthy();
    const download = within(section).getByRole('button', {
      name: 'Download All Content',
    });
    fireEvent.click(download);
    await waitFor(() => expect(offline.downloads).toBe(1));
    await waitFor(() =>
      expect(
        within(section).getByText('All content is available offline.'),
      ).toBeTruthy(),
    );
    const clear = within(section).getByRole('button', {
      name: 'Remove Offline Content',
    });
    fireEvent.click(clear);
    await waitFor(() => expect(offline.clears).toBe(1));
    await waitFor(() =>
      expect(
        within(section).getByText('Content is not downloaded for offline play.'),
      ).toBeTruthy(),
    );
  });

  it('opens the Download All Content screen from Settings and returns to Settings', async () => {
    const offline = fakeOffline({
      supported: true,
      currentVersion: VERSION,
      cachedVersion: `sha256-${'b'.repeat(64)}`,
      complete: true,
      appShellReady: true,
      state: 'update-available',
      totalEntries: 3,
      cachedEntries: 2,
      chunkBytes: 120,
    });
    await renderUiApp({ offline });
    const settings = await openSettings();
    const section = settings.querySelector(
      '[data-settings-section="offline"]',
    ) as HTMLElement;
    await waitFor(() =>
      expect(
        within(section).getByText(
          'New content is available. Download all content again to update offline play.',
        ),
      ).toBeTruthy(),
    );
    const opener = within(settings).getByRole('button', {
      name: 'Open Download All Content',
    });
    opener.focus();
    fireEvent.click(opener);
    const downloadScreen = await screen.findByRole('dialog', {
      name: 'Download All Content',
    });
    expect(
      within(downloadScreen).getByText('Complete Offline pack'),
    ).toBeTruthy();
    fireEvent.click(
      within(downloadScreen).getByRole('button', {
        name: 'Download All Content',
      }),
    );
    await waitFor(() =>
      expect(
        within(downloadScreen).getByText('All content is available offline.'),
      ).toBeTruthy(),
    );
    fireEvent.click(
      within(downloadScreen).getByRole('button', { name: 'Back' }),
    );
    const returnedSettings = await screen.findByRole('dialog', {
      name: 'Settings',
    });
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(returnedSettings).getByRole('button', {
          name: 'Open Download All Content',
        }),
      ),
    );
  });

  it('reports unavailable offline storage without offering a broken download', async () => {
    await renderUiApp();
    const dialog = await openSettings();
    const section = dialog.querySelector(
      '[data-settings-section="offline"]',
    ) as HTMLElement;
    await waitFor(() =>
      expect(
        within(section).getByText(
          'Offline content is not available in this browser.',
        ),
      ).toBeTruthy(),
    );
    const download = within(section).getByRole('button', {
      name: 'Download All Content',
    }) as HTMLButtonElement;
    expect(download.disabled).toBe(true);
  });

  it('does not claim offline play until the app shell is ready', async () => {
    const offline = fakeOffline({
      supported: true,
      currentVersion: VERSION,
      cachedVersion: VERSION,
      complete: true,
      appShellReady: false,
      state: 'current',
      totalEntries: 3,
      cachedEntries: 3,
      chunkBytes: 120,
    });
    await renderUiApp({ offline });
    const dialog = await openSettings();
    const section = dialog.querySelector(
      '[data-settings-section="offline"]',
    ) as HTMLElement;
    await waitFor(() =>
      expect(
        within(section).getByText(
          'All content is downloaded. Reload to finish enabling offline play.',
        ),
      ).toBeTruthy(),
    );
  });

  it('surfaces a failed download truthfully and leaves the previous status visible', async () => {
    const offline = fakeOffline();
    offline.downloadAll = async () => {
      throw new Error('Download failed. Check the connection and try again.');
    };
    await renderUiApp({ offline });
    const dialog = await openSettings();
    const section = dialog.querySelector(
      '[data-settings-section="offline"]',
    ) as HTMLElement;
    await waitFor(() =>
      expect(
        within(section).getByRole('button', { name: 'Download All Content' }),
      ).toBeTruthy(),
    );
    fireEvent.click(
      within(section).getByRole('button', { name: 'Download All Content' }),
    );
    await waitFor(() =>
      expect(
        within(section).getByText(
          'Download failed. Check the connection and try again.',
        ),
      ).toBeTruthy(),
    );
    expect(
      within(section).getByText('Content is not downloaded for offline play.'),
    ).toBeTruthy();
  });
});

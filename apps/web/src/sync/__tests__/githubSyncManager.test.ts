import { describe, expect, it } from 'vitest';
import {
  InMemoryGitHubApiAdapter,
  type Category,
  type GitHubSyncDataset,
  type Note,
  type Subcategory,
} from '@everlain/core';
import { GitHubSyncManager } from '../githubSyncManager';

function makeDataset(noteContent: string, updatedAt: string): GitHubSyncDataset {
  const categories: Category[] = [
    {
      id: 'cat-1',
      ownerId: 'santi',
      name: 'General',
      sortOrder: 0,
      revision: 1,
      createdAt: '2026-12-28T00:00:00.000Z',
      updatedAt,
      _deleted: false,
    },
  ];
  const subcategories: Subcategory[] = [
    {
      id: 'sub-1',
      ownerId: 'santi',
      categoryId: 'cat-1',
      name: 'Inbox',
      sortOrder: 0,
      revision: 1,
      createdAt: '2026-12-28T00:00:00.000Z',
      updatedAt,
      _deleted: false,
    },
  ];
  const notes: Note[] = [
    {
      id: 'n-1',
      ownerId: 'santi',
      categoryId: 'cat-1',
      subcategoryId: 'sub-1',
      content: noteContent,
      comment: '',
      sortOrder: 0,
      revision: 1,
      createdAt: '2026-12-28T00:00:00.000Z',
      updatedAt,
      _deleted: false,
    },
  ];
  return { categories, subcategories, notes };
}

describe('Rebuilt GitHubSyncManager — Serialized Queue, Zero Session Drops & Rapid Edits', () => {
  it('handles rapid sequential edits cleanly without dropping the session or triggering false conflicts', async () => {
    const adapter = new InMemoryGitHubApiAdapter();
    let currentDataset = makeDataset('Nota inicial', '2026-12-28T01:00:00.000Z');

    const manager = new GitHubSyncManager({
      exportDataset: async () => currentDataset,
      applyRemoteBackup: async () => {},
      createAdapter: () => adapter,
      debounceMs: 10,
      cryptoIterations: 10_000,
    });

    await manager.connect({
      userId: 'Santi',
      repoSlug: 'Blueisazul/everlain-private-data',
      branch: 'main',
      token: 'ghp_test_token',
      passphrase: 'PasswordSegura#2026',
    });

    expect(manager.getSnapshot().connected).toBe(true);
    expect(manager.getSnapshot().syncState).toBe('connected');

    // Edit 1 -> Push rev 1
    currentDataset = makeDataset('Edición 1', '2026-12-28T01:01:00.000Z');
    await manager.flushPush();
    expect(manager.getSnapshot().connected).toBe(true);
    expect(manager.getSnapshot().lastRevision).toBe(1);

    // Edit 2 -> Push rev 2 immediately
    currentDataset = makeDataset('Edición 2', '2026-12-28T01:02:00.000Z');
    await manager.flushPush();
    expect(manager.getSnapshot().connected).toBe(true);
    expect(manager.getSnapshot().lastRevision).toBe(2);

    // Edit 3 + 4 fired concurrently -> serialized queue drains cleanly to rev 3/4, ZERO conflicts!
    currentDataset = makeDataset('Edición 3', '2026-12-28T01:03:00.000Z');
    const p1 = manager.flushPush();
    currentDataset = makeDataset('Edición 4 final', '2026-12-28T01:04:00.000Z');
    manager.schedulePush();
    await p1;
    // Wait briefly for queued drain
    await new Promise((r) => setTimeout(r, 80));

    const finalSnap = manager.getSnapshot();
    expect(finalSnap.connected).toBe(true);
    expect(finalSnap.syncState).toBe('connected');
    expect((finalSnap.lastRevision ?? 0) >= 3).toBe(true);
  });

  it('keeps the session OPEN on transient network errors and succeeds on the next edit', async () => {
    const adapter = new InMemoryGitHubApiAdapter();
    let currentDataset = makeDataset('Antes de fallo', '2026-12-28T02:00:00.000Z');

    const manager = new GitHubSyncManager({
      exportDataset: async () => currentDataset,
      applyRemoteBackup: async () => {},
      createAdapter: () => adapter,
      debounceMs: 10,
      cryptoIterations: 10_000,
    });

    await manager.connect({
      userId: 'Santi',
      repoSlug: 'Blueisazul/everlain-private-data',
      branch: 'main',
      token: 'ghp_test_token',
      passphrase: 'PasswordSegura#2026',
    });

    // Simulate network failure during push
    adapter.failNextPublish = true;
    await manager.flushPush();

    // Session MUST remain connected!
    const afterErr = manager.getSnapshot();
    expect(afterErr.connected).toBe(true);
    expect(afterErr.syncState).toBe('connected');
    expect(afterErr.lastError).toContain('reintento');

    // Next push recovers immediately
    currentDataset = makeDataset('Después de recuperar red', '2026-12-28T02:05:00.000Z');
    await manager.flushPush();
    expect(manager.getSnapshot().connected).toBe(true);
    expect(manager.getSnapshot().lastRevision).toBe(1);
    expect(manager.getSnapshot().lastError).toBeNull();
  });
});

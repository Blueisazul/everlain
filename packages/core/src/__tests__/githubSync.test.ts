import { describe, expect, it } from 'vitest';
import {
  generateRecoveryCode,
  GITHUB_ACCOUNT_RECOVERY_PATH,
  GitHubEncryptedSyncClient,
  InMemoryGitHubApiAdapter,
  type Category,
  type GitHubSyncDataset,
  type Note,
  type Subcategory,
} from '../index.js';

const TEST_ITERATIONS = 10_000;
const REPO = { owner: 'Blueisazul', repo: 'everlain-private-data', branch: 'main' };

function makeSyntheticDataset(): GitHubSyncDataset {
  const now = '2026-12-27T18:00:00.000Z';
  const categories: Category[] = [
    { id: 'cat-1', ownerId: 'local', name: 'Proyectos', sortOrder: 0, revision: 1, createdAt: now, updatedAt: now, _deleted: false },
  ];
  const subcategories: Subcategory[] = [
    { id: 'sub-1', ownerId: 'local', categoryId: 'cat-1', name: 'Referencias', sortOrder: 0, revision: 1, createdAt: now, updatedAt: now, _deleted: false },
    { id: 'sub-2', ownerId: 'local', categoryId: 'cat-1', name: 'Artículos', sortOrder: 1, revision: 1, createdAt: now, updatedAt: now, _deleted: false },
  ];
  const notes: Note[] = [
    { id: 'n-1', ownerId: 'local', categoryId: 'cat-1', subcategoryId: 'sub-1', content: 'rizaga', comment: 'etiqueta', sortOrder: 0, revision: 1, createdAt: now, updatedAt: now, _deleted: false },
    { id: 'n-2', ownerId: 'local', categoryId: 'cat-1', subcategoryId: 'sub-1', content: 'alina.01 blue', comment: 'espacios exactos', sortOrder: 1, revision: 1, createdAt: now, updatedAt: now, _deleted: false },
    { id: 'n-3', ownerId: 'local', categoryId: 'cat-1', subcategoryId: 'sub-1', content: 'Ñandú / € / «citas» | pipe', comment: 'caracteres especiales', sortOrder: 2, revision: 1, createdAt: now, updatedAt: now, _deleted: false },
    { id: 'n-4', ownerId: 'local', categoryId: 'cat-1', subcategoryId: 'sub-2', content: '# Documento Largo\n\n' + 'Párrafo extenso de prueba. '.repeat(20), comment: 'borrador', sortOrder: 0, blockKind: 'freeform', revision: 1, createdAt: now, updatedAt: now, _deleted: false },
    { id: 'n-5', ownerId: 'local', categoryId: 'cat-1', subcategoryId: 'sub-2', content: 'checklist final', comment: '', sortOrder: 1, revision: 1, createdAt: now, updatedAt: now, _deleted: false },
  ];
  return { categories, subcategories, notes };
}

describe('Mission 04 Bloque 6 — Isolated Encrypted GitHub Sync Prototype', () => {
  it('completes full lifecycle: upload encrypted, download on device B, detect concurrent conflict, survive network failure, and restore previous snapshot', async () => {
    const adapter = new InMemoryGitHubApiAdapter();
    const deviceA = new GitHubEncryptedSyncClient(adapter, REPO, 'win-desktop-A', TEST_ITERATIONS);
    const deviceB = new GitHubEncryptedSyncClient(adapter, REPO, 'web-browser-B', TEST_ITERATIONS);
    const passphrase = 'ClaveSeparadaDeCifrado#2026';

    // 1. First encrypted upload from Device A
    const datasetA = makeSyntheticDataset();
    const push1 = await deviceA.pushEncryptedSnapshot({
      dataset: datasetA,
      passphrase,
      expectedHeadSha: null,
    });
    expect(push1.status).toBe('pushed');
    expect(push1.revision).toBe(1);
    expect(push1.headCommitSha).toBeTruthy();

    // Verify zero plaintext notes stored on GitHub
    const storedFiles = adapter.getAllStoredFiles(REPO);
    for (const [path, raw] of storedFiles.entries()) {
      expect(path).not.toContain('rizaga');
      expect(raw).not.toContain('rizaga');
      expect(raw).not.toContain('alina.01 blue');
    }

    // 2. Download & decrypt on Device B, reconstructing full hierarchy
    const pulledB = await deviceB.downloadSnapshot(passphrase);
    expect(pulledB).not.toBeNull();
    expect(pulledB!.backup.categories).toHaveLength(1);
    expect(pulledB!.backup.subcategories).toHaveLength(2);
    expect(pulledB!.backup.notes).toHaveLength(5);
    expect(pulledB!.backup.notes.find((n) => n.id === 'n-3')?.content).toContain('Ñandú');

    // 3. Device A publishes revision 2 while Device B is offline and edits n-1 concurrently
    const datasetA2: GitHubSyncDataset = {
      ...datasetA,
      notes: datasetA.notes.map((n) => (n.id === 'n-1' ? { ...n, content: 'rizaga editado en A' } : n)),
    };
    const push2 = await deviceA.pushEncryptedSnapshot({
      dataset: datasetA2,
      passphrase,
      expectedHeadSha: push1.headCommitSha,
    });
    expect(push2.status).toBe('pushed');
    expect(push2.revision).toBe(2);

    // 4. Device B reconnects with stale expectedHeadSha -> conflict detected, NO silent overwrite!
    const datasetBOffline: GitHubSyncDataset = {
      ...datasetA,
      notes: datasetA.notes.map((n) => (n.id === 'n-1' ? { ...n, content: 'rizaga editado offline en B' } : n)),
    };
    const conflictPush = await deviceB.pushEncryptedSnapshot({
      dataset: datasetBOffline,
      passphrase,
      expectedHeadSha: pulledB!.headCommitSha,
    });
    expect(conflictPush.status).toBe('conflict');
    expect(conflictPush.conflicts).toHaveLength(1);
    expect(conflictPush.conflicts![0].noteId).toBe('n-1');
    expect(conflictPush.conflicts![0].reason).toBe('concurrent_edit');

    // 5. Simulated network failure mid-publish leaves remote intact at rev 2
    adapter.failNextPublish = true;
    await expect(
      deviceA.pushEncryptedSnapshot({
        dataset: datasetA2,
        passphrase,
        expectedHeadSha: push2.headCommitSha,
      })
    ).rejects.toThrow(/Fallo de red simulado/);
    const afterFailure = await deviceA.readManifest(passphrase);
    expect(afterFailure?.manifest.revision).toBe(2);

    // 6. Snapshot rollback recovery: recover revision 1 from manifest history
    const rev1Entry = afterFailure!.manifest.history.find((h) => h.revision === 1);
    expect(rev1Entry).toBeDefined();
    const recoveredRev1 = await deviceB.downloadSnapshot(passphrase, rev1Entry!.path);
    expect(recoveredRev1!.backup.notes.find((n) => n.id === 'n-1')?.content).toBe('rizaga');
  });

  it('publishes revision 1 cleanly onto a repo initialized with README.md (no manifest.enc yet) without false conflict #0', async () => {
    const adapter = new InMemoryGitHubApiAdapter();
    // Simulate GitHub repo initialized with a README.md commit (no manifest.enc)
    const readmeCommit = await adapter.publishAtomicCommit({
      target: REPO,
      expectedParentSha: null,
      message: 'Initial commit',
      files: [{ path: 'README.md', content: '# everlain-private-data\n' }],
    });

    const client = new GitHubEncryptedSyncClient(adapter, REPO, 'owner-browser', TEST_ITERATIONS);
    const remoteHead = await client.getRemoteHeadSha();
    expect(remoteHead).toBe(readmeCommit.commitSha);

    // Even if expectedHeadSha is null OR readmeCommit.commitSha, first Everlain push succeeds at rev 1
    const push = await client.pushEncryptedSnapshot({
      dataset: makeSyntheticDataset(),
      passphrase: 'ClaveDePrueba#2026',
      expectedHeadSha: null,
    });
    expect(push.status).toBe('pushed');
    expect(push.revision).toBe(1);
    expect(push.headCommitSha).not.toBe(readmeCommit.commitSha);
  });

  it('stores encrypted password recovery in the private repo without plaintext password and resets password preserving all notes', async () => {
    const adapter = new InMemoryGitHubApiAdapter();
    const client = new GitHubEncryptedSyncClient(adapter, REPO, 'owner-browser', TEST_ITERATIONS);
    const oldPassword = 'OldPersonalPassword#2026';
    const newPassword = 'NewPersonalPassword#2027';
    const recoveryCode = generateRecoveryCode();
    expect(recoveryCode).toMatch(/^EVRL-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    // 1. Upload initial encrypted snapshot
    await client.pushEncryptedSnapshot({
      dataset: makeSyntheticDataset(),
      passphrase: oldPassword,
      expectedHeadSha: null,
    });

    // 2. Save protected recovery file in private repo
    await client.saveAccountRecovery({
      userId: 'Santi',
      passphrase: oldPassword,
      recoverySecret: recoveryCode,
      passwordHint: 'Nombre de mascota + año',
    });

    // Verify ZERO plaintext password or recovery code stored in repo
    const rawRecovery = adapter.getAllStoredFiles(REPO).get(GITHUB_ACCOUNT_RECOVERY_PATH) ?? '';
    expect(rawRecovery).toContain('Nombre de mascota + año');
    expect(rawRecovery).not.toContain(oldPassword);
    expect(rawRecovery).not.toContain(recoveryCode);

    // 3. Recover and reset password using the recovery code
    const reset = await client.recoverAndResetPassword({
      recoverySecret: recoveryCode,
      newPassphrase: newPassword,
      newPasswordHint: 'Nueva pista segura',
    });
    expect(reset.userId).toBe('Santi');
    expect(reset.backup?.notes).toHaveLength(5);

    // 4. Download snapshot with NEW password succeeds; old password fails
    const downloadedNew = await client.downloadSnapshot(newPassword);
    expect(downloadedNew?.backup.notes).toHaveLength(5);
    await expect(client.downloadSnapshot(oldPassword)).rejects.toThrow();
  });
});

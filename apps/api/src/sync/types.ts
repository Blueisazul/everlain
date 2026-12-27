import type {
  SyncEntityType,
  SyncPullBatch,
  SyncPushItem,
  SyncPushResult,
} from '@everlain/core';

export interface SyncStoreAdapter {
  pull(
    ownerId: string,
    entityType: SyncEntityType,
    sinceSeq: number,
    limit: number
  ): Promise<SyncPullBatch>;

  push(ownerId: string, mutations: SyncPushItem[]): Promise<SyncPushResult[]>;

  close?(): Promise<void> | void;
}

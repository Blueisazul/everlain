import { EVERLAIN_APP_VERSION } from '@everlain/core';

declare const __EVERLAIN_COMMIT__: string | undefined;
declare const __EVERLAIN_BUILD_TIME__: string | undefined;

export const EVERLAIN_BUILD_INFO = {
  version: EVERLAIN_APP_VERSION,
  commit: typeof __EVERLAIN_COMMIT__ === 'string' && __EVERLAIN_COMMIT__ ? __EVERLAIN_COMMIT__ : 'local',
  builtAt:
    typeof __EVERLAIN_BUILD_TIME__ === 'string' && __EVERLAIN_BUILD_TIME__
      ? __EVERLAIN_BUILD_TIME__
      : 'desarrollo',
} as const;

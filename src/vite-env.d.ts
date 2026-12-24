/// <reference types="vite/client" />

interface BuildInfo {
  version: string;
  commit: string;
  builtAt: string;
  mode: 'single-file' | 'web';
}

declare const __SINGLE_FILE__: boolean;
declare const __BUILD_INFO__: BuildInfo;

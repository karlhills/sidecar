/// <reference types="vite/client" />

import type { SidecarApi } from '../shared/types';

declare global {
  interface Window {
    sidecar: SidecarApi;
  }
}

export {};

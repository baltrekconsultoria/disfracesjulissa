/// <reference types="vite/client" />

declare const __APP_BUILD__: { commit: string; built_at: string };

interface Window {
  __APP_BUILD__?: { commit: string; built_at: string };
}

/// <reference types="vite/client" />

declare const __APP_BUILD__: { release: string; commit: string; built_at: string; git_head: string; bundled_at: string };

interface Window {
  __APP_BUILD__?: { release: string; commit: string; built_at: string; git_head: string; bundled_at: string };
}

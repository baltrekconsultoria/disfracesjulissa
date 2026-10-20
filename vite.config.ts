import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { execSync } from "child_process";
import { readFileSync } from "fs";
import { componentTagger } from "lovable-tagger";

// Sello de versión del frontend (solo observabilidad, sin secretos).
function gitCommit(): string {
  try {
    return execSync("git rev-parse --short=12 HEAD").toString().trim();
  } catch {
    return "unknown";
  }
}

// Mismo release estático que las Edge Functions.
function releaseInfo(): { release: string; commit: string; built_at: string } {
  try {
    const src = readFileSync(path.resolve(__dirname, "supabase/functions/_shared/build-info.ts"), "utf8");
    const get = (k: string) => src.match(new RegExp(`${k}: '([^']*)'`))?.[1] ?? "unknown";
    return { release: get("release"), commit: get("commit"), built_at: get("built_at") };
  } catch {
    return { release: "unknown", commit: "unknown", built_at: "unknown" };
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  define: {
    __APP_BUILD__: JSON.stringify({ ...releaseInfo(), git_head: gitCommit(), bundled_at: new Date().toISOString() }),
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));

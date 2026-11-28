/** Browser origins for the local Tauri webview and its fixed Vite development port.
 * Requests without Origin (native Rust/Node clients) remain supported; this is
 * cross-origin browser protection, not authentication for other local processes.
 */
const DESKTOP_ORIGINS = new Set([
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
  'http://127.0.0.1:1420',
  'http://localhost:1420'
]);

export function allowedRuntimeOrigin(origin: string | undefined): string | null | undefined {
  if (origin === undefined) return undefined;
  if (DESKTOP_ORIGINS.has(origin)) return origin;
  const configured = (process.env.HIVO_RUNTIME_ALLOWED_ORIGINS ?? '')
    .split(',').map(value => value.trim()).filter(value => value && value !== '*');
  return configured.includes(origin) ? origin : null;
}

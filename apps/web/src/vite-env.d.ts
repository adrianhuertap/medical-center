/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Where the API is served, without a trailing slash. Checked at startup in vite.config.ts. */
  readonly VITE_API_BASE_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

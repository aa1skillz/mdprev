/// <reference types="astro/client" />

interface Window {
  __mdInstall?: Event & { prompt(): Promise<unknown> };
}

/**
 * @module src/types/desktop
 * Type declarations for the Electron desktop preload bridge (`window.togetherDesktop`).
 */

export interface TogetherDesktopBridge {
  isDesktopApp: boolean;
  hideToTray: () => void;
  quitAll: () => Promise<{ ok: boolean }>;
  onNavigate: (callback: (tab: string) => void) => () => void;
}

declare global {
  interface Window {
    togetherDesktop?: TogetherDesktopBridge;
  }
}

export {};

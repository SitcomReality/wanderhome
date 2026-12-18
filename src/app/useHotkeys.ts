// Keyboard shortcuts for menus plus forwarding movement/action keys to the game.
// The command palette (K / Ctrl+K) swallows keys while open so the game never
// steers or builds from palette input.
import { RefObject, useEffect } from 'react';
import type { Game } from '../game/engine';
import type { ModalKind } from '../components/hud/HUD';

export function useHotkeys(
  gameRef: RefObject<Game>,
  playingRef: RefObject<boolean>,
  toggleModal: (m: ModalKind | null) => void,
  toggleUi: () => void,
  togglePalette: () => void,
  paletteOpen = false,
) {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!playingRef.current) return;
      const tag = (e.target as HTMLElement)?.tagName;
      const k = e.key.toLowerCase();
      if (paletteOpen) {
        if (k === 'escape') return togglePalette(); // Esc closes from anywhere, incl. the input
        if (tag === 'INPUT' || tag === 'TEXTAREA') return; // typing in the search box
        if (k === 'k') return togglePalette(); // K re-closes the palette
        return; // palette has focus; never forward game input
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const menus: Record<string, ModalKind> = { g: 'garage', b: 'trade', i: 'stores', j: 'memories', l: 'legacy' };
      if (k === 'escape') return toggleModal(null);
      if (k === 'h') return toggleUi();
      if (k === 'p') return gameRef.current.togglePark();
      if (k === 'k') return togglePalette(); // K or Ctrl+K (key is 'k' either way)
      if (menus[k]) return toggleModal(menus[k]);
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      if (e.repeat) return;
      gameRef.current.keyDown(k);
    };
    const up = (e: KeyboardEvent) => gameRef.current.keyUp(e.key);
    const blur = () => gameRef.current.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, [gameRef, playingRef, toggleModal, toggleUi, togglePalette, paletteOpen]);
}

// The requestAnimationFrame loop: resize the canvas, tick the current game, render it.
import { RefObject, useEffect } from 'react';
import type { Game } from '../game/engine';
import { recordFrame } from './debugHooks';

export function useGameLoop(canvasRef: RefObject<HTMLCanvasElement | null>, gameRef: RefObject<Game>) {
  useEffect(() => {
    const cv = canvasRef.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0, last = performance.now(), frames = 0;
    // Non-visual frame pacing samples (update+render) under ?debug=1 only.
    const dbg = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug');
    const dpr = () => Math.min(2, window.devicePixelRatio || 1);
    const resize = () => { cv.width = Math.floor(cv.clientWidth * dpr()); cv.height = Math.floor(cv.clientHeight * dpr()); };
    resize();
    window.addEventListener('resize', resize);
    const loop = (now: number) => {
      const dt = (now - last) / 1000; last = now;
      const g = gameRef.current;
      g.dpr = dpr();
      if (dbg) {
        const t0 = performance.now();
        g.update(dt);
        g.render(ctx, cv.width, cv.height);
        recordFrame(performance.now() - t0, dt * 1000);
      } else {
        g.update(dt);
        g.render(ctx, cv.width, cv.height);
      }
      if (frames++ === 0) {
        (window as Window & { __APP_READY__?: boolean }).__APP_READY__ = true;
        window.dispatchEvent(new CustomEvent('app-ready'));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, [canvasRef, gameRef]);
}

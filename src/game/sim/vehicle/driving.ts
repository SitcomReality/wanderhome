// Driving: engine power, throttle, autopilot target selection, movement, exhaust & stuck recovery.
import type { Game } from '../../engine';
import { angDiff } from '../../core/math';
import { RES_INFO, TERRAIN_INFO } from '../../../content/index';
import { hash2 } from '../../world/noise';
import { ResNode, TILE } from '../../world/world';
import { curious } from '../exploration';
import { TRADE_RETRY_SECONDS, clearHoldBlock, foragePriority, holdBlock, holdInfo, noteHoldBlocked, setNoReachableTown } from './plan';
import { PARK_SECONDS, WAYPOINT_PARK_SECONDS, park, updatePark } from './rest';
import { inTownSafeZone } from '../towns';
import { chooseAngle, giveUp, hasSellable, lineClear, navSteer, pickTradeTown, resetNav } from './navigation';
import { solveNetworks } from './machines';

export function livePower(g: Game, moving: boolean, dt: number) {
  // M5: the machine networks decide traction power, active draws and fuel/heat flow.
  solveNetworks(g, moving, dt);
  return g.power;
}

export function updateVehicle(g: Game, dt: number) {
  const v = g.v;
  updatePark(g);
  // The trade cooldown is game time, not autopilot time: it keeps elapsing while parked,
  // driving manually or on foot, so resuming never inherits a stale wait.
  g.tradeCd = Math.max(0, g.tradeCd - dt);
  v.flash = Math.max(0, v.flash - dt);
  v.invulnT = Math.max(0, v.invulnT - dt);
  v.shieldT = Math.max(0, v.shieldT - dt);
  if (v.disabledT > 0) {
    v.disabledT -= dt;
    v.speed = 0;
    if (Math.random() < dt * 12 * g.pMul) g.part(v.x + (Math.random() - 0.5) * g.hw, v.y + (Math.random() - 0.5) * g.hh, (Math.random() - 0.5) * 6, -12 - Math.random() * 10, 1.6, 3 + Math.random() * 3, Math.random() < 0.5 ? '#555' : '#777', 2, -4, 0.5);
    if (v.disabledT <= 0) { v.hp = g.maxHp * 0.5; v.invulnT = 15; g.addLog('Repairs complete. Back on the road!', '#2ecc71'); }
    livePower(g, false, dt);
    return;
  }
  v.hp = Math.min(g.maxHp, v.hp + g.st.regen * g.buffMul('regen') * dt);

  const avatarOut = !g.av.inside;
  let throttle = 0;
  const cargoFull = g.cargoFree() <= 0;

  if (g.parked) {
    throttle = 0;
  } else if (g.manual && !avatarOut) {
    const k = g.keys;
    if (k.has('w') || k.has('arrowup')) throttle = 1;
    if (k.has('s') || k.has('arrowdown')) throttle = -0.5;
    let turn = 0;
    if (k.has('a') || k.has('arrowleft')) turn -= 1;
    if (k.has('d') || k.has('arrowright')) turn += 1;
    v.angle += turn * 1.9 * dt * (throttle < 0 ? -1 : 1);
    if (g.time - g.lastInput > 25) { g.manual = false; g.addLog('You wandered off. Autopilot resumed.', '#7fd1e8'); }
  } else if (!avatarOut) {
    throttle = 1;
    let target: { x: number; y: number; key: string } | null = null;
    if (g.waypoint) {
      target = { x: g.waypoint.x, y: g.waypoint.y, key: 'wp' };
      if (Math.hypot(g.waypoint.x - v.x, g.waypoint.y - v.y) < 24) {
        const atTown = inTownSafeZone(g, g.waypoint.x, g.waypoint.y);
        g.waypoint = null; target = null;
        park(g, atTown ? PARK_SECONDS : WAYPOINT_PARK_SECONDS, atTown ? 'waypoint-town' : 'waypoint');
        throttle = 0;
      }
    } else {
      const hold = holdInfo(g);
      const sellable = hasSellable(g);
      // A trade run only ever heads somewhere the house can actually sell something: locks,
      // auto-sell ticks and the armed project can change while it is rolling, and a trip with
      // nothing to sell would only repeat "nothing here was unlocked" at the far end.
      if (g.tradeRun && !sellable) {
        g.addLog(`Nothing left to sell at ${g.tradeRun.name}. Trade run cancelled.`, '#ffb347');
        g.tradeRun = null;
        g.tradeCd = Math.max(g.tradeCd, TRADE_RETRY_SECONDS);
        resetNav(g, '');
        clearHoldBlock(g);
        noteHoldBlocked(g, holdBlock(g), true); // the cancellation line already explains this episode
      }
      // Forget a blocked episode once the hold has room again or trade runs are switched off.
      if (!hold.nearFull || !g.settings.returnWhenFull) clearHoldBlock(g);
      if (g.settings.returnWhenFull && !g.tradeRun && hold.nearFull && g.tradeCd <= 0) {
        if (!sellable) {
          // Blocked: nothing aboard can be sold. Wait a few seconds (not a minute), log the
          // reason once per episode, and keep the status live; as soon as auto-sell, a Lock,
          // the project or a manual sale frees something, the next tick (or the UI nudge)
          // departs without waiting for a long cooldown.
          setNoReachableTown(g, false);
          noteHoldBlocked(g, holdBlock(g));
          g.tradeCd = TRADE_RETRY_SECONDS;
        } else {
          // Already in a town: settle here rather than driving off to another one. updateDock
          // handles the sale this tick when tradeRun targets the town we are already docked at.
          const best = g.docked ?? pickTradeTown(g);
          if (best) {
            clearHoldBlock(g);
            g.tradeRun = best;
            g.tradeRunT = 0;
            if (g.docked?.key !== best.key) g.addLog(`Cargo nearly full. Heading to ${best.name} to trade.`, '#ffd166');
          } else {
            // No reachable town: retry quietly instead of departing or spamming the journal.
            setNoReachableTown(g, true);
            noteHoldBlocked(g, holdBlock(g));
            g.tradeCd = TRADE_RETRY_SECONDS;
          }
        }
      }
      if (g.tradeRun) {
        g.tradeRunT += dt;
        if (g.tradeRunT > 240) giveUp(g, 'town:' + g.tradeRun.key);
      }
      if (g.tradeRun) {
        const gate = g.townApproach(g.tradeRun) ?? g.tradeRun;
        target = { x: gate.x, y: gate.y, key: 'town:' + g.tradeRun.key };
      }
      else if (curious(g)) target = g.curTarget;
      else if (g.mode === 'forage' && g.harvs.length && !cargoFull) {
        g.forageT -= dt;
        if (!g.forageTarget || g.forageTarget.hp <= 0 || g.forageT <= 0) {
          g.forageT = 2;
          let best: ResNode | null = null, bs = 1e9;
          for (const n of g.nearNodes) {
            if (n.hp <= 0) continue;
            const bl = g.nodeBlacklist.get(n.key);
            if (bl !== undefined && g.time - bl < 120) continue;
            const d = Math.hypot(n.x - v.x, n.y - v.y);
            if (d > 200 || g.terrMult(n.x, n.y) <= 0) continue;
            const ang = Math.abs(angDiff(Math.atan2(n.y - v.y, n.x - v.x), v.angle));
            const bias = foragePriority(g, n.res);
            if (bias === null) continue;
            let sc = d + ang * 45 + bias;
            for (const h of g.harvs) if (h.def.harvest!.bonus?.includes(n.res)) sc -= 50;
            if (RES_INFO[n.res].tier === 'rare' || RES_INFO[n.res].tier === 'epic') sc -= 60;
            if (sc < bs && lineClear(g, v.x, v.y, n.x, n.y)) { bs = sc; best = n; }
          }
          g.forageTarget = best;
        }
        if (g.forageTarget) target = { x: g.forageTarget.x, y: g.forageTarget.y, key: 'node:' + g.forageTarget.key };
      } else if (g.mode === 'heading') g.wanderA = g.headingAngle;
    }
    if (!g.parked) {
      if (!target && g.mode !== 'heading') g.wanderA += (hash2(Math.floor(g.time * 0.4), 7, g.world.seed) - 0.5) * dt * 0.9;
      g.steerT -= dt;
      if (g.steerT <= 0) {
        g.steerT = 0.16;
        if (target) {
          g.steerAngle = navSteer(g, target.x, target.y, target.key, 0.16);
          const lim = target.key.startsWith('node:') ? 6 : target.key.startsWith('lm:') ? 20 : 50;
          if (g.nav.noProg > lim) giveUp(g, target.key);
        } else { if (g.nav.key) resetNav(g, ''); g.steerAngle = chooseAngle(g, g.wanderA); }
      }
      const diff = angDiff(g.steerAngle, v.angle);
      v.angle += Math.max(-1.5 * dt, Math.min(1.5 * dt, diff));
      if (g.harvs.length && !cargoFull) {
        for (const n of g.nearNodes) if (n.hp > 0 && foragePriority(g, n.res) !== null && Math.hypot(n.x - v.x, n.y - v.y) < 34) { throttle = 0.3; break; }
      }
      if (g.dockPause > 0) { g.dockPause -= dt; throttle = 0; }
    }
  }

  const moving = throttle !== 0;
  livePower(g, moving, dt);
  let target = throttle * g.baseSpeed() * (g.manual ? 1.25 : 1);
  if (avatarOut) target = 0;
  if (g.world.onRoad(v.x, v.y)) target *= 1.2; // country-road cruise bonus
  v.speed += (target - v.speed) * Math.min(1, dt * 2.5);
  const cur = g.terrMult(v.x, v.y);
  const c = Math.cos(v.angle), s = Math.sin(v.angle);
  const dir = v.speed >= 0 ? 1 : -1;
  const nx = v.x + c * v.speed * dt * Math.max(cur, 0.35), ny = v.y + s * v.speed * dt * Math.max(cur, 0.35);
  const fx = nx + c * g.hw * dir, fy = ny + s * g.hw * dir;
  if (cur <= 0 || (g.terrMult(nx, ny) > 0 && g.terrMult(fx, fy) > 0)) {
    g.stats.distance += Math.hypot(nx - v.x, ny - v.y) / TILE;
    v.x = nx; v.y = ny;
  } else v.speed *= 0.4;
  g.speedNow = Math.abs(v.speed) * Math.max(cur, 0.35);

  if (g.speedNow > 3) {
    for (const p of smokers(g)) {
      if (Math.random() < dt * 8 * g.pMul) {
        const w = g.toWorld(p.x - 3, p.y);
        g.part(w.x, w.y, -c * 8 + (Math.random() - 0.5) * 6, -s * 8 - 6, 1.1, 2 + Math.random() * 2, p.color, 2, -3, 0.6);
      }
    }
    if (Math.random() < dt * 10 * g.pMul && g.loco !== 'hover') {
      const col = TERRAIN_INFO[g.world.terrainAt(v.x, v.y)].color;
      const back = g.toWorld(-g.hw - 2, (Math.random() - 0.5) * g.hh * 2);
      g.part(back.x, back.y, -c * 10 + (Math.random() - 0.5) * 8, -s * 10 + (Math.random() - 0.5) * 8, 0.7, 1.5 + Math.random() * 2,
        `rgba(${col[0] * 0.8 | 0},${col[1] * 0.8 | 0},${col[2] * 0.8 | 0},0.7)`, 2, 0, 2);
    }
  }

  g.stuckCheckT += dt;
  if (g.stuckCheckT > 3) {
    const moved = Math.hypot(v.x - g.lastPos.x, v.y - g.lastPos.y);
    if (!avatarOut && !g.manual && !g.parked && g.dockPause <= 0 && moved < 6) {
      g.stuckT += g.stuckCheckT;
      g.wanderA = v.angle + Math.PI * (0.6 + Math.random() * 0.8);
      g.forageTarget = null;
      g.steerAngle = g.wanderA;
      g.nav.side = -g.nav.side; g.nav.follow = false;
      if (g.stuckT > 12) {
        if (g.waypoint) giveUp(g, 'wp');
        else if (g.tradeRun) giveUp(g, 'town:' + g.tradeRun.key);
        g.stuckT = 0;
      }
    } else g.stuckT = 0;
    g.lastPos = { x: v.x, y: v.y };
    g.stuckCheckT = 0;
  }
}

export function smokers(g: Game) {
  const out: { x: number; y: number; color: string }[] = [];
  for (const e of g.st.cells.values()) {
    const id = e.def.id;
    const p = g.cellLocal(e.idx);
    if (id === 'combust' || id === 'brimstone') out.push({ ...p, color: 'rgba(60,60,60,0.55)' });
    else if (id === 'steam' || id === 'smelter' || id === 'kiln') out.push({ ...p, color: 'rgba(235,235,235,0.6)' });
    else if (id === 'distill') out.push({ ...p, color: 'rgba(120,220,180,0.5)' });
    else if (id === 'frost') out.push({ ...p, color: 'rgba(220,245,255,0.6)' });
  }
  return out;
}

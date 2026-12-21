// Draws one frame of the world: terrain, objects, critters, the house, lighting, particles and popups.
import type { Game } from '../engine';
import type { Mob } from '../core/types';
import { CELL, TAU } from '../core/constants';
import { EDGE, NODE, RES_INFO } from '../../content/index';
import { drawAvatar } from '../art/vehicle/avatarArt';
import { drawMob } from '../art/world/mobArt';
import { drawShadow } from '../art/primitives';
import { drawTownGround, townPartList, houseLitParts } from '../art/world/townArt';
import { drawResident } from '../art/world/residentArt';
import { drawCat } from '../art/world/catArt';
import { drawLandmark } from '../art/world/landmarkArt';
import { drawSkyFx } from '../art/vehicle/houseArt';
import { setSpriteDeviceScale } from '../art/spriteCache';
import { SCALE, skyState, type SkyState } from '../art/palette';
import { syncLightingLayers, collectLights, applyAmbientMultiply, drawLightPools, beamSurface, drawEmissiveCores, recordLightingTiming } from './lighting';
import { drawShadowPass } from './shadows';
import { drawHeadlightBeams } from './headlights';
import { roofClosedAmount } from './vehicleRender';
import { shellFxAnchors, shellOpeningFrame } from '../art/vehicle/shellArt';
import { drawNode } from '../art/world/nodeArt';
import { townSafeRadius } from '../sim/towns';
import { CHUNK_PX, type ResNode } from '../world/world';

interface OccluderBounds { x0: number; y0: number; x1: number; y1: number; baseY: number }
interface SortItem { y: number; draw: () => void; fade?: OccluderBounds }

/** Tall node art's screen-space rect, for the occluder fade. Uses the same extents as
 *  nodeArt's cached boxes; low/ground-cover shapes have no fade bounds. */
export function nodeFadeBounds(n: ResNode): OccluderBounds | null {
  const s = n.size, x = n.x, y = n.y;
  switch (NODE[n.kind]?.shape) {
    case 'tree': return { x0: x - 16 * s, y0: y - 34 * s, x1: x + 16 * s, y1: y + 1, baseY: y };
    case 'bigtree': return { x0: x - 24 * s, y0: y - 56 * s, x1: x + 24 * s, y1: y + 1, baseY: y };
    case 'pine': return { x0: x - 12 * s, y0: y - 34 * s, x1: x + 12 * s, y1: y + 1, baseY: y };
    case 'dead': return { x0: x - 12 * s, y0: y - 28 * s, x1: x + 10 * s, y1: y + 1, baseY: y };
    case 'palm': return { x0: x - 16 * s, y0: y - 34 * s, x1: x + 16 * s, y1: y + 1, baseY: y };
    case 'cactus': return { x0: x - 5.5 * s, y0: y - 12 * s, x1: x + 5.5 * s, y1: y + 1, baseY: y };
    case 'ruin': return { x0: x - 6 * s, y0: y - 6.5 * s, x1: x + 6 * s, y1: y + 1, baseY: y };
    default: return null;
  }
}

export function render(g: Game, ctx: CanvasRenderingContext2D, W: number, H: number) {
  const z = g.cam.zoom * g.dpr;
  // Cached art and offscreen lighting layers are sized to the current backing store/zoom.
  setSpriteDeviceScale(z);
  syncLightingLayers(W, H);
  const sh = g.shakeAmt * g.settings.shake;
  const ox = (Math.random() - 0.5) * sh * 2, oy = (Math.random() - 0.5) * sh * 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#1b2433';
  ctx.fillRect(0, 0, W, H);
  const camX = Math.round(g.cam.x * z) / z, camY = Math.round(g.cam.y * z) / z;
  ctx.setTransform(z, 0, 0, z, Math.round(W / 2 - camX * z + ox), Math.round(H / 2 - camY * z + oy));
  const vw = W / z, vh = H / z;
  g.view = { w: vw, h: vh };
  const x0 = camX - vw / 2 - 20, y0 = camY - vh / 2 - 20, x1 = camX + vw / 2 + 20, y1 = camY + vh / 2 + 20;

  const cx0 = Math.floor(x0 / CHUNK_PX), cy0 = Math.floor(y0 / CHUNK_PX), cx1 = Math.floor(x1 / CHUNK_PX), cy1 = Math.floor(y1 / CHUNK_PX);
  // Edge-to-edge, exactly CHUNK_PX: the old +0.5 overlap smeared content across chunk borders.
  // Supported zoom steps (1.5–5) plus device-pixel-rounded camera translation keep chunk
  // edges aligned; test/visual-baselines.mjs probes the seams at DPR 1 and 2.
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    const ch = g.world.getChunk(cx, cy);
    ctx.drawImage(ch.canvas, cx * CHUNK_PX, cy * CHUNK_PX);
  }
  const t = g.time;
  const sky = skyState(g.time);

  const tgt = g.waypoint ?? (g.tradeRun ? { x: g.tradeRun.x, y: g.tradeRun.y } : null);

  // Ground layer: town fields/roads/plaza/market/green and low ground furniture.
  // While the plans are in hand, collect the props that join the common Y-sort.
  const sorted: SortItem[] = [];
  const rings: { x: number; y: number; r: number; near: boolean; danger: boolean }[] = [];
  for (const town of g.nearTowns) {
    const plan = g.settlementPlan(town);
    const reach = plan.radius + 70;
    if (town.x + reach < x0 || town.x - reach > x1 || town.y + reach < y0 || town.y - reach > y1) continue;
    const safe = townSafeRadius(town);
    const near = Math.hypot(town.x - g.v.x, town.y - g.v.y) < safe;
    const danger = g.mobs.some((m) => Math.hypot(m.x - town.x, m.y - town.y) < safe + 20);
    rings.push({ x: town.x, y: town.y, r: safe, near, danger });
    const docked = g.docked?.key === town.key;
    const wealth = g.townWealth[town.key] ?? 0;
    const celebrating = (g.celebration[town.key] ?? 0) > g.time;
    drawTownGround(ctx, town, t, docked, plan, wealth, celebrating);
    for (const part of townPartList(ctx, town, t, docked, plan, wealth, celebrating)) {
      sorted.push({ y: part.y, draw: part.draw, fade: part.occlude ? part.bounds : undefined });
    }
  }

  // Collect visible nodes once; the shadow pass, the Y-sort and the light list all
  // read this same source.
  g.viewNodes.length = 0;
  g.world.nodesInRect(x0, y0, x1, y1 + 24, t, g.viewNodes);

  // Ground shadow layer: cloud shadows, then cast sun/moon shadows, sit under every
  // body and over all town ground. Cast shadows run before the Y-sorted body pass so
  // bodies sort and fade on top of them (rendering-spec §4, §5).
  const cloudsStart = performance.now();
  if (g.settings.clouds) drawCloudLayer(ctx, g, sky, z, W, H, camX, camY, ox, oy);
  const cloudsMs = performance.now() - cloudsStart;
  drawShadowPass(g, ctx, sky, x0, y0, x1, y1);

  // Town safety rings and the waypoint marker are world-space overlays below bodies.
  for (const ring of rings) {
    ctx.save();
    ctx.setLineDash([4, 7]);
    ctx.strokeStyle = ring.danger ? 'rgba(255,209,102,0.32)' : `rgba(127,209,232,${ring.near ? 0.22 : 0.1})`;
    ctx.lineWidth = ring.danger ? 1.2 : 0.7;
    ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  if (tgt) {
    const p = 0.5 + 0.5 * Math.sin(t * 5);
    ctx.strokeStyle = g.waypoint ? `rgba(127,209,232,${0.5 + p * 0.5})` : `rgba(255,209,102,${0.5 + p * 0.5})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(tgt.x, tgt.y, 6 + p * 3, 0, TAU); ctx.stroke();
    ctx.setLineDash([3, 3]); ctx.globalAlpha = 0.35;
    ctx.beginPath(); ctx.moveTo(g.v.x, g.v.y); ctx.lineTo(tgt.x, tgt.y); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }

  // One Y-sorted body pass for the world: nodes, town props, landmarks, residents,
  // cats and ground mobs. Lower y is behind. The house is drawn after this pass, on
  // top of every world object (see below); the outside player still sorts against it.
  for (const n of g.viewNodes) {
    sorted.push({ y: n.y, draw: () => drawNode(ctx, n, t), fade: nodeFadeBounds(n) ?? undefined });
  }
  for (const lm of g.nearLandmarks) {
    if (lm.x > x0 - 60 && lm.x < x1 + 60 && lm.y > y0 - 60 && lm.y < y1 + 80) {
      sorted.push({ y: lm.y, draw: () => drawLandmark(ctx, lm, t, !!g.visited[lm.key]) });
    }
  }
  for (const r of g.residents) {
    if (r.x < x0 || r.x > x1 || r.y < y0 || r.y > y1) continue;
    sorted.push({ y: r.y + 2, draw: () => drawResident(ctx, r, t) });
  }
  for (const c of Object.values(g.townCats)) {
    if (c.x > x0 && c.x < x1 && c.y > y0 && c.y < y1) sorted.push({ y: c.y + 2, draw: () => drawCat(ctx, c, t) });
  }

  const drawMobBody = (m: Mob) => {
    drawMob(ctx, m.def, m.x, m.y, t, m.facing, m.flash > 0, m.slowT > 0, m.burnT > 0 ? m.burnKind : false);
    if (m.hp < m.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(m.x - 6, m.y - m.def.r - 6, 12, 1.6);
      ctx.fillStyle = '#ff5c5c'; ctx.fillRect(m.x - 6, m.y - m.def.r - 6, (12 * Math.max(0, m.hp)) / m.maxHp, 1.6);
    }
  };
  for (const m of g.mobs) {
    if (m.def.flying) continue;
    if (m.x < x0 || m.x > x1 || m.y < y0 || m.y > y1) continue;
    sorted.push({ y: m.y + 2, draw: () => drawMobBody(m) });
  }

  // The outside player is not part of the world-body pass: they sort against the house
  // only (behind it when north of it, in front when south of it), so a person can never
  // leave the house hidden or draw the house over themselves.
  const a = g.av;
  const drawAvatarBody = () => {
    drawAvatar(ctx, a.x, a.y, a.facing, a.walk, a.flash > 0, SCALE.adultHeight / 10, false, t);
    if (a.hp < a.maxHp) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(a.x - 4, a.y - 11.5, 8, 1.2); ctx.fillStyle = '#2ecc71'; ctx.fillRect(a.x - 4, a.y - 11.5, (8 * a.hp) / a.maxHp, 1.2); }
    if (a.returning) { ctx.fillStyle = '#fff'; ctx.font = '5px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('💤', a.x + 4, a.y - 11 - Math.sin(t * 3) * 1.5); }
  };

  // Harpoon ropes sit under the sorted bodies, as before.
  for (const p of g.projectiles) if (p.kind === 'harpoon') { ctx.strokeStyle = 'rgba(220,200,160,0.8)'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(g.v.x, g.v.y); ctx.lineTo(p.x, p.y); ctx.stroke(); }

  // Occluder fade: only the outside player can still be hidden by a tall canopy/roof in
  // front of them, so that is the only remaining fade target. The house itself is drawn
  // above every world object below and never fades or gets covered.
  const focus = g.av.inside ? null : { x0: g.av.x - 7, y0: g.av.y - 11, x1: g.av.x + 7, y1: g.av.y + 4, baseY: g.av.y };
  const focusArea = focus ? Math.max(1, (focus.x1 - focus.x0) * (focus.y1 - focus.y0)) : 1;
  const fadeFor = (bounds: OccluderBounds | undefined): number => {
    if (!focus || !bounds || bounds.baseY <= focus.baseY) return 1;
    const ix = Math.max(0, Math.min(focus.x1, bounds.x1) - Math.max(focus.x0, bounds.x0));
    const iy = Math.max(0, Math.min(focus.y1, bounds.y1) - Math.max(focus.y0, bounds.y0));
    return (ix * iy) / focusArea > 0.5 ? 0.4 : 1;
  };
  sorted.sort((a, b) => a.y - b.y);
  for (const s of sorted) {
    const fade = fadeFor(s.fade);
    if (fade < 1) {
      ctx.save(); ctx.globalAlpha = fade; s.draw(); ctx.restore();
    } else {
      s.draw();
    }
  }

  // The house is always drawn after the world-body pass, over every tree, rock, web,
  // building, resident and ground critter: with this art style, letting world objects
  // Y-sort over the roof read as things sliding over the vehicle, not as depth. Its
  // internal parts still Y-sort locally (drawVehicleLocal). The outside player is the
  // one exception: they sort against the house by base Y so someone standing in front
  // of the home is visible in front of it, and someone behind it stays behind it.
  const drawHouse = () => {
    drawShadow(ctx, g.v.x + 2, g.v.y + 3, g.hw + 5, g.hh + 4);
    ctx.save(); ctx.translate(g.v.x, g.v.y); ctx.rotate(g.v.angle);
    g.drawVehicleLocal(ctx, t);
    ctx.restore();
  };
  const avatarInFront = !g.av.inside && g.av.y + 2 > g.v.y;
  if (!g.av.inside && !avatarInFront) drawAvatarBody();
  drawHouse();
  if (avatarInFront) drawAvatarBody();

  // Pickups remain a small accent pass (they should stay legible and glowing).
  for (const p of g.pickups) {
    const bob = Math.sin(t * 6 + p.x) * 1;
    if (p.kind === 'coins') {
      ctx.fillStyle = '#b8860b'; ctx.beginPath(); ctx.arc(p.x, p.y + bob, 2.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(p.x - 0.3, p.y + bob - 0.3, 2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff6c8'; ctx.fillRect(p.x - 1, p.y + bob - 1.4, 0.8, 0.8);
    } else {
      const tier = RES_INFO[p.kind].tier;
      if (tier === 'rare' || tier === 'epic') { ctx.fillStyle = tier === 'epic' ? 'rgba(240,160,255,0.35)' : 'rgba(124,184,255,0.3)'; ctx.beginPath(); ctx.arc(p.x, p.y + bob, 5, 0, TAU); ctx.fill(); }
      ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(p.x - 2, p.y + bob - 2, 4.4, 4.4);
      ctx.fillStyle = RES_INFO[p.kind].color; ctx.fillRect(p.x - 2.2, p.y + bob - 2.2, 4, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(p.x - 2.2, p.y + bob - 2.2, 1.5, 1);
    }
  }

  // Flying mobs follow the body pass; projectiles/effects come after lighting.
  for (const m of g.mobs) {
    if (!m.def.flying) continue;
    if (m.x < x0 || m.x > x1 || m.y < y0 || m.y > y1) continue;
    drawMobBody(m);
  }

  // Lighting (rendering-spec §4 step 5): multiply the world by the visual ambient
  // palette, then add the bounded cached glow pools from the same light list. Ambient is
  // a uniform palette colour, so a flat multiply is exact; the combined textured
  // lightmap multiply measured over the DPR 2 budget, while this path keeps the same
  // light model and comfortably fits it. Noon with no lights skips both. Gameplay
  // daylight() is untouched — the visual sky model drives all lighting.
  const collectStart = performance.now();
  const lights = collectLights(g, sky, x0, y0, x1, y1);
  const collectMs = performance.now() - collectStart;
  const needsLighting = sky.daylightVisual < 0.995 || lights.length > 0;
  let ambientMs = 0, poolsMs = 0;
  if (needsLighting) {
    const ambientStart = performance.now();
    applyAmbientMultiply(ctx, sky, W, H);
    const poolsStart = performance.now();
    ambientMs = poolsStart - ambientStart;
    drawLightPools(ctx, lights, z, W, H, camX, camY, ox, oy);
    poolsMs = performance.now() - poolsStart;
  }
  // Headlights: additive cones on the reusable low-res beam mask, composited only
  // over their screen-space bounding box. Parked/noon states skip the pass.
  let beamsMs = 0;
  if (sky.emissionStrength > 0.05) {
    const beamStart = performance.now();
    const beam = beamSurface();
    if (beam) drawHeadlightBeams(g, ctx, sky, beam, z, W, H, camX, camY, ox, oy);
    beamsMs = performance.now() - beamStart;
  }
  const emissiveStart = performance.now();
  drawEmissiveCores(ctx, lights, z, W, H, camX, camY, ox, oy);
  const emissiveMs = performance.now() - emissiveStart;

  // Lit panes stay bright through golden hour and night, dark by day: house windows
  // reuse drawHouse's exact glass rects, and the vehicle's visible window/door warmth
  // shows in the roof-on world view (the cutaway pass has its own interior lighting).
  let windowsMs = 0;
  if (sky.emissionStrength > 0.05) {
    const winStart = performance.now();
    drawHouseWindowCores(ctx, g, sky, z, W, H, camX, camY, ox, oy, x0, y0, x1, y1);
    drawVehicleWindowCores(ctx, g, sky, z, W, H, camX, camY, ox, oy);
    drawVehicleRoofGlow(ctx, g, sky, z, W, H, camX, camY, ox, oy);
    windowsMs = performance.now() - winStart;
  }
  recordLightingTiming(cloudsMs, collectMs, ambientMs, poolsMs, beamsMs, emissiveMs, windowsMs);

  for (const b of g.beams) {
    ctx.strokeStyle = b.color; ctx.globalAlpha = Math.min(1, b.life * 10); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(b.x2 - 1, b.y2 - 1, 2, 2);
  }
  ctx.globalAlpha = 1;

  for (const p of g.projectiles) {
    if (p.kind === 'bullet') { ctx.strokeStyle = p.color ?? '#fff6a0'; ctx.lineWidth = p.town ? 1.3 : 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02); ctx.stroke(); }
    else if (p.kind === 'pebble') { ctx.fillStyle = '#ddd'; ctx.fillRect(p.x - 0.8, p.y - 0.8, 1.6, 1.6); }
    else if (p.kind === 'bubble') {
      ctx.strokeStyle = 'rgba(200,245,255,0.9)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(180,230,255,0.25)'; ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(p.x - 1.5, p.y - 1.5, 1, 1);
    } else if (p.kind === 'stone') {
      const k = Math.min(1, p.t! / p.T!), h = Math.sin(k * Math.PI) * (12 + p.T! * 18);
      drawShadow(ctx, p.x, p.y, 2.5, 1.2);
      ctx.fillStyle = '#8a929a'; ctx.beginPath(); ctx.arc(p.x, p.y - h, 2.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#b5bcc3'; ctx.fillRect(p.x - 1.2, p.y - h - 1.4, 1.2, 1);
    } else if (p.kind === 'frost') {
      ctx.fillStyle = p.color ?? '#e8f6ff'; ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, TAU); ctx.fill(); ctx.strokeStyle = '#7fc8f0'; ctx.lineWidth = 0.5; ctx.stroke();
    } else if (p.kind === 'harpoon') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx));
      ctx.fillStyle = '#cfd8dc'; ctx.fillRect(-4, -0.4, 4, 0.8); ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(0, -1.4); ctx.lineTo(0, 1.4); ctx.fill();
      ctx.restore();
    } else {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx));
      ctx.fillStyle = '#ddd'; ctx.fillRect(-3, -1, 6, 2); ctx.fillStyle = '#e74c3c'; ctx.fillRect(2, -1, 2, 2);
      ctx.restore();
    }
  }

  for (const p of g.particles) {
    const k = p.life / p.max;
    switch (p.kind) {
      case 0: ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, k * 2); ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); break;
      case 1: ctx.fillStyle = p.color; ctx.globalAlpha = k; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + k * 0.5), 0, TAU); ctx.fill(); break;
      case 2: ctx.fillStyle = p.color; ctx.globalAlpha = k * 0.8; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - k), 0, TAU); ctx.fill(); break;
      case 3: ctx.strokeStyle = p.color; ctx.globalAlpha = k; ctx.lineWidth = 1.5 * k + 0.3; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - k) + 1, 0, TAU); ctx.stroke(); break;
      case 4: ctx.fillStyle = p.color; ctx.globalAlpha = k; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); ctx.fillStyle = '#fff'; ctx.fillRect(p.x - 0.3, p.y - 0.3, 0.6, 0.6); break;
      case 5:
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = k > 0.6 ? '#fff3c4' : p.color; ctx.globalAlpha = k;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.4 + (1 - k) * 0.9), 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        break;
      case 6: {
        const fl = Math.abs(Math.sin(p.life * 6 + p.x));
        ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, k * 3);
        ctx.fillRect(p.x - p.size / 2, p.y - p.size * 0.25 * fl, p.size, Math.max(0.3, p.size * 0.5 * fl));
        break;
      }
      case 7:
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, k * 3) * (0.5 + 0.5 * Math.sin(p.life * 5 + p.x));
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.4 + (1 - k) * 0.9), 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        break;
    }
  }
  ctx.globalAlpha = 1;

  for (const b of g.bolts) {
    ctx.globalCompositeOperation = 'lighter';
    for (const [w, c] of [[3, 'rgba(100,180,255,0.4)'], [1.2, '#e8f6ff']] as [number, string][]) {
      ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(b.pts[0], b.pts[1]);
      for (let i = 2; i < b.pts.length; i += 2) ctx.lineTo(b.pts[i], b.pts[i + 1]);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawSkyFx(ctx, g, W, H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const p of g.popups) {
    const sx = (p.x - camX) * z + W / 2, sy = (p.y - camY) * z + H / 2;
    const age = p.max - p.life;
    const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.6 : age < 0.25 ? 1.2 - ((age - 0.12) / 0.13) * 0.2 : 1;
    const size = (p.big ? 22 : p.key ? 15 : 12) * pop * g.dpr;
    ctx.globalAlpha = Math.min(1, p.life * 2.5);
    ctx.font = `900 ${size}px ui-rounded, system-ui, sans-serif`;
    ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(20,16,30,0.85)';
    ctx.strokeText(p.text, sx, sy); ctx.fillStyle = p.color; ctx.fillText(p.text, sx, sy);
  }
  ctx.globalAlpha = 1;

  if (tgt) {
    const sx = (tgt.x - camX) * z + W / 2, sy = (tgt.y - camY) * z + H / 2;
    if (sx < 0 || sy < 0 || sx > W || sy > H) {
      const ang = Math.atan2(sy - H / 2, sx - W / 2);
      const ex = W / 2 + Math.cos(ang) * (Math.min(W, H) / 2 - 40), ey = H / 2 + Math.sin(ang) * (Math.min(W, H) / 2 - 40);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(ang);
      ctx.fillStyle = g.waypoint ? '#7fd1e8' : '#ffd166';
      ctx.beginPath(); ctx.moveTo(14 * g.dpr, 0); ctx.lineTo(-6 * g.dpr, -8 * g.dpr); ctx.lineTo(-6 * g.dpr, 8 * g.dpr); ctx.fill();
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------- cloud layer (§6.3)
//
// Ground-level soft cloud shadows: each cloud's puffs were baked once into a cached
// offscreen canvas (sim/effects.ts), so this pass only stamps the shape with the sky's
// shadow colour and alpha — no stacked circles and nothing painted over the bodies.
// Cloud shadows sit in the ground layer beneath every body; the lighting composite
// passes over them afterwards. (A faint high haze remains optional polish, not drawn here.)
function drawCloudLayer(
  ctx: CanvasRenderingContext2D, g: Game, sky: SkyState,
  z: number, W: number, H: number, camX: number, camY: number, ox: number, oy: number,
): void {
  // Fallback ladder §8.2: on a 2x backing store, ground cloud stamps are the first
  // nonessential polish to drop before shadows/headlights; they still draw at DPR 1.
  if (g.dpr > 1) return;
  const shadowAlpha = Math.min(0.35, sky.shadowAlpha * 0.85);
  const sx = (wx: number) => (wx - camX) * z + W / 2 + ox;
  const sy = (wy: number) => (wy - camY) * z + H / 2 + oy;
  for (const c of g.clouds) {
    const cv = c.canvas; if (!cv) continue;
    const cx = sx(c.x + 24), cy = sy(c.y + 10); // slightly ahead of downwind motion
    // Ground shadows read softer and smaller than the high cloud silhouette; 0.8 also
    // keeps the large DPR-2 shadow stamps inside the frame budget.
    const w = cv.width * z * 0.8, h = cv.height * z * 0.8;
    if (cx + w / 2 < 0 || cx - w / 2 > W || cy + h / 2 < 0 || cy - h / 2 > H) continue;
    const x = cx - w / 2, y = cy - h / 2;
    // Tint on a reusable scratch layer; never run source-in on the scene context.
    const tinted = tintCloud(cv, sky.shadowColor);
    if (!tinted) continue;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Soft cloud shadows are large; nearest-neighbour keeps the DPR-2 pass cheap.
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = shadowAlpha;
    ctx.drawImage(tinted, 0, 0, cv.width, cv.height, x, y, w, h);
    ctx.restore();
  }
}

// One reusable scratch canvas for cloud tinting. The cloud shape is baked once in
// sim/effects.ts; this only recolours it for the current sky. Never allocate per frame.
let cloudTintCanvas: HTMLCanvasElement | null = null;
let cloudTintCtx: CanvasRenderingContext2D | null = null;
function tintCloud(cv: HTMLCanvasElement, color: string): HTMLCanvasElement | null {
  if (!cloudTintCanvas) {
    cloudTintCanvas = document.createElement('canvas');
    cloudTintCtx = cloudTintCanvas.getContext('2d');
  }
  if (!cloudTintCtx) return null;
  if (cloudTintCanvas.width < cv.width || cloudTintCanvas.height < cv.height) {
    cloudTintCanvas.width = Math.max(cloudTintCanvas.width, cv.width);
    cloudTintCanvas.height = Math.max(cloudTintCanvas.height, cv.height);
  }
  cloudTintCtx.setTransform(1, 0, 0, 1, 0, 0);
  cloudTintCtx.globalCompositeOperation = 'source-over';
  cloudTintCtx.globalAlpha = 1;
  cloudTintCtx.clearRect(0, 0, cloudTintCanvas.width, cloudTintCanvas.height);
  cloudTintCtx.drawImage(cv, 0, 0);
  cloudTintCtx.globalCompositeOperation = 'source-in';
  cloudTintCtx.fillStyle = color;
  cloudTintCtx.fillRect(0, 0, cv.width, cv.height);
  cloudTintCtx.globalCompositeOperation = 'source-over';
  return cloudTintCanvas;
}

// ---------------------------------------------------------------- emissive window cores
//
// Lit panes and door glow drawn after the multiply so they stay bright at dusk and night
// and fade to nothing by day. Reuses houseLitParts so panes land exactly on the glass
// drawHouse paints — nothing glows on a non-emissive surface.
function drawHouseWindowCores(
  ctx: CanvasRenderingContext2D, g: Game, sky: SkyState,
  z: number, W: number, H: number, camX: number, camY: number, ox: number, oy: number,
  x0: number, y0: number, x1: number, y1: number,
): void {
  const strength = sky.emissionStrength;
  const alpha = Math.min(1, strength * 0.75 + 0.1);
  const coreAlpha = alpha * 0.35;
  const doorAlpha = alpha * 0.5;
  const sx = (wx: number) => (wx - camX) * z + W / 2 + ox;
  const sy = (wy: number) => (wy - camY) * z + H / 2 + oy;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalCompositeOperation = 'lighter';
  for (const town of g.nearTowns) {
    const plan = g.settlementPlan(town);
    const reach = plan.radius + 70;
    if (town.x + reach < x0 || town.x - reach > x1 || town.y + reach < y0 || town.y - reach > y1) continue;
    for (const h of plan.houses) {
      const lit = houseLitParts(h, town);
      if (lit.cx + lit.r < x0 || lit.cx - lit.r > x1 || lit.cy + lit.r < y0 || lit.cy - lit.r > y1) continue;
      ctx.fillStyle = '#ffd166'; ctx.globalAlpha = alpha;
      for (const win of lit.windows) ctx.fillRect(sx(win.x), sy(win.y), win.w * z, win.h * z);
      ctx.fillStyle = '#fff3d6'; ctx.globalAlpha = coreAlpha;
      for (const win of lit.windows) {
        const bw = win.w * z * 0.5, bh = win.h * z * 0.5;
        ctx.fillRect(sx(win.x) + (win.w * z - bw) / 2, sy(win.y) + (win.h * z - bh) / 2, bw, bh);
      }
      ctx.fillStyle = '#ffe9a8'; ctx.globalAlpha = doorAlpha;
      ctx.fillRect(sx(lit.door.x), sy(lit.door.y), lit.door.w * z, lit.door.h * z);
    }
  }
  ctx.restore();
}

// The vehicle's visible window and door warmth in the roof-on world view. Openings sit on
// the hull edge when the roof is open/cutaway and on the roof edge (the shell's porch and
// dormer art) when it is closed; the same positions feed collectLights' spill pools.
// Cores stay close to the real opening size so they read as lit panes, not white blobs.
function drawVehicleWindowCores(
  ctx: CanvasRenderingContext2D, g: Game, sky: SkyState,
  z: number, W: number, H: number, camX: number, camY: number, ox: number, oy: number,
): void {
  const strength = sky.emissionStrength;
  const alpha = Math.min(1, strength * 0.8 + 0.12);
  const closed = roofClosedAmount() > 0.5;
  const sx = (wx: number) => (wx - camX) * z + W / 2 + ox;
  const sy = (wy: number) => (wy - camY) * z + H / 2 + oy;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalCompositeOperation = 'lighter';
  for (const e of g.edgeLayer) {
    const def = EDGE[e.id];
    if (!def || (def.kind !== 'door' && def.kind !== 'window')) continue;
    let lx: number, ly: number;
    if (closed) {
      const f = shellOpeningFrame(g, e.side, e);
      lx = f.x; ly = f.y;
    } else {
      const p = g.cellLocal(e.cell);
      const half = CELL / 2;
      lx = p.x + (e.side === 'e' ? half : e.side === 'w' ? -half : 0);
      ly = p.y + (e.side === 's' ? half : e.side === 'n' ? -half : 0);
    }
    const w = g.toWorld(lx, ly);
    const cx = sx(w.x), cy = sy(w.y);
    const nx = e.side === 'e' ? 1 : e.side === 'w' ? -1 : 0;
    const ny = e.side === 's' ? 1 : e.side === 'n' ? -1 : 0;
    if (def.kind === 'window') {
      const h = SCALE.windowSize * z * 0.58;
      ctx.fillStyle = '#ffe9a8'; ctx.globalAlpha = alpha * 0.24;
      ctx.beginPath(); ctx.ellipse(cx, cy, h * 1.45, h * 1.45, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffe9a8'; ctx.globalAlpha = alpha * 0.5;
      ctx.fillRect(cx - h * 0.66, cy - h * 0.66, h * 1.32, h * 1.32);
      ctx.fillStyle = '#fff3d6'; ctx.globalAlpha = alpha * 0.78;
      ctx.fillRect(cx - h * 0.36, cy - h * 0.36, h * 0.72, h * 0.72);
    } else {
      const h = SCALE.doorWidth * z * 0.56;
      ctx.fillStyle = '#ffd166'; ctx.globalAlpha = alpha * 0.3;
      ctx.beginPath(); ctx.ellipse(cx, cy, h * 1.45, h * 1.25, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd166'; ctx.globalAlpha = alpha * 0.54;
      ctx.fillRect(cx - h * 0.58, cy - h * 0.58, h * 1.16, h * 1.16);
      ctx.fillStyle = '#fff0c0'; ctx.globalAlpha = alpha * 0.64;
      ctx.fillRect(cx - h * 0.29, cy - h * 0.29, h * 0.58, h * 0.58);
      // Ground spill: a soft fan just outside the threshold, elongated along the wall.
      const out = closed ? 3.0 : 4.2;
      const gp = g.toWorld(lx + nx * out, ly + ny * out);
      const px = sx(gp.x), py = sy(gp.y);
      const rot = g.v.angle + (nx !== 0 ? Math.PI / 2 : 0);
      ctx.globalAlpha = alpha * 0.14;
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.ellipse(px, py, h * 1.45, h * 0.82, rot, 0, TAU); ctx.fill();
      ctx.globalAlpha = alpha * 0.08;
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.ellipse(px, py, h * 2.1, h * 1.15, rot, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}

// Post-lighting roof character: the skylight and front gable pane glow over the shingles
// at night, and warm chimney puffs drift up-screen in world space (not rotated with the
// hull). Only active while the roof is actually closed; the cutaway has its own interior
// lighting. Compositional only — no gameplay state is read beyond the visual sky clock.
function drawVehicleRoofGlow(
  ctx: CanvasRenderingContext2D, g: Game, sky: SkyState,
  z: number, W: number, H: number, camX: number, camY: number, ox: number, oy: number,
): void {
  if (roofClosedAmount() <= 0.35) return;
  const strength = sky.emissionStrength;
  if (strength <= 0.05) return;
  const { roof, box } = shellFxAnchors(g);
  const t = g.time;
  const sx = (wx: number) => (wx - camX) * z + W / 2 + ox;
  const sy = (wy: number) => (wy - camY) * z + H / 2 + oy;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalCompositeOperation = 'lighter';

  // Soft warm wash over the roof itself so the shingles, ridge and details still read
  // under the night ambient instead of collapsing to a black lid.
  {
    const centre = g.toWorld((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2);
    const ccx = sx(centre.x), ccy = sy(centre.y);
    const rx = ((box.x1 - box.x0) / 2) * z, ry = ((box.y1 - box.y0) / 2) * z;
    ctx.save(); ctx.translate(ccx, ccy); ctx.rotate(g.v.angle);
    ctx.fillStyle = '#ffbf78'; ctx.globalAlpha = 0.05 * strength;
    ctx.beginPath(); ctx.ellipse(0, 0, rx * 0.92, ry * 0.86, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffe0a8'; ctx.globalAlpha = 0.03 * strength;
    ctx.beginPath(); ctx.ellipse(0, 0, rx * 0.62, ry * 0.56, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // Skylight panes: warm rounded panes + a soft halo over the shingles.
  for (const s of roof.skylights) {
    const w = g.toWorld(s.x, s.y);
    const cx = sx(w.x), cy = sy(w.y);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(g.v.angle);
    ctx.fillStyle = '#ffd98a'; ctx.globalAlpha = 0.14 * strength;
    ctx.beginPath(); ctx.ellipse(0, 0, s.w * 1.25 * z, s.h * 1.3 * z, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffe4a8'; ctx.globalAlpha = 0.55 * strength;
    ctx.beginPath(); ctx.roundRect(-s.w * 0.42 * z, -s.h * 0.42 * z, s.w * 0.84 * z, s.h * 0.84 * z, 1.1 * z); ctx.fill();
    ctx.fillStyle = '#fff6da'; ctx.globalAlpha = 0.55 * strength;
    ctx.beginPath(); ctx.roundRect(-s.w * 0.26 * z, -s.h * 0.26 * z, s.w * 0.52 * z, s.h * 0.52 * z, 0.7 * z); ctx.fill();
    ctx.restore();
  }

  // Front gable window.
  {
    const w = g.toWorld(roof.frontGable.x, roof.frontGable.y);
    const cx = sx(w.x), cy = sy(w.y);
    ctx.fillStyle = '#ffdf9e'; ctx.globalAlpha = 0.46 * strength;
    ctx.beginPath(); ctx.arc(cx, cy, 1.65 * z, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff6da'; ctx.globalAlpha = 0.62 * strength;
    ctx.beginPath(); ctx.arc(cx, cy, 0.85 * z, 0, TAU); ctx.fill();
  }

  // Chimney smoke: warm puffs rising up-screen, lit from below near the home.
  for (const c of roof.chimneys) {
    const base = g.toWorld(c.x, c.y - 3.4);
    const bx = sx(base.x), by = sy(base.y);
    const ph = c.x * 0.13 + c.y * 0.07;
    const count = c.hot ? 5 : 4;
    for (let i = 0; i < count; i++) {
      const p = ((t * (0.16 + (i % 2) * 0.03) + i / count + ph) % 1 + 1) % 1;
      const px = bx + Math.sin(t * 0.7 + i * 1.9 + ph * 5) * (0.6 + p * 2.2) * z;
      const py = by - p * (c.hot ? 11 : 9) * z;
      const r = (1.0 + p * (c.hot ? 2.8 : 2.3)) * z;
      ctx.fillStyle = '#ffe6bc'; ctx.globalAlpha = (1 - p) * (c.hot ? 0.2 : 0.15) * strength;
      ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff2de'; ctx.globalAlpha = (1 - p) * 0.1 * strength;
      ctx.beginPath(); ctx.arc(px - r * 0.28, py + r * 0.22, r * 0.58, 0, TAU); ctx.fill();
    }
    // Ember/heat glow at the flue mouth.
    const heat = c.hot ? 1 : 0.55;
    ctx.fillStyle = '#ffb45c'; ctx.globalAlpha = 0.28 * strength * heat;
    ctx.beginPath(); ctx.arc(bx, by, 2.2 * z, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

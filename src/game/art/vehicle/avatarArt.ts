// The little wanderer. M4: walk cycle, turn flip, idle life (breath + blink) and station poses.
// Pure drawing — no state, no allocations: everything derives from (walk, t, facing, pose).
// Local space: origin at the feet, y up is negative; ~10 units tall standing, ~9 seated.
import { C, drawShadow } from '../primitives';

const TROUSERS = '#2c3e50', SHIRT = '#ff7a59', SKIN = '#ffd7a8', CAP = '#3d5a80';

/** Head + cap + one eye (blinks shut). h0 = top of the head; the figure faces +x. */
function headBlock(ctx: C, h0: number, blink: boolean) {
  ctx.fillStyle = SKIN; ctx.fillRect(-1.6, h0, 3.2, 3);
  ctx.fillStyle = '#111';
  if (blink) ctx.fillRect(0.5, h0 + 1.2, 0.7, 0.3); else ctx.fillRect(0.5, h0 + 1, 0.7, 0.7);
  ctx.fillStyle = CAP; ctx.fillRect(-2, h0 - 0.7, 4, 1.2); ctx.fillRect(0, h0 + 0.1, 3, 0.7);
}

export function drawAvatar(ctx: C, x: number, y: number, facing: number, walk: number, hurt: boolean, scale = 1, sitting = false, t = 0, pose = '') {
  const flip = Math.cos(facing) < 0 ? -1 : 1;
  const helm = pose === 'helm';
  const seated = sitting || helm; // the helm is always drawn seated
  const tend = pose === 'tend', pet = pose === 'pet';
  const step = Math.sin(walk); // stride phase
  const bob = Math.abs(Math.cos(walk)) * 0.26; // body rises as the feet pass under it
  const breathe = Math.sin(t * 1.8); // idle breathing, gently always on
  const blink = (t % 3.9) > 3.76; // ~0.14 s blink every ~3.9 s
  const sway = Math.sin(t * 0.7) * 0.016; // idle weight shift
  const shirt = hurt ? '#ffffff' : SHIRT;
  const crouch = pet ? 1.1 : 0; // petting folds the wanderer down
  ctx.save();
  ctx.translate(x, y); ctx.scale(scale, scale);
  drawShadow(ctx, 0, 0.5, seated ? 3 : 2.6, 1);
  ctx.scale(flip, 1 + Math.sin(facing) * 0.05); // face the travel side; vertical travel foreshortens a touch
  ctx.rotate((seated ? 0 : bob * 0.12) + sway); // lean into the stride, pivot at the feet
  if (seated) {
    ctx.fillStyle = TROUSERS;
    ctx.fillRect(-1.6, -2.15, 3.6, 0.95); // folded thighs forward
    ctx.fillRect(0.7, -1.35, 0.85, 1.35); // shins down to the floor
    ctx.fillRect(1.85, -1.35, 0.85, 1.35);
    ctx.save(); ctx.translate(0, breathe * 0.16);
    ctx.fillStyle = shirt; ctx.fillRect(-2, -5.6, 4, 3.7);
    headBlock(ctx, -8.5, blink);
    ctx.fillStyle = SKIN;
    if (helm) {
      const w1 = Math.sin(t * 2.1) * 0.18, w2 = Math.sin(t * 2.1 + 1.9) * 0.18;
      ctx.fillRect(1.35, -4.15 + w1, 1.55, 0.85); // both arms out to the wheel, hands working it
      ctx.fillRect(1.35, -3.25 + w2, 1.55, 0.85);
    } else {
      ctx.fillRect(0.55, -2.45 + breathe * 0.07, 0.85, 0.8); // hands resting on the knees
      ctx.fillRect(1.8, -2.45 - breathe * 0.07, 0.85, 0.8);
    }
    ctx.restore();
  } else {
    const liftA = Math.max(0, step) * 0.8, liftB = Math.max(0, -step) * 0.8;
    ctx.fillStyle = TROUSERS;
    ctx.fillRect(-1.5, -2.9 + crouch, 1.2, 2.9 - crouch - liftA); // legs alternate, feet lift not sink
    ctx.fillRect(0.3, -2.9 + crouch, 1.2, 2.9 - crouch - liftB);
    const up = bob + breathe * 0.18, e = breathe * 0.1;
    ctx.save();
    ctx.translate(tend ? 0.35 : 0, crouch - up); // upper body: bob + breath, tipped toward the work
    ctx.fillStyle = SKIN; ctx.fillRect(-2.7, -5.6 + step * 0.5, 0.9, 2); // far arm, counter-swings
    ctx.fillStyle = shirt; ctx.fillRect(-2 - e, -6.5, 4 + 2 * e, 4.2); // chest expands with the breath
    headBlock(ctx, -9.3 + (pet ? 0.3 : 0), blink);
    ctx.fillStyle = SKIN;
    if (tend) {
      ctx.fillRect(1.6, -5 + Math.sin(t * 3.1) * 0.2, 1.9, 0.85); // arm out to stove/boiler/plant, working rhythm
    } else if (pet) {
      const pat = Math.sin(t * 2.6) * 0.25;
      ctx.fillRect(1.7, -5, 0.9, 1.6); // arm reaching down…
      ctx.fillRect(2.05, -3.65 + pat, 0.85, 1.2); // …hand patting the cat
    } else {
      ctx.fillRect(1.8, -5.6 - step * 0.5, 0.9, 2); // near arm, counter-swings
    }
    ctx.restore();
  }
  ctx.restore();
}

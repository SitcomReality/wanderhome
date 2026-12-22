// The M2 inspector: details for whatever the player holds or has selected. There are no
// authoring modes — a non-empty hand wins (you are about to place something), otherwise the
// selected part, edge fitting or dressing prop is shown. Paper/ink tokens, drawn glyphs and
// the shared PartInfo helpers; every action goes through the Workshop controller so the
// shell keeps it undoable and reports refusals as `controller.failure`.
import { useState } from 'react';
import { CAT_INFO, DRESSING_DEF, EDGE, MOD, type Cost } from '../../../content/index';
import type { NetMedia, NetSeverity, NetworkPartStatus } from '../../../game/sim/vehicle/network';
import { projectItemCosts, projectLabel } from '../../../game/sim/vehicle/project';
import { PartPorts, PartTraits, dressingTeachingLine, edgeTeachingLine, teachingLine } from '../../common/PartInfo';
import { Button, Card, Chip, KeyCap } from '../../common/ui-kit';
import { CostChip } from '../../common/cost';
import { Icon, type IconName } from '../../common/icons';
import { CanvasArt, PartIcon } from '../../common/ui';
import type { WorkshopController } from '../types';

const NET_ICON: Record<NetMedia, IconName> = { power: 'power', heat: 'heat', fuel: 'fuel' };
const NET_LABEL: Record<NetMedia, string> = { power: 'Power', heat: 'Heat', fuel: 'Fuel' };
const SEV_TONE: Record<NetSeverity, 'good' | 'hot' | 'bad' | 'neutral'> = { ok: 'good', warn: 'hot', bad: 'bad', idle: 'neutral' };
const SIDE_NAME = { n: 'north', e: 'east', s: 'south', w: 'west' } as const;

/** Half of a build cost: what removing a fitted edge fitting returns to the hold. */
function halfCost(cost: Cost): Cost {
  const out: Cost = {};
  for (const [k, v] of Object.entries(cost)) out[k] = Math.floor((v as number) * 0.5);
  return out;
}

/** The mount an edge def allows, defaulting from its kind (doors/windows are hull). */
function mountOf(def: { mount?: 'interior' | 'hull'; kind: string }): 'interior' | 'hull' {
  if (def.mount) return def.mount;
  return def.kind === 'door' || def.kind === 'window' ? 'hull' : 'interior';
}

const MOUNT_NOTE: Record<'interior' | 'hull', string> = {
  hull: 'Sits on the hull rim — an opening on the outside of the home.',
  interior: 'Sits between two floor tiles inside the home.',
};

/** One inline refusal line (shared by the part actions and the edge/dressing removes). */
function FailureLine({ text }: { text: string }) {
  return (
    <div className="mt-2 flex items-start gap-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--bad)]">
      <Icon name="warn" size={12} className="mt-0.5 shrink-0" />
      <span>{text}</span>
    </div>
  );
}

/** Drawn stand-in for the PartIcon box: a boundary fitting straddling a seam. */
function EdgeGlyph({ color }: { color: string }) {
  return (
    <CanvasArt
      w={38} h={38} k={color}
      draw={(ctx, w, h) => {
        ctx.fillStyle = '#e9dfc8';
        ctx.fillRect(5, 5, w - 10, h / 2 - 7);
        ctx.fillRect(5, h / 2 + 2, w - 10, h / 2 - 7);
        ctx.fillStyle = color;
        ctx.fillRect(7, h / 2 - 2.5, w - 14, 5);
      }}
    />
  );
}

/** Drawn stand-in for the PartIcon box: a little two-blob prop. */
function PropGlyph({ color }: { color: string }) {
  return (
    <CanvasArt
      w={38} h={38} k={color}
      draw={(ctx, w, h) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(w / 2, h * 0.62, w * 0.26, h * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(w / 2 + w * 0.05, h * 0.38, w * 0.15, h * 0.14, -0.3, 0, Math.PI * 2);
        ctx.fill();
      }}
    />
  );
}

/** Drawn stand-in for the PartIcon box: a dashed ghost footprint with a plus. */
function GhostGlyph({ color = '#B8792A' }: { color?: string }) {
  return (
    <CanvasArt
      w={38} h={38} k={color}
      draw={(ctx, w, h) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.setLineDash([3.4, 2.6]);
        ctx.strokeRect(8, 10, w - 16, h - 20);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(w / 2, h / 2 - 4.5);
        ctx.lineTo(w / 2, h / 2 + 4.5);
        ctx.moveTo(w / 2 - 4.5, h / 2);
        ctx.lineTo(w / 2 + 4.5, h / 2);
        ctx.stroke();
      }}
    />
  );
}

export function Inspector({ controller }: { controller: WorkshopController }) {
  const { game, state, failure } = controller;
  // Salvage is destructive (half refund): it asks once, per part, before committing.
  const [salvageFor, setSalvageFor] = useState<number | null>(null);

  const hand = state.hand;
  const sel = state.selection;
  const selPartIdx = sel && sel.kind === 'part' ? sel.idx : null;
  const selPartId = selPartIdx !== null ? game.grid[selPartIdx] ?? null : null;
  const selEdgeSel = sel && sel.kind === 'edge' ? sel : null;
  const selEdge = selEdgeSel ? game.edgeLayer.find((e) => e.cell === selEdgeSel.cell && e.side === selEdgeSel.side) ?? null : null;
  const selPropIndex = sel && sel.kind === 'dressing' ? sel.index : null;
  const selProp = selPropIndex !== null ? game.dressing[selPropIndex] ?? null : null;

  // Compact network status chips for the selected part (a held part has no live status
  // yet). Fine statuses without numbers stay hidden to keep the inspector quiet;
  // throttles, standalone modes, tanks and faults all show.
  const netChips: { media: NetMedia; ps: NetworkPartStatus }[] = [];
  if (selPartIdx !== null && selPartId) {
    const per = game.network.parts[selPartIdx];
    if (per) {
      for (const m of ['power', 'heat', 'fuel'] as const) {
        const ps = per[m];
        if (ps && (ps.severity !== 'ok' || ps.stored !== undefined)) netChips.push({ media: m, ps });
      }
    }
  }
  const eff = selPartIdx !== null && selPartId ? game.st.cells.get(selPartIdx) : undefined;

  return (
    <Card className="p-3" data-inspector>
      {hand.kind === 'part' ? (
        // ---- held part: what a click will place ------------------------------------------
        <div>
          <div className="flex items-start gap-2">
            <span className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5">
              <PartIcon id={hand.id} size={38} animate />
            </span>
            <div className="min-w-0">
              <div className="font-black text-[color:var(--fg)]">{MOD[hand.id]?.name ?? hand.id}</div>
              <div className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{MOD[hand.id]?.desc}</div>
            </div>
          </div>
          <div className="mt-2"><PartTraits id={hand.id} /></div>
          <PartPorts id={hand.id} className="mt-1.5 flex flex-wrap gap-1" />
          {MOD[hand.id] && (
            <div className="mt-1.5"><CostChip cost={MOD[hand.id].cost} game={game} /></div>
          )}
          {teachingLine(hand.id) && (
            <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{teachingLine(hand.id)}</p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => controller.cancelHand()}>
              <Icon name="close" size={13} /> Cancel
            </Button>
          </div>
        </div>
      ) : hand.kind === 'edge' ? (
        // ---- held edge fitting ------------------------------------------------------------
        (() => {
          const def = EDGE[hand.id];
          if (!def) return null;
          const mount = mountOf(def);
          return (
            <div>
              <div className="flex items-start gap-2">
                <span className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5">
                  <EdgeGlyph color={def.color} />
                </span>
                <div className="min-w-0">
                  <div className="font-black text-[color:var(--fg)]">{def.name}</div>
                  <div className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{def.desc}</div>
                </div>
              </div>
              <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{MOUNT_NOTE[mount]}</p>
              <div className="mt-1.5"><CostChip cost={def.cost ?? {}} game={game} /></div>
              <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{edgeTeachingLine(hand.id)}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => controller.cancelHand()}>
                  <Icon name="close" size={13} /> Cancel
                </Button>
              </div>
            </div>
          );
        })()
      ) : hand.kind === 'dressing' ? (
        // ---- held decor prop ---------------------------------------------------------------
        (() => {
          const def = DRESSING_DEF[hand.id];
          if (!def) return null;
          return (
            <div>
              <div className="flex items-start gap-2">
                <span className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5">
                  <PropGlyph color={def.color} />
                </span>
                <div className="min-w-0">
                  <div className="font-black text-[color:var(--fg)]">{def.name}</div>
                  <div className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{dressingTeachingLine(hand.id)}</div>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => controller.cancelHand()}>
                  <Icon name="close" size={13} /> Cancel
                </Button>
              </div>
            </div>
          );
        })()
      ) : selPartId && selPartIdx !== null && MOD[selPartId] ? (
        // ---- selected part -------------------------------------------------------------------
        (() => {
          const def = MOD[selPartId];
          return (
            <div>
              <div className="flex items-start gap-2">
                <span className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5">
                  <PartIcon id={def.id} size={38} animate />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-black text-[color:var(--fg)]">{def.name}</span>
                    <span className="text-[length:var(--type-xs)] font-semibold text-[color:var(--fg-muted)]">{CAT_INFO[def.cat].name}</span>
                  </div>
                  <div className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{def.desc}</div>
                </div>
              </div>
              <div className="mt-2"><PartTraits id={def.id} /></div>
              <PartPorts id={def.id} className="mt-1.5 flex flex-wrap gap-1" />
              {def.id !== 'cockpit' && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="primary" title="Put it back in the locker; placing it again is free" onClick={() => { controller.storePart(selPartIdx!); setSalvageFor(null); }}>
                    <Icon name="crates" size={13} /> Store to locker
                  </Button>
                  <Button size="sm" variant="secondary" title="Turn it a quarter turn" onClick={() => controller.rotatePart(selPartIdx!)}>
                    <Icon name="rotate" size={13} /> Rotate <KeyCap>R</KeyCap>
                  </Button>
                  {salvageFor === selPartIdx ? (
                    <>
                      <span className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
                        Salvage returns: <CostChip cost={game.salvageYield(def.id)} game={game} />
                      </span>
                      <Button size="sm" variant="danger" onClick={() => { controller.salvagePart(selPartIdx!); setSalvageFor(null); }}>Yes, salvage</Button>
                      <Button size="sm" variant="ghost" onClick={() => setSalvageFor(null)}>Cancel</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => setSalvageFor(selPartIdx)}>Salvage → materials</Button>
                  )}
                </div>
              )}
              <div className="mt-1.5 flex flex-wrap gap-1">
                {eff?.notes.length
                  ? eff.notes.map((n, i) => <Chip key={i} tone={n.good ? 'good' : 'bad'}>{n.text}</Chip>)
                  : <span className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">No neighbour effects.</span>}
              </div>
              {netChips.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {netChips.map(({ media, ps }) => {
                    // The icon names the medium (power/heat/fuel) and the text is only a
                    // status or stored/capacity reading, so the tooltip carries both.
                    const tip = `${NET_LABEL[media]} network: ${ps.status}`;
                    return (
                      <Chip key={media} tone={SEV_TONE[ps.severity]} title={tip}>
                        <Icon name={NET_ICON[media]} size={12} title={tip} />
                        {media === 'fuel' && ps.stored !== undefined && ps.capacity
                          ? `${Math.round(ps.stored)}/${ps.capacity}`
                          : ps.status}
                      </Chip>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()
      ) : selEdge && selEdgeSel ? (
        // ---- selected edge fitting -----------------------------------------------------
        (() => {
          const def = EDGE[selEdge.id];
          if (!def) return null;
          const mount = mountOf(def);
          const cost = def.cost ?? {};
          const hasCost = Object.keys(cost).some((k) => (cost[k] ?? 0) > 0);
          return (
            <div>
              <div className="flex items-start gap-2">
                <span className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5">
                  <EdgeGlyph color={def.color} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-black text-[color:var(--fg)]">{def.name}</div>
                  <div className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{def.desc}</div>
                </div>
              </div>
              <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">
                On the {SIDE_NAME[selEdgeSel.side]} boundary · {MOUNT_NOTE[mount]}
              </p>
              {(def.weight !== undefined || def.comfort) && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {def.weight !== undefined && (
                    <Chip tone="neutral" title="Weight added while fitted"><Icon name="weight" size={11} title="Weight added while fitted" /> {def.weight}</Chip>
                  )}
                  {def.comfort ? (
                    <Chip tone="good" title="Comfort added while fitted"><Icon name="comfort" size={11} title="Comfort added while fitted" /> +{def.comfort} comfort</Chip>
                  ) : null}
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="danger" onClick={() => controller.removeEdge(selEdgeSel!.cell, selEdgeSel!.side)}>
                  <Icon name="trash" size={13} /> Remove
                </Button>
                {hasCost && (
                  <span className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
                    Removing returns half: <CostChip cost={halfCost(cost)} game={game} />
                  </span>
                )}
              </div>
            </div>
          );
        })()
      ) : selProp ? (
        // ---- selected dressing prop ------------------------------------------------------
        (() => {
          const def = DRESSING_DEF[selProp.id];
          if (!def) return null;
          return (
            <div>
              <div className="flex items-start gap-2">
                <span className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5">
                  <PropGlyph color={def.color} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-black text-[color:var(--fg)]">{def.name}</div>
                  <div className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{dressingTeachingLine(def.id)}</div>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="danger" onClick={() => controller.removeDressing(selPropIndex!)}>
                  <Icon name="trash" size={13} /> Remove
                </Button>
              </div>
            </div>
          );
        })()
      ) : sel && sel.kind === 'project' ? (
        // ---- selected project ghost (a ghost addition awaiting Build) -------------------
        (() => {
          const item = game.project.items[sel.index];
          if (!item) return null;
          const def = item.kind === 'module' ? MOD[item.id] : null;
          // Sequential cost (earlier growth items are priced first) with a fallback to the
          // content cost; an uncostable ghost does not fit the home at its current size.
          const entry = projectItemCosts(game).find((e) => e.item === item);
          const name = def?.name ?? projectLabel(game, item);
          return (
            <div data-project-inspector>
              <div className="flex items-start gap-2">
                <span className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5">
                  {def ? <PartIcon id={def.id} size={38} /> : <GhostGlyph />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-black text-[color:var(--fg)]">{name}</span>
                    <span className="text-[length:var(--type-xs)] font-semibold text-[color:var(--fg-muted)]">· in the project</span>
                  </div>
                  <div className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">
                    {def?.desc ?? 'A ghost addition the crew builds in order.'}
                  </div>
                </div>
              </div>
              {entry ? (
                <div className="mt-1.5"><CostChip cost={entry.cost} game={game} /></div>
              ) : (
                <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--bad)]">
                  This addition does not fit the home at its current size — check the frame and the envelope.
                </p>
              )}
              {game.project.armed && (
                <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">
                  Build is armed — pause or cancel it to move or rotate this ghost.
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {item.kind === 'module' && item.site !== undefined && (
                  <Button size="sm" variant="secondary" title="Turn the ghost a quarter turn"
                    onClick={() => controller.rotateProjectItem(sel.index, ((item.rot ?? 0) + 1) & 3)}>
                    <Icon name="rotate" size={13} /> Rotate <KeyCap>R</KeyCap>
                  </Button>
                )}
                <Button size="sm" variant="danger" onClick={() => controller.removeProjectItem(sel.index)}>
                  <Icon name="trash" size={13} /> Remove from project
                </Button>
              </div>
            </div>
          );
        })()
      ) : (
        <div className="min-h-[72px] text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">
          Select something on the home to inspect it, or pick a fitting from the catalogue.
        </div>
      )}
      {failure && <FailureLine text={failure} />}
    </Card>
  );
}

# Wanderhome visual + vehicle-building overhaul — working plan

**Status:** intended direction. Nothing in this folder is implemented yet. The arena
conversation files are preserved as source material; the plan documents below are the
authority where anything disagrees or is left open.

## Read in this order

1. [PLAN.md](PLAN.md) — the unified plan. Use this as the goal: objective, decisions,
   milestones, exit criteria, constraints and what is deliberately deferred.
2. [rendering-spec.md](rendering-spec.md) — how lighting, time of day, shadows, headlights,
   terrain, sprites, occlusion and performance are intended to work.
3. [vehicle-factory-spec.md](vehicle-factory-spec.md) — how the physical vehicle, occupants,
   part objects, walls, ports, networks, progression, saves and tests are intended to work.

The two specs are implementation detail for PLAN.md. They are split so that a goal can
reference a single plan while an implementation pass has the technical detail nearby.

## Source material (kept unchanged)

- [arena-01-first-prompt.md](arena-01-first-prompt.md) and
  [arena-03-second-prompt.md](arena-03-second-prompt.md) — the two prompts sent to the
  arena.
- [arena-02-responseA.md](arena-02-responseA.md),
  [arena-02-responseB.md](arena-02-responseB.md),
  [arena-04-responseA.md](arena-04-responseA.md) and
  [arena-04-responseB.md](arena-04-responseB.md) — the arena responses.
- The lighting/rendering review consolidated into the first milestone came from the
  earlier visual assessment, which is also summarised in
  [rendering-spec.md §1](rendering-spec.md#1-why-the-current-renderer-reads-flat).

## How to use as a goal

PLAN.md ends with a ready-to-paste goal statement. The suggested granularity is one goal
covering the whole plan, with each milestone treated as a checkpoint: do not begin the next
milestone until the current one's exit criteria pass. If a smaller goal is preferred, use
one milestone at a time and keep the same ordering.

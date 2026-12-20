Great news first: your problem isn't art skill or system design — it's that you currently have **two visual languages living in one game** (a charming hand-drawn world, and a default-browser dashboard UI), plus **no hierarchy discipline** (everything is a bordered rounded-rect at the same visual weight, every accent color fires at once, emoji stand in for an icon system). That's exactly the "cereal box Flash" tell, and it's fixable with a design pass rather than a rewrite.

### 1. Give the UI one fiction

The game is about a *home*. Make the UI feel like the home's own paperwork: a **tinker's field notebook / drafting table**. The workshop becomes a warm parchment sheet with crop marks and a title block ("HOME ON WHEELS — SHEET 3 — SCALE 1:1"); world HUD becomes warm-dark ink panels; modals become paper cards over a dim scrim. Navy-on-dark reads "devtool" — warm paper/ink reads "handmade," which is what you're selling.

```css
--paper: #F4EBDD;  --paper-2: #E9DFCB;
--ink: #2E2418;    --ink-60: #6E6152;
--amber: #E8A33D;  /* primary/interactive + power */
--clay: #C75B3F;   /* heat, danger */
--slate: #5B7B8C;  /* cold, fuel, water */
--sage: #7C9A62;   /* comfort, nature, success */
```

Key rule: **amber is your only accent; the others are meanings.** You already have a semantic temperature system (Hot/Cold parts) — extend it: clay = hot, slate = cold/fuel, sage = cozy, amber = power. One accent, four meanings, done.

### 2. Typography and icons — the two biggest tells

- **Replace every emoji with one drawn icon set**: 2px stroke, round caps, a tiny hand-drawn wobble, single tint, 16/20/24 sizes. Emoji-as-UI is the single fastest way to look amateur, and you have ~30 of them doing structural work.
- Two fonts max: a display face with personality (Fraunces or Bricolage Grotesque) + a clean body (Gantari/Nunito Sans). Build a real scale (12/14/17/22/30) and use *weight and tone* for hierarchy instead of all-caps micro-labels everywhere. `font-variant-numeric: tabular-nums` on every number column — instantly more professional.
- Swap 1px gray borders for tonal layering (darker fill, lighter inset, soft shadow for elevation). Reserve outlines for selection and focus.

### 3. Make the workshop canvas a stage (your hero investment)

- Parchment background, faint drafting grid that turns ink-blue only in wall/edge mode, corner crop marks, "FRONT→" as a compass stamp, vehicle under a soft spotlight vignette instead of floating in a dark void.
- **Draw the networks physically.** Power = copper wire, fuel = blue pipe, heat = terracotta duct, routed with rounded elbows between grommet-style ports; animated dash-flow while active, slow pulsing when throttled. Hovering a network highlights its routes and dims everything else. Your most abstract system becomes your most beautiful one — this is the "meticulous" moment people screenshot.
- Cutaway depth: per-room floor materials, baseboards, micro-shadows under furniture, wheels that look like wheels.
- **Feedback at the point of action**: dragging a hot part warms nearby edge cells; dropping a noisy part next to the bunk shows a "−comfort (noisy)" chip; a live delta chip ("Comfort +2 · Speed 1.26→1.31"). Delete the "Placement matters" paragraph — teach through feedback, not essays. Add Esc/right-click cancel everywhere and a Cmd+Z undo stack; undo is the cheapest "professional feel" money can buy.
- **Commit moment**: a 2-second assembly animation — planks pop in with sawdust and a hammer thunk, stat bars re-tune like an equalizer. That's your spectacle beat.

### 4. Declutter the chrome

- Header diet: title, tabs, close. Everything else moves — roof/net view toggles become small icon toggles in a canvas corner; Parts/Edge/Dress become a left tool rail with 1–4 hotkeys; the two-line instructions become a one-line status in that rail.
- One primary verb per context: selected part gets a floating action chip *near the part* (Place / Info / Scrap) instead of buttons scattered down the sidebar.
- Fix the collisions visible in your Edge/Dress screenshots (trays overlapping the stats panel) — dock them into layout, don't float them.
- Part list: borderless rows that elevate on hover, unaffordable items dimmed with missing costs in red, drag-to-canvas on desktop, an "affordable only" filter.
- **Name audit**: "Plan" is currently a verb, a noun, a filter, and a mode. Call the thing a **Blueprint** everywhere and the verb "Add."

### 5. One visible thread: the Blueprint loop

Workshop → Blueprint → Supplies auto-lock → forage → auto-build already exists logically — surface it as *one persistent card* (progress ring + needed/have per resource) shown in the workshop sidebar, the world HUD, and atop Supplies. Supplies stops being a spreadsheet and becomes a checklist serving the project. Huge coherence win, cheap because the systems exist.

### 6. Data screens

Right-aligned tabular numbers, sticky headers, hairline row groups, and — since your markets recover over time — a tiny **price sparkline** per resource. Replace the six inline controls per market row with row expansion (click a row → steppers + trade). One toggle metaphor everywhere (a switch, not switch + checkbox + pill).

### 7. World HUD for the spectator game

You said it yourself: sometimes you just watch. So make watching legible:

- An **intent line**: "→ Hauling crystal to Rustmoor · 2 min" with cancel. This turns idle-watching into narrative.
- Event feed: max 3 visible, older fade, click opens Journal; postcards become pinned polaroids in the Scrapbook (that system is lovely — give it a corkboard home players *want* to open).
- Replace the permanent "How to (not) play" wall with a triggered first-time hint queue (arrow pointing at the thing, shown once). Keep the panel behind "?" — its voice is great.
- Group bottom-left controls: House (Drive/Park/Step out/Honk) vs. Tasks (Forage/Wander/Auto-sell), compass as a dial.

### 8. Motion & sound

Tokens: 120ms micro, 180ms UI, 320ms scene, ease-out, one spring reserved for cozy pops. Signature moments: opening the workshop *zooms* from world into cutaway (roof slides off with a spring), wire flow, build timelapse on commit, polaroid flash on milestones. Everything else stays quiet — restraint is what reads as expensive.

### Execution order

1. Tokens + components page (buttons, chips, cards, tooltip, table row, switch, stat bar) — then migrate screen by screen.
2. Workshop canvas + drawn networks (highest leverage).
3. Icon audit spreadsheet → replacements.
4. HUD, then tables.
5. Per-screen test: can a new player answer "what can I do here" in 3 seconds? Is there exactly one filled button? One meaning per color?

Steal vibes from: **The Wandering Village** (systems-on-a-roaming-home, warm dark UI), **Spiritfarer** (upgrades as crafted moments), **Airborne Kingdom** (vehicle-city builder UI), **FTL** (systems legibility), **Mini Motorways** (restraint), **Unpacking / A Little to the Left** (your dressing mode, done perfectly), **Bear & Breakfast** (cozy UI patterns).

Last thing: your microcopy is already excellent — "opinions about beans," "How to (not) play," "The way in and out. Every home on wheels needs one." That's the hard part and you've nailed it. Give it room to breathe with the display face, and the whole thing will start feeling less like software and more like a home.
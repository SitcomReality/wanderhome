Congratulations are in order first — the networks panel, edge walls, dressing layer, and cutaway roof are all the right bones. The problem you're feeling is a classic one, and it has a clean diagnosis: **your editor has too many modes, and its constraints are on the wrong axis.** Right now the friction is on *expression* (modes to switch, pickers to find, "Pick a prop from the dressing list first" dead-ends) and there's almost none on *commitment* (everything is instant and free). Great builders invert that: one seamless way to express anything, and a meaningful cost to making it real.

### A. Kill the modes: the mode is what's in your hand
"Edge mode is active — part picking is paused" is the smell. You've built the right *data* (cells + edges + quarter-cells is the standard tile/edge/corner trio — don't change that), but the wrong *interface*. Unify everything into one grammar:

- There is only **the hand**. Click anything in the palette and you're holding it — a part, a wall segment, a railing, a tea light. The canvas instantly shows the valid snap targets *for that kind of thing*: cells glow, boundaries glow, quarter-cells glow. No banner needed; the affordance is the light.
- Click to place, click again to move, R to rotate (walls and fences auto-join like they already do; parts rotate so ports reorient — this is *essential* for the pipes-and-wires game), drag to paint runs of walls or clusters of props, drag off-board to store/scrap. Right-click or Esc puts it back in the palette.
- Edge and Dressing stop being header toggles and become **palette categories**: Structure (walls, doors, windows, railings, hull) and Dressing. One picker location, not two.
- **Undo/redo. Non-negotiable.** Builders live and die on this.

### B. The big restructure: the drafting table and the build site
This is the idea I'd bet the whole workshop on. Lean into the fiction you've already half-built with "Plan" buttons:

**The workshop is a drafting table; the world is the build site.**

- **Planning is free and unlimited.** Move any part, sketch walls, drag the hull bigger, resize the whole layout — nothing costs, nothing locks (retire the 0/8 plan counter). Planning happens at blueprint speed: fast, fluid, exploratory. This is what fixes "too restrictive" — restriction should live in commitment, never in imagination.
- **Committing is the game.** One click turns the blueprint into a **project**: a shopping list (12 planks, 4 ingots, 2 copper), a queue of tasks, and then — the magic — **the family builds it diegetically**. Briar walks to the spot, scaffolding ghosts appear in the world view, hammer sounds, dust puffs, and parts solidify one by one. Big jobs take real minutes. Missing materials show as red chips on the queue and the task waits. The vehicle visibly *grows under its own crew's hands* — that's the "I built this" fantasy, made literal.
- Stylistically, commit fully: the workshop canvas gets a **drafting-table aesthetic** — blueprint mat, corner registration marks, a title block reading "LANTERNFOOT · Gen 2 · Timber Frame · 3×2 + rear alcove (planned)". Top-down stops feeling rigid and starts feeling *intentional*, because now it's literally a plan drawing.

### C. Ghosts that talk back
When you're holding something, the canvas should be having a conversation with you:

- Ghost preview with green/amber/red cells, each rejection carrying a **reason chip**: "needs hull edge", "blocks path to helm" (with the failing path drawn in red), "port faces a wall".
- A **receipt strip**: while holding a part, the bottom stat bars show live deltas — Speed 1.26→1.19, Comfort 8.8→10.2, Power 85%→79%. Cause and effect, connected at last.
- Networks panel collapses by default into chips (⚡85% 🔥— 🛢—) that expand on click; clicking a chip *is* the lens toggle. Clicking "bottleneck: Cockpit" pulses the cockpit with a ring and nudges the camera. Keep "no network yet — place ported parts side by side" — that's perfect copy.

### D. More ways to build (the actual flexibility)
- **Per-cell hull expansion.** Replace Lengthen/Widen with **edge handles**: grab the hull's back edge and drag out one bay — cost chip appears per cell, release to plan. Per-cell (not per-row) expansion gives you L-shapes, porches, engine pods, notched bays. Shrink with refund. This alone transforms the silhouette vocabulary from "rectangles" to "ships".
- **The roof is a build layer.** Closed mode currently shows a dead slab — make it a floor with its own palette: skylight (sends a real sun patch into the room below — the cat will find it, I promise), chimney stack, mast, flag, balloon mount, hatch. Suddenly Closed isn't a view you tolerate, it's a deck you furnish.
- **Trailers.** You already have a Pull stat and a hitch. "Build trailer" gives a small second grid (2×3) coupled at the rear: the factory wagon, the garden wagon, the stowaway bunkhouse. No shared networks (keep it simple — coupled cargo pool only), Pull gates total towed weight, and it wobbles charmingly on turns. This is your pressure valve for the Serenity tension: machinery exile, one tow-bar away.
- **Part rotation** for port routing (see above — can't overstate this).

### E. Rooms become objects
You've shipped walls and doorways — now harvest the payoff. Flood-fill enclosed regions; each becomes a room the game *recognizes*:

- Auto-name by contents, player-renameable: bedroom (bunk + enclosed) gets a sleep-quality bonus; engine bay (2+ machines) gets a maintenance bonus; sealed hold (crates, no door) gets your secure-storage bonus — the vault-wall instinct finally cashes out.
- Rooms tint their floor faintly; clicking a room in a side list highlights it and shows its stats.
- Doors draw a **swing arc** on the plan — instant architectural readability for one line of canvas code.
- Rooms are also where the heat network lands: insulated enclosed rooms *hold* warmth; a boiler room warms the rooms adjacent to it.

### F. The palette, reskinned
The right rail is a wall of prose. Make it a **dense icon grid with hover cards** — you'll show 5× the options in the same space, and shopping feels like rummaging a real workbench. On each hover card: stats, port glyphs, and one teaching line: **"Pairs well with: Smelter (pipe), Boiler (duct)"**. That single hint line is your network tutorial, delivered exactly when it's relevant. Add Structure and Dressing categories so everything lives in one list. And in the Chassis tab, hovering a frame or foot type should **ghost-swap the whole hull on the canvas** — try before you buy.

Add one more lens while you're in there: **Comfort** — a heatmap of noise + temperature over the deck, plus predicted sleep quality per bed ("Zzz 82%"). Your `hot`/`cold`/`noisy` tags are already simulating this invisibly; showing it turns bed placement into a puzzle.

### G. Delights (cheap, and they compound)
- The cat **walks across the blueprint and sits on it** while you edit. Click to shoo; it hops off with a tail-flick and sometimes knocks a dressing prop askew.
- Planned-but-unbuilt parts render in the world as translucent stud outlines — the home visibly "dreaming" its next room.
- A completion flourish per built part, and a bigger one when a project finishes (reuse your network-closing moment: lamps, whistle, startled cat).
- Hovering Lengthen-style presets gone — but keep *one* named quick-project ("rear alcove") as a beginner's template, now just a one-click plan.

### Build order
1. **Unified hand** (kill Edge/Dress modes), undo/redo, ghost reasons + receipt strip, palette icon grid. This removes the "confusing" overnight.
2. **Plan/build split**: free planning, project queue, diegetic construction with world ghosts. This removes the "restrictive."
3. Per-cell hull handles + part rotation; rooms first-class.
4. Roof layer; comfort lens; trailer.
5. Title block, cat-on-blueprint, and the rest of the delight pass.

The through-line from all three of our conversations: the vehicle becomes real when the player can *imagine freely* (blueprint), *commit meaningfully* (project), and *watch it matter* (a family hammering their own walls on while the cat complains about the noise). That's not a parts list anymore — that's a home being built.
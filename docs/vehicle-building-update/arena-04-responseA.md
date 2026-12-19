This is the right instinct, and there's a clean way to get it without building Factorio: **keep goods abstract, physicalize only the continuous media.** Items (ore, planks, honey) can keep flowing through an implicit cargo pool — that's what saves you from belts, item entities, and flow simulation. What wants to become *physical* is the stuff that genuinely runs through a vehicle like plumbing through a house: **power, heat, and fluids.** Pipes and wires, exactly as you said. That's maybe 100× cheaper to simulate than item logistics and it reads perfectly at your zoom.

Here's the overhaul in one sentence: **parts stop being stat blocks and become organs with ports, and the vehicle's stats stop being sums and become derived from working networks.**

### The three primitives

- **Ports.** Every part gets typed ports on its edges: `heat in`, `power out`, `fuel in/out`, etc. Two compatible ports facing each other across a cell boundary **auto-couple** — no wire-dragging UI. The connector is drawn in the gutter between cells (which, bonus, finally gives those gutters a purpose and makes the deck read as a machine instead of a pegboard).
- **Buffers.** Every machine has small internal input/output buffers sized in *minutes*, not seconds. This is the casual-game load-bearing wall: machines never hard-fail, they throttle, and the player who checks in twice an hour sees "the smelter's ore buffer is empty" as a *puzzle*, not a crisis.
- **Networks.** Per medium, per connected component: `supply = Σ producers`, `demand = Σ consumers`, everything runs at `supply/demand` throttle. No pressure, no per-pipe flow, no pathfinding. One line of math, hugely legible, and it makes the *weakest link* the natural object of play.

### Your example, made concrete

```
Fuel Still (fiber → biofuel, wants heat) → Tank → Boiler (fuel → power) → Transmission → Feet = speed
                              ↑
                    waste heat byproduct → duct it to the cabin, or vent it
```

**Speed stops being a stat.** It becomes *power delivered / total mass × foot terrain multiplier*. Every vault you bolt on now slows you down. Weight finally has teeth. And the waste-heat loop is the steal of the century: engines and boilers produce heat whether you want it or not — duct it into the bedroom (free warmth, but noisy) or buy a radiator and vent it. Suddenly your existing `hot`/`cold`/`noisy` tags aren't magic auras, they're *physics the player can route*. You already built a proto-network; this overhaul mostly just exposes it.

### Refitting the parts you already have

You don't need new art to start — same icons, add port nubs:

- **Steam Boiler**: fuel in → power + heat out, ports on opposite sides. One boiler serving two smelters means both run at half throttle → the player's options are: add a boiler, add a heat manifold, or accept it. That's the "designing and solving" you're missing, and it emerges from ports alone.
- **Smelter**: heat in (duct or adjacency), ore in, ingots out. Runs at rate ∝ heat supplied.
- **Tractor Magnet, Claw Arm, Buzzsaw**: power in → function. Here's your layout puzzle: edge-mounted tools are at the *rim*, but producers cluster in the *core*. Routing power to the hull edge is the whole game.
- **Lift Balloon**: heat in → lift, which *offsets mass*. A heavy factory barge needs big balloons and a hot fire. Your hover skirt and balloon parts become load-bearing members of a weight-vs-lift equilibrium you can *see* (the hull visibly strains, sinks, or floats).
- **Hamster Wheel**: the joke gets better — it's a real emergency power port now.

### The migration trick: standalone baseline

Don't break the current "plop it down and it works" feel — **price it**. Every machine works standalone at ~0.6–0.8× efficiency with a little amber "self-sufficient" lamp and a tooltip grumble ("boiler burning its own reserve fuel, inefficient"). Networking is the *upgrade*, not the obligation. This preserves your casual floor, keeps old saves alive, and makes the first time a player closes a loop feel like a revelation. Then, at higher tech tiers, gate it: a T3 alloy forge simply *requires* ducted heat — progression replaces compulsion.

### The progression loop: the factory builds the house

This is where it all clicks together:

1. **Scrounge** raw resources (existing harvesting).
2. **Refine** at home: plank, ingot, cloth, biofuel, meals — intermediate resources that mostly exist to feed machines.
3. **Fabricate**: stop selling most good parts for coins — better parts are *built at home from refined goods* (blueprint from towns + materials from your hold). The workshop becomes a consumer of your own factory.
4. **Expand the chassis with refined materials** — "add a row" stops being a button and becomes a small project: 20 planks, 8 ingots, a scaffolding appears, the hull visibly grows. The factory literally builds the mansion.

Tech levels then mean something physical: each tier is *new machines that process new materials into new media* — Steam Age (power) → Furnace Age (heat networks, alloys) → Fluid Age (fuel, water) → and a capstone of pneumatics/hot-air lift. And specialization makes every player's roving castle *look* different, because their industries differ: a refinery barge with tank farms and a soot-stained chimney, a smithy fortress with a heat-core and armored rim, a greenhouse caravan trading meals and cloth. Towns reinforce this — give them specific wants ("Mossford pays double for rope") and the infinite map becomes purposeful: follow the iron seams, chase the honey season.

### The Serenity tension, emergent

You don't need hard caps on machines-vs-living-space; four soft pressures do it:

- **Ports demand adjacency** → machinery naturally clumps into an engine room.
- **Heat and noise pollute** the comfort field → the engine room can't be the bedroom (or it can, if you're poor and cold — a great scrappy choice).
- **Mass** taxes speed and fuel.
- **Hands**: each workplace can auto-employ a resident for an efficiency bonus; stowaways can be taken on as crew — but every mouth needs a bed, food, and comfort. Ten machines on a 6×5 deck means Briar sleeps in a nook by the boiler and Grandpa writes a journal entry about the noise.

And here's the payoff that connects to everything from last time: blocking footprints + port-clustering + the driver's pathing means **rooms and corridors emerge by themselves**. You never build "rooms"; the physics of pipes and walking generates them. The vault-walls instinct you had becomes load-bearing architecture.

### Legibility is the whole battle

Network games die when the player can't read them. Ship with:

- **Status lamps**: green/amber/red per machine, visible at world zoom.
- **Per-medium overlays** (one at a time): animated flow direction in the gutters.
- **A bottleneck finder**: "Smelter line running at 62% — bottleneck: boiler" with a click-to-jump. This one feature makes it a puzzle instead of a mystery.
- Rates shown **per minute everywhere** (your UI already thinks in per-minute — keep that).

### What not to build

- No belts, no item entities, no flow/pressure sim — aggregate networks only.
- No wire-dragging — adjacency coupling; explicit fitting parts (valves, junctions, manifolds) only if players start asking.
- More than three media + lift is a trap; each medium is a UI overlay, a part family, and a tutorial.
- No blackouts or bricked states — throttle, never fail. The vehicle that runs out of fuel coasts to a stop; it never dies.

### Build order

1. **Ports + buffers + standalone baseline; power network only; derived speed from power/mass; status lamps; bottleneck tooltip.** This alone transforms placement from "paste a sticker, gain a stat" into "wire a system."
2. Heat network + waste heat + comfort field; tanks, fuel still, fluid medium; chassis expansion costs refined materials.
3. Fabrication economy, specialization blueprints, town contracts, crew employment, lift/pneumatics.

One last thing to budget for, because it's the moment that sells the entire fantasy: **a completion flourish.** The first time a network closes — lamps flickering on in sequence down the deck, the boiler's whistle, the chimney smoke thickening, the wheels lurching, the cat startled off the warm boiler — that's the beat where "collection of parts" becomes "my machine, my home, alive." Cheap to build, unforgettable.
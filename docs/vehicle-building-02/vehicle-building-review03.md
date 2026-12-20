You have something really special here — the night driving shots with those headlights cutting through the dark are *already* magical, and the idea of a cottage that is also a tiny factory that is also a truck is a fantastic core fantasy. The problem isn't the idea, it's that the presentation is lying about the idea.

Right now the game tells me intellectually "this is your cozy fortified home" but visually and mechanically it says "this is a 3x2 spreadsheet with stickers." That's the Flash-game-in-a-cereal-box feeling.

You can fix it without throwing everything away. You need to make the caravan feel like **A Place, A Machine, and A Vehicle** - at the same time.

### 1. Why it looks "pasted on" and how to fix it

Top-down flat is not bad in itself. What reads as cheap is *inconsistent* flatness.

Look at your night screenshot: trees have soft round shadows, rocks have hard little ellipses, the caravan has *no* shadow volume, no thickness, no ground contact. Everything is lit differently. So nothing looks like it's in the same world.

You have 3 viable art directions that keep you in 2D web-tech:

**A. Commit to Flat-With-Thickness - lowest risk**
Keep top-down, but give everything extruded volume.
- Walls are not lines, they are 8-12px thick with a darker side + cast shadow. Roof has an overhang that casts a shadow onto the walls/ground. You instantly get depth for free.
- The caravan base gets a big soft ambient occlusion shadow underneath it, not just wheel ellipses. Things *sit* on the ground.
- Interior floor is darker/recessed than walls. When headlights sweep or aurora happens, warm light pools *inside* windows.
This is how Raft and early Don't Starve sell depth without going 3D. It's just stacked sprites/shaders.

**B. Dollhouse Cutaway - best for "home" feeling**
This is what your Workshop already wants to be. Keep the world top-down, but the caravan itself is always rendered in 3/4 side-cutaway like Sims / Spiritfarer / FTL.

While driving you still see a little cross-section: cat sleeping on the bunk, pilot in cockpit swaying, furnace glowing. Parked, the roof fades and you see the dollhouse. This solves your biggest problem: in the world view I can't see that it's a home. I just see two beige squares. In a cutaway I can.

This is more work but it makes every screenshot a story.

Pick one and enforce it on *everything*: towns, trees, collectibles get the same shadow, same outline weight, same light angle. A quick win: establish one true scale. Right now a tree is the same visual size as your whole house. If 1 caravan cell = 1 person standing, a tree should be 3-4 cells wide with a huge shadow. Shrink the little collectibles, grow the landmarks.

### 2. From Grid Expansion to Scrap Mansion

`[ Lengthen (+column) ] [ Widen (+row) ]` is the most damaging button in the game. It tells the player: "you are editing a spreadsheet."

No one dreams of pressing a button to add a spreadsheet column. They dream of bolting a crooked porch onto Howl's Moving Castle, or hitching a rusty lean-to they found.

Change the fantasy:

**Don't expand the grid. Bolt on irregular modules.**
- Start with 3x2 Timber Frame. To grow you don't "widen", you **Build Alcove / Add Porch / Raise Loft / Hitch Trailer**. Each one has a distinct silhouette and gameplay trade-off.
- Your screenshot already has "Build rear alcove (to 4x2) and adds second window" - that's perfect! Do *only* that. Make every expansion a named, physical thing with a before/after silhouette preview. A 4x2 symmetrical rectangle will always look boring. A 3x2 with a wobbly rear alcove, a side claw arm hanging off, and laundry on the roof looks like *my* junk castle.
- Let players mix materials visibly. Timber frame + scrap-metal alcove + crystal windows = instant "I scrounged this." Don't hide that behind a uniform re-skin.

**Make building physical and situated.**
You shouldn't be able to build while doing 60kph in the dark. Require parking. Play a 3 second animation: jacks down, awning unfurls, your little crew hammers. It sells weight and makes the caravan a place you *arrive* in.

### 3. Make it a Mobile Factory, not Factorio Lite

You are right to not want full belts and inserters. A webgame can't handle that, and it kills coziness. Do this instead:

**A Cell Is A Machine.**
Don't have thousands of tiny pipe items. Each 1x1 tile you place *is* the whole machine: Rock Drill, Spore Digester, Shroom Terrarium, Cargo Crate. That is already working for you.

Then the only puzzle is **adjacent bonuses**, which you already have but it's hidden in text:

> Hot parts speed up smelters, Cold parts cool weapons, Noisy ruins comfort...

This is great! But right now I only see it as bars at the bottom. Make it *visible in the dollhouse*:
- Hot: little heat shimmer, the smelter next door glows faster
- Cold: frost on window, condenser drips
- Noisy: shake lines when engine runs, cat wakes up
- Edge bonus: tools on the outer wall literally poke out and animate - drill extends, vacuum sucks

**Leads = Paint, not Parts.**
Your LEADS tab with Fuel Pipe, Heat Duct, Power Wire as inventory items you have to place like furniture is what makes the Workshop confusing. No one wants to manage inventory of copper wire.

Make them a paint layer:
In Cutaway mode, toggle Power / Heat / Fuel overlay. Drag to paint a connection under the floorboards between two ports. They auto-connect when side-by-side. Now networks are a spatial doodle, not a shopping list. The right panel can then just say: "Power: Furnace -> Bunk (lossy) -> Claw (throttled)" with a little pulsing line on the floor to show the bottleneck.

Keep it to 2-3 networks max. Power + Heat is already enough for interesting tradeoffs. Fuel can be a variant of Power late-game.

### 4. Make it a HOME in 10 cheap details

Scale and depth make it *look* like a place. Details make it *feel* like a place.

You already have the seeds: cat on bed, rainbow flag, potted plant, cozy bunk. Amplify them:

1.  **Lived-in clutter:** A 1x1 should hold 4 micro-props in its quarters. Cup, book, plant, tea light in Dress mode is exactly right - but Dress mode shouldn't be a buried toggle. It should be automatic: click any interior floor quarter to plop clutter. Clutter is not just decor, it gives tiny +Comfort, so players *want* to fill the dollhouse.
2.  **Inhabitants with routines:** That pilot in the cockpit is gold. Add 1-3 crew/pets that actually wander 1 tile, sit, sleep. If Noisy is high, they cover their ears. If Comfort is high, they nap visibly. When you drive, the cat slides a little. This is 5x more "home" than any wall texture.
3.  **Warm interior vs Cold exterior:** This is everything. At night, interior windows should glow amber, exterior is blue-black. When you open the Front Door, light spills out onto the ground. When parked in Rustmoor, you see other houses with lit windows too - scale is sold instantly.
4.  **Exterior storytelling:** Things hanging *off* the house: antenna, flags, drying mushrooms, claw arm, spare tire, smoke stack puffing when Digester is on. The silhouette from the world map should be noisy and asymmetrical, not a brown rectangle.
5.  **Sound and sway:** Soft creak when driving, wind when parked, purr when cat sleeps. A home is acoustic.

### 5. What to do with the Workshop UX

Your screenshots show 5 modes fighting each other: PARTS / CHASSIS / LEADS + Roof Auto/Closed/Cutaway + Edge + Dress + Net Off. That's why players are confused even though it's restrictive.

Consolidate to one WYSIWYG dollhouse:

**Header: just [ Drive ] [ Build ]**
- Drive = world view with cutaway caravan (what you have in night shots but with thickness and interior)
- Build = parked, roof off, big dollhouse. No separate Edge/Dress toggles.

**Inside Build:**
Left 70%: Interactive dollhouse. Hover any tile shows ghost what will happen. Drag parts from right to place. Right-click to remove. Drag on walls to paint/stone. Click floor quarter to add clutter. All with immediate stat preview, not "hover to preview before you commit."

Right 30%: Filtered parts drawer. `My Locker | Buildable | All Designs` is good. Delete the wall of text. Show parts as big icons with 2 stats max: `[Cargo Crate] +40 cargo 1.5wt`. Details on hover.

Bottom bar: Not 6 bars for Speed/Power/Weight/Cargo/Hull/Firepower/Comfort. Pick 3 that define feel: **Weight/Speed, Upkeep, Comfort.** Make them visceral: "This build will be Heavy & Slow but Very Cozy" with a tiny truck icon struggling up a hill.

And fix the Plan vs Craft split: "Plan" (reserve cargo and build on site) vs "Craft to locker" is very confusing in a webgame. Rename to `Queue Build` vs `Buy Blueprint` and make `Queue Build` the primary, happy path. The Supplies & Plans spreadsheet view should be merged into the drawer: if you can't afford it, it shows "Need 12 Wood" with a Go Gather button.

### 6. Spectacle while roaming/idle

You're designing for spectating too. Lean into that:
- Leave trails: dust cloud behind wheels on dirt, snow tracks, grass flattened
- Factory at work is visible from world view: rock drill thumps and throws pebbles, tractor magnet has a pulse ring, spore digester has a rising bubble VFX
- Parked transformation: legs/awnings deploy, doors open, townsfolk walk up to trade, bunting appears in Prosperous towns
- Night is your best feature. Keep it. Make every light source - furnace, bunk lamp, potted plant glow - actually cast light in the world. Let players build a lighthouse house that is beacons at night.

---

**If I had to do one minimal overhaul next week with no art pipeline change:**

1. Add wall thickness + big under-shadow to caravan and keep world shadows consistent.
2. Replace Lengthen/Widen buttons with 3 bespoke expansions (Alcove, Porch, Roof Storage) with silhouettes.
3. Turn Leads into paintable overlays, remove them from inventory.
4. Auto-enable Cutaway while parked and let the cat walk around.

That alone will take you from "big flat board with decals" to "oh, that's *my* little moving apartment."

You’ve built the hard part - the interlocking economies and the cozy towns like Rustmoor that actually react and grow. Now just let the player *see* and *touch* that coziness in the truck itself.

What does your dream final silhouette look like? Is it more junk-castle with chimneys everywhere, or sleek Serenity with a porch and garden on the roof? If you tell me which fantasy you want to push hardest, I can sketch a more specific module set and network puzzle for it.
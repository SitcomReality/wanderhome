# Visual language

**Status:** decided direction (D3, D13); M1 implemented the tokens, icons, shared components,
shell/roof, night balance, paper Workshop and warm-ink world HUD (2026-12-21), and M2 added
the first physical-response pass to the Workshop — lift/settle/magnetise/soft-refusal and
quiet undo, visual only (synthesized sound stays M6). The town,
family, stores and other screens follow in M7.
**Use:** this is the art and interface direction for the Home Rework. The precise scale is
in [scale.md](scale.md); interaction and layout are in [workshop.md](workshop.md).

## The direction

The game's visual identity is **storybook engineering**: chunky miniature objects, warm
timber and cloth, painted metal, copper fittings, soft shadows, restrained texture, and a
little hand-made wobble. It should feel like a place someone assembled, not like a generic
flat-vector app or a browser dashboard.

The old [reference screenshots](reference/screenshots) show the starting point. They are
useful evidence of what reads as wrong; they are not a target. The flatness in those images
is not the problem. The problems are inconsistent projection, absent depth, tiny characters
that do not fit their buildings, and a dashboard sitting beside a hand-drawn world.

## One world, one projection

- Keep the view **top-down**; do not introduce isometric or side-view art. The camera rotates
  the vehicle and the world remains undistorted.
- Add height the same way everywhere: ground contact shadow, wheels/chassis, floor, parts,
  walls, roof overhang, cast shadow. Fixed objects rotate with the home; people, the cat,
  and loose objects stay upright on screen.
- Use one sun/shadow direction, one contact-shadow rule, one material palette, and one light
  model across the vehicle, towns, trees, and world. Windows throw light patches; at night
  warm window light spills onto the ground.
- The world should use the same wall-and-roof material vocabulary as the home. Town
  buildings need not be copies of the home, but they must not look like they came from a
  different game.
- Trees, houses, and landmarks are judged against the scale sheet. The vehicle is not drawn
  at one scale in the Workshop and another in the world.

## The house

The **shell** is the most important asset in the game. It must have a readable front and rear
from its shape alone: bumper, wheels, suspension, headlights, steps, wall thickness, recessed
floor, roof overhang, and a contact shadow. The driver's seat and door should be
recognisable without labels.

The **roof** is a pleasure point, not a lid. The closed roof should visibly carry the home's
personality: roof panels, chimney, skylight, luggage, plants, flag, cables, rain fitting, and
other visible upgrades. It remains attached while travelling; the open roof is a view, not a
different object.

**Parts** should be recognisable by silhouette and material before their label: a bunk from
its blanket and pillow, an engine from its block/flywheel/exhaust, a crate from its slats, a
tank from its rounded vessel. Icons use the same definitions and material language as the
world objects. A part's art and catalogue thumbnail must not be two unrelated drawings.

Materials are local to the piece: timber, scrap plank, tin sheet, riveted iron, and glass
visible per hull tile or wall panel. There is no single house-wide skin. Wear, soot, patina,
and mismatched repairs are welcome when cheap; they should read as history, not random noise.

## The interface fiction

The UI is the home's own paperwork, not a developer console:

- **Workshop:** a warm drafting-table surface. Paper, ink, faint construction marks, title
  block, registration marks, and one spotlight on the home. The title block can read like a
  drawing sheet, but should never become a wall of technical labels.
- **World HUD:** warm-dark ink panels. Modals are paper cards over a dim scrim. Navy console
  panels and default browser gray are out.
- **One accent:** amber is the only interactive accent and the primary-action color. The
  other colors are meanings: clay = heat/danger, slate = cold/fuel, sage = comfort/success.
  Do not let all of them fire at once or compete with the home.
- **One primary action per context:** one filled button, one obvious next action. Secondary
  actions live in details, hover, or a quiet menu.
- **Borders are not structure.** Use tonal surfaces, spacing, and soft elevation first;
  reserve outlines for selection and focus.

### Tokens

Use the review palette as the starting point for the workshop paper surface:

| Token | Value | Meaning |
| --- | --- | --- |
| `paper` | `#F4EBDD` | Workshop base |
| `paper-2` | `#E9DFCB` | Raised/recessed paper |
| `ink` | `#2E2418` | Primary text and line work |
| `ink-muted` | `#6E6152` | Secondary text |
| `amber` | `#E8A33D` | Primary action, power, selected state |
| `clay` | `#C75B3F` | Heat, danger |
| `slate` | `#5B7B8C` | Cold, fuel |
| `sage` | `#7C9A62` | Comfort, nature, success |

The world HUD uses warm dark ink panels derived from the same palette rather than a separate
blue-gray theme. Validate contrast at the actual UI size; contrast and legibility beat a
literal token list.

### Type and icons

- Use the existing system font stack. The build is self-contained and the project has no
  font assets; do not add webfont downloads.
- Use a real scale — roughly 12 / 14 / 17 / 22 / 30 px — with weight and tone for hierarchy.
  Avoid all-caps micro-labels everywhere. Use tabular numerals for changing statistics.
- Replace structural emoji with one drawn icon family: 2 px strokes, round caps, a small
  hand-made wobble, single tint, and 16 / 20 / 24 px sizes. Emoji may remain as expressive
  writing where they are not performing the job of a control.
- Icons must be readable without color and must not depend on a label being present.

### Components and states

Build a small shared set before restyling every screen: button, icon button, toggle/switch,
chip, cost chip, card, tooltip, table row, stat bar, progress/segmented bar, text input, and
scrim/modal. Each needs default, hover, selected, disabled, warning, and error states. Use
one spacing scale (4/8/12/16/24/32) and a small set of radii and shadows.

The `M0`/`M1` visual pass applies these primitives to the Workshop and HUD first. The rest of
the screens follow in M7, after the home's core loop is proven. Do not reskin the whole game
before the vertical slice.

### Layout

The Workshop layout is defined in [workshop.md](workshop.md): top bar, central home, right
context panel/catalogue, bottom stat strip. Visual rules that apply everywhere:

- The home is the largest and most detailed thing on screen.
- Default views do not show ports, full spec sheets, instructions, or debug-like geometry.
- A selected object's actions sit near the object or in its inspector, not scattered down a
  sidebar.
- One instruction or status line at most. Teach through a one-time hint queue and hover
  consequences, not a permanent paragraph.
- Tables use right-aligned tabular numbers, sticky headers, and click-to-expand rows rather
  than six inline controls on every row.

## Motion and sound

Motion is restraint and causality, not particles:

- Micro: 120 ms for hover/press; UI: 180 ms for panels and state; scene: 320 ms for camera
  and large moves; ease-out. Keep one spring-like pop for the cozy, satisfying moments.
- Signature beats: the workshop camera opens from the world, the roof lifts, a held object
  lifts and shadows, a valid socket magnetises, placement settles, a hull section unfolds,
  the crew builds, a harvest reads as one sentence, and a camp unfolds and packs away.
- Do not use screen shake, bloom, or particle storms to replace a clear state change.
- M2's chip/receipt motion honors `prefers-reduced-motion: reduce` by disabling the CSS
  animations/transitions; the canvas rings remain brief and non-blocking.

Sound is synthesized through the existing WebAudio approach: wood creak, wind, cat purr,
hammer, latch, furnace, and short UI blips. Between events, silence is the default. No music
bed is required for this rework, and no audio files are added.

## World presentation

- At normal zoom the vehicle remains recognisable as a home: roof, wheels, chimney smoke,
  warm windows, cargo, attachments. Pull the parked camera closer; let the house have local
  fill at night.
- Reduce headlight length/glare and soften the cones. The warm windows and interior should
  make the home the safest, most legible object in the dark, not the beams.
- Let the world show motion: tracks/dust behind wheels, chimney puffs, a working drill or
  claw, town lights. The home should be readable while simply being watched.
- Quiet the HUD: an intent line with a cancel, at most three fading event items, contextual
  controls, and one-time hints. Move routine messages into the journal.

### Depth and tooltips (M3 playtest fixes, 2026-12-22)

- **The home is always in front of world objects.** The second playtest pass found that
  Y-sorting trees, debris, residents and buildings over the roof read as things sliding over
  the vehicle, not as perspective. The world-body pass now covers nodes, town props,
  landmarks, residents, cats and ground critters, and the house is drawn after it; the
  house's own parts still Y-sort locally. The one exception is the outside player: they
  still sort against the house by base Y, so someone standing south of the home is visible
  in front of it and someone north stays behind it. The occluder fade now applies only to
  that outside player, never to the house.
- **Icons that carry meaning explain themselves.** Every informational icon exposes a
  native tooltip (`<title>`): `Icon` renders one from `title`/`tooltip`, `ResourceIcon` and
  `CoinIcon` always carry one (resource/coin name, or a richer have/need/price on a specific
  row), and rows such as project progress bars, cost chips, work orders, network chips and
  Run rows repeat the row's explanation on the icon. Icon-only controls keep a title/name;
  purely decorative glyphs (for example the project collapse chevron) stay `aria-hidden`
  with no duplicate tooltip. No custom tooltip layer or hover-card dependency was added.

## Implemented in M1

The token layer is in `src/index.css` (`--paper`, `--paper-2`, `--ink`, `--ink-muted`,
`--amber`, `--clay`, `--slate`, `--sage`; the `--ink-*` warm dark scale; `--type-*`,
`--space-*`, `--radius-*`, `--shadow-*`, `--dur-*`, `--ease-out`), with `.surface-paper` and
`.surface-ink` setting semantic variables (`--bg`, `--fg`, `--fg-muted`, `--line`, `--card`,
`--accent`, `--good`, `--warn`, `--bad`, `--hot`, `--cold`, `--info`) plus the `.ui-*`
component utilities.

- **Icons:** `components/common/icons.tsx` is one drawn family (24×24, 2px strokes, round
  caps/joins, currentColor, subtle wobble); `resourceIcons.tsx` adds a glyph for every
  resource plus the coin, using the resource colour only as a subtle tint.
- **Components:** `components/common/ui-kit.tsx` provides Button, IconButton, Switch, Chip,
  Card, Tip, StatBar, ProgressBar, TextInput, KeyCap, SectionLabel, Divider, Row, Scrim and
  ModalShell; `cost.tsx` provides `CostChip`.
- **Surfaces:** the Workshop is a full-window paper drafting table (paper, faint
  construction marks, registration marks, one spotlight on the home); the world HUD is
  warm dark ink cards. Amber is the only interactive accent; the four persistent Workshop
  stats are Speed, Comfort, Cargo and Power (details on demand). Structural emoji are gone
  from these two surfaces; expressive writing/content icons stay where they are not controls.
- **Not yet:** town, family, stores, settings and title screens still use the legacy
  `common/ui.tsx` primitives and their emoji, and the world's quiet-HUD layout/help/menu
  changes wait for M7. No external fonts, images or audio were added.

## Acceptance

- With the UI hidden, a day or night screenshot makes someone want to live in the little
  house.
- The Workshop uses the paper/ink system and the world HUD uses warm dark ink; both use one
  accent and one icon family.
- Every control has one primary action; every state is distinguishable without relying on
  color alone.
- The catalogue, world, and workshop draw the same objects at the same scale with the same
  material language.
- No structural emoji, no new font/image/audio files, no external requests.

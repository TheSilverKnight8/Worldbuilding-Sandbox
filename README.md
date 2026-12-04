# Worldbuilding-Sandbox
A worldbuilding sandbox

**Worldbuilding Sandbox** is a personal, creative worldbuilding app: a map drawn as a fantasy atlas or a painterly map, with entries, regions, diplomacy, a timeline and languages. There is no simulation. It was built in stages from Caleb's spec ([`SPEC.md`](SPEC.md)); the reasoning behind the spec is in [`docs/concept-rethink.md`](docs/concept-rethink.md), and the builder's choices are written down in [`docs/decisions.md`](docs/decisions.md).

It is an installable web app (PWA) for Chrome on a computer (Mac or Windows), hosted on GitHub Pages. Everything runs in the browser. Worlds are saved in the browser on your computer and nowhere else.

## What is in it

| Area | What it does |
| --- | --- |
| Worlds | Up to 3 worlds. Create one (it asks for a name), open it, rename it (click its name in the header while it is open), delete it (asks to confirm). Creating or importing a fourth is refused with a message to delete one first. |
| Saving | Changes save by themselves half a second after the last edit, in the browser's storage (IndexedDB). The header shows Saving / Saved. The app asks Chrome to keep its storage even when the disk runs low; Home says whether Chrome agreed. |
| Export and import | Export saves a world as one file (`<name>.world.json`), images and map included. Import adds a world from such a file. Files carry a format version, so files exported today still open after the app changes. |
| Map | Set the map's size in kilometers. It is made of 16,000 irregular polygons. Start from open water, or **generate** a map (amount of land, continents or islands, how mountainous, climate, and how much land reaches the map's edges, from sea all round to land running off the map) with land, elevation, lakes, terrain icons, rivers and biomes: preview it in either look, generate again until you like one, and keep it. Either way, draw land and water with a brush or fill; undo and redo. A readout gives positions in km. |
| Two looks | **Atlas**: a fantasy atlas in ink on parchment, a pale sea and darker olive-tan land, matched to a Nortantis map of Caleb's; biomes show only through icons. **Painterly**: a colorful painted map, blue sea, biome colors blended softly, the same icons in color. Toggle over the map's top-right corner; remembered per world on this computer. The diplomacy web and the timeline are always drawn in the atlas style. |
| Biomes | Starts with a short list of broad biomes (forest, pine forest, jungle, grassland, desert, swamp, tundra, ice). Each has a color and a set of icons (trees, pines, palms, cacti, shrubs, grass, dunes, reeds, or none) drawn in code. Paint them on land with a brush or fill; add, rename, recolor, change icons, delete. |
| Elevation | Every land cell has a height in meters (new land starts at 100 m). Paint it with Set, Raise, Lower and Smooth; the coast stays as painted. Terrain icons placed by hand shape it; the elevation itself places no icons. The readout shows the height under the mouse; the **Elevation** overlay colors land by height, with contour lines and a key. |
| Regions | Paint nations, cultures and factions on the land, each on its own overlay, with a brush or fill, as in Nortantis; undo and redo. Each has its own color on the map. Switch any overlays on over the map: a light wash of each region's color with a line along the borders (nations solid, cultures dashed, factions dotted). Their pages show the land painted for them, in km². |
| Rivers | Rivers run along the borders between polygons, as in Nortantis, drawn with the same wiggle as the coasts. **Draw** a river from its source to its mouth (it is moved onto the borders nearest your stroke), or **Route downhill**: click where it starts and the app runs it down the heightmap to the sea, a lake, the map's edge or another river. Rivers narrow toward their source and widen where others join them, and are drawn on land only. **Select** a river to set its width at the mouth, make it flow the other way, or delete it. Lakes are water painted inside land. Where a river goes over a cliff, a waterfall appears (at the shore it falls into the sea or the lake); rivers widen up to a waterfall and narrow again below it. Undo and redo. |
| Cliffs | Cliffs run along the borders between polygons, like rivers. **Draw** one by dragging along where it runs (it is moved onto the borders nearest your stroke; the drop is on the right of the way you drag, and a stroke that ends where it began makes a ring). Where the drop faces you, its rock face hangs below the rim; where it faces away, only the rim shows. The face hides what is behind it, and the ground on the high side is raised by the drop. **Select** a cliff to set its drop, turn the drop the other way, or delete it. Undo and redo. |
| Icons | Drawn in code in an ink style matched to a Nortantis map of Caleb's: mountains, hills, volcanoes and plateaus after the bonus art pack for Nortantis, plants after the FA01-Temperate pack (style references only; no pack art is used). **Place** single icons by hand, one per polygon as in Nortantis (clicking a polygon again rerolls its icon's drawing; another kind replaces it): mountains, hills, volcanoes (sized by their polygon) and plateaus, which shape the ground around them, trees, palms, cacti, shrubs, grass, dunes and reeds, waterfalls, and settlements (farm, village, town, city, walled city, castle, port, ruins), each settlement with its own roof color on the painterly map. **Select** any icon, a biome's plants and the waterfalls on rivers included, to move, resize or delete it; one of the app's own then stays as you leave it. Waterfalls fall toward any of 8 directions, each drawn as seen from that side. Undo and redo. Terrain and plants are put on with a **brush**, as in Nortantis: every polygon the brush passes over that has no icon yet gets one (terrain, in its middle) or several plants scattered over it (as many as the **Density** says); settlements and waterfalls are placed one click at a time. |
| Roads | **On polygons**: drag along where a road runs; it goes through the middles of the polygons you drag over, where settlements stand, as in Nortantis. **Freehand**: click its points anywhere. Roads are drawn in dashes. Bridges appear where a road crosses a river, a tunnel (with a mouth at each end) where it runs under a mountain or volcano, a mountain pass between rock walls where it runs among mountains, and switchbacks where it goes down a cliff's face. **Select** a road to set any stretch by hand: a bridge over a lake or the sea, a fortified road with walls and towers, or any other kind; drag along it to mark a stretch. **Maritime** routes (pick Road or Maritime before drawing) run over the sea and lakes and along rivers, as boats went: dragged, they go through the middles of the water polygons and follow a river's own line; where one crosses other land (round a waterfall, or from one waterway to the next) it runs straight across, the boat carried. They are drawn in longer, finer dashes. **Routes**, over the map's top-right corner, shows or hides roads and maritime routes (remembered per world; always shown in Roads mode). Undo and redo. |
| Decorations | A compass rose, ships (a galleon, a cog, a longship, a sailing boat, each facing east or west) and a scale bar that measures the map in kilometers and miles, drawn in code. **Place** one anywhere on land or sea; **Select** one to move it, resize it, change a ship, or delete it. Undo and redo. |
| Text | The kinds of text Nortantis has (title, region, mountain range, other mountains, city, lake, river, road), each in its own font, bundled with the app. **Add** text with a click, or drag along a line for text that follows it, then type its words beside the map. **Select** text to move it, change its words (several lines), kind, size and turn, make curved text straight, or delete it. A soft paper-colored edge keeps it readable over icons. Undo and redo. |
| Nodes | An icon or a piece of text can stand for an entry (a settlement, landmark, feature, info node or group). In **Nodes** mode, click one to link it to a new entry or one that exists, open its entry, or unlink it; small marks show which items are nodes. A node moves and is deleted with its icon or text. |
| Hover | What the tool works on is outlined under the mouse: every polygon a brush reaches (painting, the icon brush, the erase brushes), with no circle, as in Nortantis; the polygon under it for Fill, a single-click icon and roads on polygons; and the polygon edge under it in Rivers and Cliffs. Text, Decorations, Nodes, freehand roads and Select outline nothing. |
| Erase | Icons, Rivers, Cliffs, Roads, Text and Decorations each have an **Erase** brush for what that mode draws: Icons erases icons of any kind (a biome's plants too); Rivers, Cliffs and Roads take away each river, cliff or road (or maritime route, with Maritime picked) the brush touches, whole. One stroke is one undo step. |
| Water over icons | Painting water over land takes away the icons standing there; undo brings back the land and the icons together. |
| Export the map | **Export**, over the map's top-right corner: save the whole map as a PNG image, in the look shown and with what is shown (text, roads, decorations, and any region or elevation overlays switched on), 2,000, 4,000 or 8,000 pixels wide; or save a heightmap of it, a grey PNG at the same width: black is sea level, white the highest point (its height is in the file name), the sea and lakes black. |
| Languages and names | A language's rules (sounds, sounds to avoid, syllable patterns, stress, example names, and endings or words for each kind of name) make names for settlements, nations, features and people, with the stressed syllable accented, and score how well any name fits. On its page, make names of a kind and check a name; under a settlement's, nation's, feature's or culture's name, see how well it fits its culture's language and pick from suggestions. |
| Timeline | A world's fourth view: one master timeline of events (a date to the day, BC included, an optional end for those that span time, and the entries involved) and ages (named spans of dates, which may overlap). Shown, in the atlas style, as a line you drag and zoom, from millennia down to days, or as a list; ages open and close to show or hide the events dated inside them. Founding dates of settlements and nations can be shown too. Events and ages are entries, and every entry's page lists the events it is involved in. |
| Diplomacy | A world's third view: drawn in the atlas style: every nation, culture and faction at the middle of its painted region on a faded atlas of the map (ones not painted at the side), with their diplomacy strands as lines in inks colored by type (Allied, Friendly, Neutral, Tense, Hostile, At war, Trade partner). Drag from one to another to add a strand; click one or a line to see it, change its type or delete it; filter by kind and type. Strands are entries too, called by their sides, and nation, culture and faction pages list their relations and can add one. |
| Entries | A world's second view (**Map**, **Entries**, **Diplomacy** and **Timeline** in the header): settlements, nations, cultures, languages, factions, features, landmarks, roads, info nodes, groups and biomes, each with its fields (eras, dates to the day, BC included, kinds you can add to), free write with simple formatting, links to other entries (type [[), a list of what links to it, and a gallery of images with a cover. Search names, text and fields; filter by type and by field. Pages follow the atlas or painterly look, the same as the map. Entries with nodes list them under **On the map**, each with **Show on the map**; settlements, landmarks and features show the biome and elevation at their spot, and the list can be filtered by that elevation. |

All eleven stages of the spec's build order are built. Added after them, at Caleb's request: the atlas style for the diplomacy web and the timeline, and exporting the map as an image and a heightmap.

### Map controls

| Do | How |
| --- | --- |
| Change what you are working on (land, biomes, elevation, regions, rivers, cliffs, roads, icons, text, decorations, nodes) | The **Mode** dropdown at the toolbar's left |
| Brush, fill, move the map | `B`, `F`, `H` (or hold `Space` and drag, or drag with the middle button) |
| Swap land and water (and go back to painting land) | `X` |
| Brush size | `[` and `]`, or the slider |
| Zoom | Mouse wheel (or trackpad pinch) |
| Undo, redo | `Ctrl+Z`, `Ctrl+Shift+Z` (or `Ctrl+Y`) |
| Pick land, water, a biome or a height from the map | `Alt`+click |
| Icons mode: place, select or erase | **Place** / **Select** / **Erase** in the toolbar (terrain and plants are placed with a brush; plants have a **Density**) |
| Icons mode: delete the selected icon, let go of it | `Delete` (or `Backspace`), `Escape` |
| Rivers mode: draw, route or select | **Draw** / **Route downhill** / **Select** in the toolbar |
| Rivers mode: delete the selected river, let go of it | `Delete` (or `Backspace`), `Escape` |
| Roads mode: on polygons, freehand or select | **On polygons** / **Freehand** / **Select** in the toolbar |
| Roads mode, freehand: finish, take back a point, drop the road | Double-click or `Enter`, `Backspace`, `Escape` |
| Roads mode: delete the selected road, let go of it | `Delete` (or `Backspace`), `Escape` |
| Decorations mode: place or select | **Place** / **Select** in the toolbar |
| Decorations mode: delete the selected decoration, let go of it | `Delete` (or `Backspace`), `Escape` |
| Text mode: add or select | **Add** / **Select** in the toolbar |
| Text mode: delete the selected text, let go of it | `Delete` (or `Backspace`, outside the words box), `Escape` |
| Nodes mode: let go of the picked item | `Escape` |

## Run it on your computer

Needs Node.js 20.19 or newer.

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173) in Chrome.

### Automated tests

```bash
npx playwright install chromium   # once: the browser the tests use
npm test
```

The tests in [`tests/`](tests) start the app themselves and work it in Chrome as you would (worlds, the map and its tools, entries, the diplomacy web, the timeline, names, file formats, export), each in a fresh browser profile, so your own worlds are never touched. On GitHub they run on every push ([`.github/workflows/check.yml`](.github/workflows/check.yml)), and a push to `main` is published only when they pass.

## Put it online (GitHub Pages)

1. The repository must be **public** (Pages is free for public repositories). Only the code is public; your worlds stay in your browser.
2. **Settings > Pages > Build and deployment > Source**: choose **GitHub Actions**.
3. Push to `main`. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) checks the app (type check, build, automated tests), then builds and publishes it to `https://<your-username>.github.io/<repo-name>/`.

To install it: open the site in Chrome and use the install button in the address bar.

## Where your worlds are

In Chrome's storage for the site's address, on this computer only. The address matters: the published site and `localhost` have separate storage, and so do different browsers or Chrome profiles. To move a world from one to another, export it and import it there.

Clearing Chrome's site data for the address deletes the worlds stored there. An exported file is a full copy of a world, images and map included.

## Project layout

```
src/
  lib/world/     world shape (records, fields, blobs, map), entry types and fields, format version, export and import files
  lib/map/       polygons, noisy edges, coastlines, biomes, elevation and terrain, rivers, cliffs, roads, icons, text, nodes, decorations, both looks, the painting tools, the map generator
  lib/map/art/   the icons' and decorations' drawings, in code (terrain, plants, waterfalls, settlements, compass rose, ships, scale bar)
  lib/           browser storage (IndexedDB), app state and autosave
  map/           map setup (open water or generated, with a preview), map editor, map canvas, biome, rivers, cliffs, roads, icons, text, decorations and nodes panels
  entries/       the Entries view: list, search and filters, entry pages, free write, field editors, images
  pages/         Home (the world list), World
  components/    app frame, dialogs, shared pieces
  graphics/      app icon, Croswell Industries logo
docs/            the builder's decisions
tests/           the automated tests (Playwright)
```

Built with React, TypeScript, Vite, Tailwind CSS, vite-plugin-pwa and d3-delaunay (for the polygons). Headings use Norwester by Jamie Wilson (SIL Open Font License, `src/assets/fonts/`). Map text uses Cinzel Decorative, Cinzel, IM Fell English and IM Fell English SC (SIL Open Font License, from the `@fontsource` packages).

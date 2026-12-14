# Decisions made by Claude Code

The spec leaves most of the implementation to Claude Code ("Most implementation is left to code's judgement"). Each choice is written down here so Caleb can read it, test it and change it. Anything about *what* the app does that is not here or in `SPEC.md` was asked first.

`SPEC.md` was rewritten in November 2026 (version 2): the simulation is gone, and the app is a creative worldbuilder. The questions and answers behind it are in `docs/concept-rethink.md`. Choices below that only made sense for the first version have been removed.

## Build stages

The build order is in `SPEC.md` ("Build order"), agreed with Caleb: 11 stages, macro to micro, with a test checkpoint after each.

1. Foundation **(done)**, then the cleanup of simulation leftovers **(done)**.
2. Polygon map and the atlas look **(done)**.
3. Biomes and the painterly look **(done)**.
4. Elevation and terrain icons **(done)**; the map icons were redrawn during it.
5. Rivers, lakes and waterfalls **(done)**; cliffs and waterfalls got a drawing for each direction during it.
6. Random generation **(done)**.
7. Entries **(this stage)**.

The first version's Stage 2 (a painted square grid, branch `stage-2-map`) is not merged; the polygon map replaces it. The branch is kept for reference.

## Caleb's answers used here

| Question | Answer |
| --- | --- |
| App name | Worldbuilding Sandbox. |
| Devices | Chrome on a computer only (Mac and Windows, from the rethink). |
| Data structure | The shape under "Data structure" below. |
| Importing a world when all 3 slots are full | Refuse, and ask to delete a world first. |
| Everything about the version 2 direction | See `docs/concept-rethink.md`. |
| Atlas sea (Stage 2 checkpoint) | A lighter or darker brown, not blue. (Darker brown chosen; replaced in Stage 4, below.) |
| Atlas sea, land and coast (Stage 4) | Match Caleb's own Nortantis map: pale sea, darker olive-tan land, a dark band just inside the coast, no wave rings. |
| Painterly sea (Stage 3) | Blue. |
| Starter biomes (Stage 3) | Fewer, simpler: a short list of broad biomes. |
| Edges between biomes on the painterly map (Stage 3) | Soft, blended. |
| Placing icons (Stage 4) | Besides brushes, a way to place single icons, trees and other non-mountain icons included. |
| Hover (Stage 4) | The polygon under the mouse is outlined. |
| Elevation and the coast (Stage 4) | Elevation is for land only; the coast stays where it was painted. Lowering stops at sea level, and raising the sea does nothing. |
| Cliffs, canyons and valleys (Stage 4) | Single icons you can rotate. (Valleys, passes and canyons were later dropped, below; in Stage 5 turning gave way to a drawing per direction; after Stage 7 cliffs became lines along polygon borders, below.) |
| Mountain size (Stage 4) | Close to Nortantis's, which are bigger than the first ones drawn here. |
| Icon art (Stage 4) | The first code-drawn icons did not look right. Caleb's own Nortantis map is the reference for the whole look. Mountains and hills in the style of the free bonus art pack for Nortantis; every other icon in the style of the FA01-Temperate pack. Icons drawn in code after comparing with AI images (Canva), with heavier shading, slightly thicker lines and rounder peaks; then a little lighter. Caleb will ask for custom icons once the first pass is done. |
| Terrain icons kept (Stage 4) | Mountains, hills, volcanoes, plateaus and cliffs. Valleys and passes are not needed; canyons dropped for now (cliffs cover a drop). |
| Cliffs (Stage 4) | One side only: a tall drop. North-facing cliffs show no face. No inked sides, so cliffs placed end to end join. Caleb chooses each cliff's shape (even, fading out to one side, or broken). (Shapes went with the cliff icon after Stage 7.) |
| Scaling (Stage 4) | Each icon can be sized on its own, the app's own icons included: selecting one takes it over as an icon placed by hand. |
| Sizes (Stage 4) | Mountains 5.5 cell spacings wide, each sized by its polygon as in Nortantis, varying as much as there. Plants half their first size next to the terrain. |
| Icons from elevation (after trying Stage 4) | Taken out: placing a mountain raised the ground and the app then drew more mountains around it. The elevation and heightmap stay (painting, readout, overlay, and icons placed by hand shaping the ground); only icons placed by hand are drawn. `SPEC.md` updated to match, at Caleb's request. |
| Cliff size (after trying Stage 4) | A little smaller by default. |
| Rivers drawn by hand (Stage 5, the spec's open item) | Both: draw one exactly where wanted, or click a source and let the app route it downhill. `SPEC.md` updated to match (with the lakes, waterfalls and 8 directions below) and the open item closed, at Caleb's request. |
| Waterfalls (Stage 5) | Both: one appears by itself where a river crosses a cliff, and they can be placed by hand. |
| Lakes (Stage 5) | Stay painted water inside land. |
| Where generation is offered (Stage 6) | At setup only: start from open water or a generated map; generate again as often as wanted before keeping one, then edit by hand. |
| Generation settings (Stage 6) | All four: amount of land, continents or islands, how mountainous, climate. |
| Generated terrain icons (Stage 6) | Like icons placed by hand: stored, movable, resizable, deletable, shaping the elevation; nothing redrawn from the elevation. |
| What generation places (Stage 6) | Besides land, elevation, rivers and biomes: mountains and hills, volcanoes, plateaus and cliffs, and lakes. `SPEC.md` updated with these Stage 6 answers, at Caleb's request. |
| Entry types now (Stage 7) | Settlement, nation, culture, language, faction, feature, landmark, road, info node, group and biome now; timeline events with Stage 10, diplomacy strands with Stage 9, placing entries on the map with Stage 8. |
| Reaching entries (Stage 7) | A world has two views, switched in the header: Map and Entries. |
| Free write (Stage 7) | Simple formatting: headings, bold, italic, lists and quotes. |
| Links (Stage 7) | In the text (type [[ and pick an entry), plus a list on each entry of what links to it. |
| Technology level (Stage 7) | Named eras, in order, so it can be filtered as a range. |
| Kinds and types (Stage 7) | A starter list you can add to: a value typed in is offered afterwards in that world. |
| Dates (Stage 7) | The real-world calendar to the day; years before 1 allowed (BC). |
| Images (Stage 7) | A gallery with a cover. `SPEC.md` updated with these Stage 7 answers, at Caleb's request. |
| Polygon sizes (after Stage 7) | More varied: as Nortantis's (one evening-out pass instead of two), for maps made from now on (each map keeps the polygons it was made with). |
| Icon size and polygon size (after Stage 7) | Mountains, hills and volcanoes follow their polygon's size more strongly, and ones placed by hand are sized by their polygon too. |
| Placing icons (after Stage 7) | As in Nortantis: an icon goes to the middle of the polygon clicked, one per polygon. Clicking a polygon that already has one rerolls its drawing; placing another kind there replaces it. A polygon that a neighbor's icon only reaches over can take its own, the one in front drawn on top. `SPEC.md` updated with these three answers, at Caleb's request. |
| Rivers along polygon borders (asked during Stage 7) | All rivers follow polygon borders, with the coastline wiggle, as in Nortantis: routed and generated ones, and drawn ones snapped to the nearest borders. Rivers already saved move onto borders when a world opens. Done after Stage 7. |
| Cliffs and waterfalls (after Stage 7) | Caleb found them looking wrong: the river showed through the cliff in front of it, waterfalls did not meet their river, faces were too straight, and north-facing cliffs should have no marks beyond the rim. A river below a waterfall should leave it the way the waterfall faces, only when the river is made (rivers already on the map are left alone). |
| Cliffs along polygon borders (after Stage 7, Caleb's idea) | Cliffs are lines along polygon borders, stored like rivers, instead of icons; waterfalls appear where a river goes over one. Made by hand like a river (snapped to the nearest borders, the drop on one side, with a button to turn it). Cliff icons on saved maps are removed. |
| Waterfalls into water (after Stage 7) | Yes: a river reaching the sea or a lake over a cliff falls into the water. The generator also puts some cliffs along shores. |
| Waterfall width (after Stage 7) | Waterfalls were much wider than their rivers: they are thinner now, and rivers widen up to a waterfall and narrow again after it. `SPEC.md` updated with rivers and cliffs along borders and these waterfall answers, at Caleb's request. |
| Directions (Stage 5) | Cliffs in all 8 compass directions, each a drawing of its own (turning the south-facing drawing tipped its face sideways), chosen with 8 buttons; cliffs already placed at other angles are drawn as the nearest. Waterfalls in all 8 too, and one appears at every cliff a river crosses, facing away included (lip and mist only). (Cliffs along borders replaced the cliff drawings after Stage 7; waterfall icons keep their 8 directions.) |

## Platform

| Item | Choice | Why |
| --- | --- | --- |
| Stack | React, TypeScript, Vite, Tailwind CSS, vite-plugin-pwa, react-router. Same versions as Synth Studio and Stickman Arena. | Same family as the other projects. |
| Hosting | GitHub Pages, published by `.github/workflows/deploy.yml` on every push to `main`. | Spec. |
| Public repository | Free GitHub Pages needs a public repository. Only the code is public; worlds never leave the browser. | Fits "private". |
| Size | GitHub Pages allows a published site of up to 1 GB, with a soft limit of 100 GB of bandwidth a month (GitHub Docs, checked November 2026). The Stage 1 build is about 0.7 MB. | Art is drawn in code (spec), so it adds no image files. |

## Storage (Stage 1)

| Item | Choice | Why |
| --- | --- | --- |
| Where worlds live | IndexedDB, in this browser on this computer. | The spec says local browser storage. localStorage only holds text and is much smaller; images and map data need room. Chrome lets one site use up to about 60% of the disk (MDN). |
| Layout | Three stores: `worlds` (the list Home shows), `docs` (each whole world, without its images), `blobs` (images and other binary data, keyed by world ID and blob ID). | Home does not have to load whole worlds. A world's blobs can be found or removed together, and two worlds can never clash. |
| Autosave | Half a second after the last change, and at once when the app is hidden or closed. If the window closes during a save, Chrome asks first. The header shows **Saving** / **Saved**, or **Could not save. Try again** (click to retry). | Same as Synth Studio. |
| Keeping the storage | The app asks Chrome for persistent storage (`navigator.storage.persist()`) whenever there is at least one world. Chrome decides on its own whether to agree. Home shows, in one line, whether it has agreed and how much space the app uses. | Without it, Chrome may clear a site's storage when the disk runs low. The spec says no backup reminders, so the line only states the fact. |
| The same world in two tabs | Only one tab or window can have a world open (Web Locks API). A second one says the world is open in another window. Different worlds can be open in different tabs. | Two copies of one world open at once would each save over the other's changes. |

## Worlds (Stage 1)

| Item | Choice |
| --- | --- |
| Slots | 3, oldest first, so each world keeps its place. An empty slot is a **New world** button. |
| Create | Asks for a name, then opens the new world. |
| Delete | Asks to confirm ("This cannot be undone"), then removes the world and all its images from the browser. |
| Rename | Not built. The spec names create and delete only. |
| Inside a world | A full-screen work area (like Synth Studio's editors) with a slim stripe and the C mark at the bottom. Until Stage 2 it only shows the world's name and creation date. |

## Export and import (Stage 1)

| Item | Choice |
| --- | --- |
| File | One file per world, named after it: `<name>.world.json`. JSON text with `format`, `version`, the export date, the world, and its images (as Base64 text, which makes them about a third bigger in the file than in storage). |
| Where it goes | Chrome's downloads (the Downloads folder, or wherever Chrome asks, if it is set to ask). |
| Reading a file | Checks the format and version. A file from a newer version of the app is refused with the reason. A damaged record is skipped rather than refusing the whole file. |
| All 3 slots full | Refused, with a message to delete a world first (Caleb's answer). Creating a fourth world is refused the same way. |
| The same world already in the app | An imported world keeps its ID. If that ID is already in the app (for example, the same file imported twice), the import becomes a separate copy with a new ID and the same name. |

## The polygon map (Stage 2)

The spec left two things to this stage: the drawing technology and the number of polygons. Both are below, for Caleb to test.

### Setting it up

| Item | Choice | Why |
| --- | --- | --- |
| Size | Width and height in km, typed in; the area shows in km². Each side 10 to 40,000 km. The long side may be at most 4 times the short side. | Spec: size in km. Very long, thin maps would squash the polygons. |
| New map | All water; Caleb draws the land. | Spec: start blank. (Random generation is Stage 6.) |
| Polygons | **16,000 per map.** Random points, their Voronoi cells (d3-delaunay 6.0.6, ISC license), evened out with one round of Lloyd relaxation, as Nortantis does, so they vary in size as much as Nortantis's (spread 0.26; maps made before used two rounds, spread 0.22, and keep their polygons). Making them takes about half a second. | Nortantis allows 2,000 to 32,000; 16,000 is in the middle. Caleb to judge whether drawing feels fine enough. |
| Stored polygons | The polygons themselves are stored with the world (about 1.15 MB), not a random seed. | Spec: later changes to the generator never change an existing map. |
| Map units | Positions are in map units, with the long side 1,000 units. Kilometers come from the map's size. | Drawing and the polygons do not depend on the km size. |
| Land | One byte per cell (land or water), saved with the world in the same step as the rest of it. | |

### Coastlines

| Item | Choice |
| --- | --- |
| Noisy edges | Written for this app from Amit Patel's published idea (Red Blob Games): each straight edge between a land cell and a water cell becomes a wiggly line that stays inside the shape made by the edge's ends and the two cell centers (reaching halfway toward each center), so neighboring wiggles never cross. About 8 points per edge. The wiggle is seeded by the map's own seed, so it is the same every time. |
| Coast tracing | Every land/water edge, chained into loops. Outside the map counts as water, so land touching the map's edge still fills; but there is no ink along the map's border. Lakes are holes in the land. Takes about 6 ms, so it is redone on every brush dab. |

### Drawing the atlas

| Item | Choice | Why |
| --- | --- | --- |
| Technology | The browser's 2D canvas. | Inked lines, textures, icons and lettering (later stages) are what it is built for; it draws like a printed map. |
| Sizes | In map units, so the look scales like a printed map when zooming. Thin lines never get thinner than about one screen pixel. | |
| Paper | A parchment texture made in code (soft blotches from layered smooth noise, plus grain), repeated seamlessly. | Spec: art drawn in code. |
| Sea | Pale: about #d8c5a6, multiplied over the paper, with a thin soft shadow just off the coast. No wave rings. | Matched to Caleb's own Nortantis map (Stage 4). Before that: a darker brown than the land with 3 wave rings (Caleb: brown, not blue, at the Stage 2 checkpoint). |
| Land | A darker olive tan (about #b7a97e), multiplied over the paper, darker still in a soft band about 5 units wide just inside the coast. Icons are filled with a tone a little lighter than the land. | Matched to Caleb's map (Stage 4): there the sea is lighter than the land. Measured: land #b6a87d against #b7a97e there, sea #d7c4a5 against #dac7a7. |
| Ink | The coastline in dark brown ink, 0.75 units wide; a frame around the map. | |
| Speed | A full drawing took about 125 ms in the test browser, which has no graphics card. While a brush stroke is under way, a quick drawing (paper, sea, land, ink; no shading) takes about 15 ms; the full drawing follows when the stroke ends. While zooming or panning, the last drawing is moved and scaled, and the full drawing follows 0.1 s after it stops. | Smooth on any computer; a computer with a graphics card draws faster. |

### Tools

| Item | Choice |
| --- | --- |
| Land or water | A switch; **X** swaps. **Alt+click** picks land or water from the map. |
| Brush | Paints every cell whose center is under the brush (and the cell under the cursor, even for the smallest brush). Size shown as the brush's width in km; the slider runs from about half a cell to a fifth of the map's short side (or **[** and **]**). |
| Fill | Fills the connected land or water you click (cells sharing an edge). |
| Undo | **Ctrl+Z**, redo **Ctrl+Shift+Z** or **Ctrl+Y**; the last 100 strokes or fills while the world is open. |
| Moving around | Wheel zooms around the cursor (Ctrl+wheel and trackpad pinch too, without zooming the page). Drag with the middle button, the hand tool (**H**) or **Space** held. A button fits the map in the window. |
| Readout | Under the map: the position in km east and km south of the map's top-left corner, land or water, the map's size, the zoom. |

### Format

- Format version **3** adds the map. Stage 1 worlds (version 1) open to map setup. Worlds from the abandoned square-grid branch (version 2) drop that grid map and its ocean biomes, keep any land biomes, and open to map setup.
- If a map's stored land cannot be read, it is reset to water with a notice; if its polygons cannot be read, the world opens to map setup with a notice. Neither crashes.

## Biomes and the painterly look (Stage 3)

### Biomes

| Item | Choice |
| --- | --- |
| Fields | Name; **color** on the painterly map (Caleb's choice per biome); **icons** on the map. Land only. |
| Starter list | Forest (leafy trees), Pine forest (pine trees), Jungle (jungle trees), Grassland (grass tufts), Desert (dunes), Swamp (reeds), Tundra (no icons), Ice (no icons). Added once per map, and only if the world has no biomes yet, so deleting them all does not bring them back. All can be renamed, recolored, given other icons or deleted. |
| Icon sets | Leafy trees, pine trees, jungle trees, cacti, shrubs, grass tufts, dunes, reeds, or no icons. |
| Limit | 255 biomes per world (the grid stores one byte per cell). |
| Deleting | Asks first; land painted with it goes back to no biome. It also clears the undo history, which could otherwise paint the deleted biome back. |
| Old maps | A Stage 2 map (format 3) opens with the starter biomes and an empty biome grid. Format 4 adds the biome grid and the biome slots (which biome each grid number means). |

### Painting

| Item | Choice |
| --- | --- |
| Modes | **Land & water** or **Biomes**. Picking a biome in the panel switches to Biomes. **X** switches back to land and water and swaps them. |
| Biome brush | Paints only land cells; water cells under the brush are left alone. **No biome (erase)** clears biomes. |
| Biome fill | Fills the connected land cells (sharing an edge) that have the same biome as the one clicked. On water it does nothing. |
| Water over biomes | A cell turned to water loses its biome (biomes are for land). Undo brings back both. |
| Alt+click | In Biomes mode, picks the biome under the cursor. |

### Icons (drawn in code)

| Item | Choice | Why |
| --- | --- | --- |
| Drawing | Drawn in code; redrawn in Stage 4 in the style of the FA01-Temperate pack (see "The icons" under Stage 4). Ink for the atlas; colored for the painterly map. | Spec: art drawn in code, as a swappable set. |
| Placement | A few per land cell, jittered around the cell's center, the same every time (seeded by the map and the cell): 4 per cell for leafy and pine trees, 3 for palms, 2 for shrubs and reeds, fewer for grass, cacti and dunes (Stage 4, when the plants got smaller). Cells on the coast get one smaller icon at their center (dunes none), so icons stay off the water. Drawn top to bottom, so nearer icons overlap farther ones. | Like Nortantis's forests. |
| Size | Widths in cell spacings (Stage 4, half their first size next to the terrain): leafy tree 0.55, pine 0.6, palm 0.58, cactus 0.48, shrub 0.37, grass 0.36, reeds 0.43, dunes 1.2. | Caleb: the terrain should be larger next to the plants. |
| Too small to read | Icons narrower than a few screen pixels are not drawn: trees below 4 px, palms and cacti 5, shrubs 7, grass and reeds 8, dunes 9. While a brush stroke is under way, icons under 8 px are left out until it ends, so painting over a big forest stays quick. | Tiny grass turned into dark specks across the whole land. |

### The painterly look

| Item | Choice |
| --- | --- |
| Sea | Blue (Caleb), lighter along the coast (a soft band about 14 units wide). |
| Land | Each cell in its biome's color, blended softly into its neighbors (a blur of about 2.4 map units); land with no biome is a pale ochre. Water cells next to land take that land's color in the hidden color picture, so the blending never pulls a pale fringe into the coast. |
| Paper | The parchment texture shows through the paint (multiplied at 45%), so it reads as paint on paper. |
| Coastline | A thin dark blue-grey line. No wave rings. |
| Icons | The same icons as the atlas, in color. |
| Speed | The biome colors are kept in a picture that is repainted only where land or biomes change, so painting stays quick. In the test browser (no graphics card) a full painterly drawing took about 50 ms and an atlas drawing about 120 ms. |

### The look toggle

| Item | Choice |
| --- | --- |
| Where | **Atlas / Painterly** over the map's top-right corner (moved there in Stage 4, see "Editor layout"). |
| Remembered | Per world, on this computer (not part of the world, so not in exports). Entry pages will follow it (Stage 7). |

## Elevation and terrain icons (Stage 4)

### Elevation

| Item | Choice |
| --- | --- |
| Stored | One height per cell, in whole meters from 0 to 9,000. Land only; water reads 0. |
| New land | Starts at 100 m (low plains). |
| The coast | Elevation never turns land into water or water into land (Caleb): lowering stops at 0 m, and the elevation brush does nothing on water. |
| Brush | **Set** (an exact height), **Raise** and **Lower** (meters per dab at the brush's center, fading to nothing at its rim), **Smooth** (moves heights toward the average of their neighbors). There is no elevation fill. |
| Alt+click | In Elevation mode, picks the height under the cursor into Set. |

### The icons (drawn in code, matched to Caleb's map)

| Item | Choice | Why |
| --- | --- | --- |
| Style | Mountains, hills, volcanoes, plateaus and cliffs in the style of the bonus art pack for Nortantis: bold, slightly uneven ink outlines open at the bottom, rounded tips, close hatching on the shaded right faces and loose strokes on the lit left faces. Trees, palms, cacti, shrubs, grass, dunes and reeds in the style of the FA01-Temperate pack: bold outlines, flat shading in two tones on the shadow side. | Caleb's picks. The packs were only looked at for style; nothing was copied, traced or shipped. The art is the app's own code (`src/lib/map/art`), so the repository's license is unaffected. |
| Why code, not images | AI images (Canva, with three bonus-pack mountains as references) came closest to the pack's look, but repeated one shape, came only as small previews here, and each would have needed downloading by hand. | Caleb compared both and chose the code-drawn ones. |
| Variety | 16 mountain drawings (3 of them spires), 12 hill, 8 volcano, 8 plateau, 8 cliff; 8 to 12 of each plant. Mountains are a main peak with lower peaks behind and smaller ones in front, broad (slopes no steeper than about 50 degrees) and varying in height; hills are knolls, double crests, low ridges or small clusters; plateaus vary in width, tilt and cliff depth, with uneven tops and sometimes a lower tier. | Caleb found the first set too alike. |
| Volcano | A broad cone with a rough rim notched on one side; the inside of the crater is hatched dark, so it reads as a hollow; smoke rises from inside it. | Caleb: the first crater was not shadowed and looked odd. |
| Line weight | One line weight across the map: every icon's lines are set from the width it would have as a mountain. Plants' lines shrink with them, so small trees stay delicate. | |
| See-through | On the atlas an icon hides the icons behind it but lets the land (its texture and coast shading) show through its inside, as on Caleb's map: each drawing has a mask that erases what is behind before it is stamped. On the painterly map terrain is filled with color that fades out toward the ground, so it does not stop at a hard line. | A flat fill made the icons look like cut-outs. |
| Sharp at every zoom | Each drawing is made at a few widths (8 to 1,024 pixels) and stamped at the nearest, scaled. It is always drawn in the same units and scaled, so a mountain looks the same at every zoom. Drawings needed during a redraw are made at once for up to 40 ms; after that a nearby size stands in and the rest are made in the background, then the map redraws. | Zooming in stays smooth. |

### Hills and mountains drawn by the app (taken out)

During Stage 4 the app drew hills (from 500 m) and mountains (from 1,500 m) by itself on high ground: 5.5 cell spacings wide, each scaled by its polygon's width between its neighbors over the map's average as Nortantis does (ratio stretched by 1.21 so sizes varied as much as Nortantis's, kept within 0.45 to 1.9), spaced across a range so neighbors overlapped by about a third. Caleb took this out after trying it on the site: placing a mountain raised the ground, and the app then drew more mountains around it. Only icons placed by hand are drawn now. The sizing and spacing code is in commit `1556a05` (`autoTerrain` in `src/lib/map/terrain.ts`), for random generation (Stage 6) to draw on if wanted.

### Terrain icons placed by hand (icons come before elevation)

| Icon | What it does to the ground around it | Default | Width |
| --- | --- | --- | --- |
| Mountain | Raises it to at least the peak | 2,500 m | 5.5 cell spacings |
| Hill | Raises it to at least the hill's top, falling off softly | 700 m | 2.8 |
| Volcano | The same as a mountain | 3,000 m | 5.8 |
| Plateau | Raises a flat top with steep edges | 1,200 m | 6 |
| Cliff (an icon until after Stage 7; now a line along borders, see "Cliffs along polygon borders") | Raised the ground on the side away from the drop by the drop, fading out at its ends (and toward one end, for a cliff that faded out) | 300 m drop | 4.2 (made a little smaller after Caleb tried it; it was 5) |

- Cliffs step the ground first, then hills, mountains, volcanoes and plateaus raise it, as "at least this high". The polygon right under a hill, mountain or volcano placed by hand reads its full height, and the ground falls off softly around it, whatever was painted there.
- A terrain icon placed by hand stays where Caleb put it. Painting elevation under it never moves or removes it.
- A biome's plants are not drawn under a terrain icon placed by hand (around a hill's, mountain's or volcano's ground point, on a plateau's top, along a cliff), so they do not crowd it.
- **Cliffs** (as icons, until after Stage 7) were one side only (Caleb). Their direction is the compass direction the drop faces, one of 8 (south, toward the viewer, for new cliffs; see Stage 5 for the drawings). A drop facing down the map shows a tall hatched rock face with cracks, ledges and loose rock at its foot; facing up the map, only the rim shows, with broken blocks along its lip and no rocks (rocks made it read as facing the viewer). Neither has inked sides: the rim thins out and the face fades at each end, so cliffs placed end to end join into one. Shape (chosen when placing, or later): even, fades out to the left, fades out to the right (as seen with the drop facing you), or broken in two.
- Plants placed by hand (trees, cacti, shrubs, grass, dunes, reeds) are pictures only: they change neither the biome nor the elevation.
- Icons can be placed anywhere on the map, water included, but they only shape land.
- **Dropped:** valleys and passes (Caleb: not needed) and canyons (Caleb: dropped for now; they did not read as precipices, and cliffs cover a drop). `SPEC.md`'s starter set was updated to match, at Caleb's request.

### Icons mode (placing single icons)

| Item | Choice |
| --- | --- |
| Pick | Any terrain icon, or any plant or ground icon (the same drawings as the biome icons), from the panel on the right. The panel shows each one as drawn on the map. |
| Place | With **Place**, click a polygon (Caleb, as in Nortantis): the icon goes to its middle (a mountain's, hill's, volcano's or plateau's foot a little below, so it stands on the polygon), one per polygon. Clicking a polygon that already has an icon of that kind gives it another drawing; another kind replaces it. Which polygon an icon stands on is worked out from its foot. A polygon that a neighbor's icon only reaches over is free to take its own, and the icon in front (lower on the page) is drawn on top. The placed or rerolled icon is selected, so it can be adjusted at once. Each icon keeps its drawing. Mountains, hills and volcanoes are sized by their polygon (below), around the width set in the panel. Moving and picking icons is Select's. |
| Select | With **Select**, click any icon, a biome's plants included (Caleb: each icon can be sized on its own). One of the app's own icons is taken over: it becomes an icon placed by hand, in the same spot, at the same size, with the same drawing, and the app leaves out its own copy. From then on it stays as Caleb leaves it, even if the biome under it changes. Deleting it leaves the spot empty; undo gives it back to the app. Icons too small to see at the current zoom cannot be picked. |
| Settings | Width in km; height in meters (terrain icons); for waterfalls, which of the 8 directions it falls toward, with a small preview (cliffs had the same, and a shape, until they became lines along borders after Stage 7). Set before placing, or edit the selected icon. |
| Move, delete | Drag an icon to move it; `Delete` or `Backspace` removes the selected one; `Escape` lets go. Clicking the map takes focus away from the panel's fields (keeping what was typed), so `Delete` then works on the map. |
| Undo | Placing, taking over, moving, editing and deleting share the undo history with painting. Edits to the same icon less than a second apart (typing a number) are one step. |

### Hover outline

The polygon under the mouse is outlined in red, along its wiggly edges as the map draws them, in every mode.

### Elevation readout and overlay

The spec left the form of the overlay to this stage ("contour lines, shading, or both"). Picked: both, with the shading as colors by height. Caleb kept it as it is; `SPEC.md` updated to match and the open item closed, at his request.

| Item | Choice |
| --- | --- |
| Readout | The height in meters, in the bar under the map, beside the position, land or water, and the biome. |
| Overlay | The **Elevation** button over the map's top-right corner. Land is colored by height, from green lowland through yellow, orange and brown to grey and white at 5,000 m and above. While it is on, these colors cover the biome colors, so the two cannot be confused. |
| Contour lines | Every 250 m, heavier every 1,000 m, along the cells' wiggly edges. |
| Icons | Drawn half see-through while the overlay is on, so the colors show under the mountains. |
| Key | A small color key in the map's bottom-left corner while the overlay is on. |
| Remembered | No: the overlay is off when a world opens. |

### Editor layout

| Item | Choice | Why |
| --- | --- | --- |
| Toolbar | One row at a fixed height; it scrolls sideways if the window is too narrow. | With the elevation tools it wrapped to two rows in some modes, so the map jumped up and down when the mode changed. |
| View controls | The Elevation overlay, Atlas / Painterly and Fit buttons sit over the map's top-right corner. | They are about how the map is shown, not about painting, and this frees the toolbar. |

### Format

- Format version **5** adds the elevation layer (a blob, two bytes per cell), the list of placed icons (ID, kind, position, width, drawing, and a cliff's direction and shape and meters where the kind has them), and the keys of the app's own icons that were taken over. Format 5 had not reached the site when the icons were redone, so it was extended rather than raised.
- A Stage 3 map (format 4) opens with its land at 100 m and no placed icons. A missing elevation layer is not reported as damage.

### Speed

In the test browser (no graphics card), on a map whose land is all forest with a long range (about 29,000 trees and 170 mountains): a full redraw took about 150 to 240 ms, rebuilding the icon list included (about 40 to 45 ms); the first drawing after zooming in a long way, while new sizes are made, up to about 390 ms. A brush stroke over that forest ran at about 17 ms a frame typically and 83 ms at worst, against 117 ms at worst with the first icons. Zooming and panning move the last drawing until they stop, so they stay smooth. A computer with a graphics card draws faster. The height colors, like the painterly colors, are repainted only where heights change.

## Rivers, lakes and waterfalls (Stage 5)

### Rivers

| Item | Choice |
| --- | --- |
| Stored | Each river runs along polygon borders (since after Stage 7, Caleb: as in Nortantis) and is stored as its chain of polygon corners from source to mouth, with its own width at the mouth. Its line (along the same wiggly borders as the coasts), its width along the way, where it joins another river, and the waterfalls on it are worked out each time it is drawn, never stored. |
| **Draw** | Drag from the source to the mouth. The stroke is moved onto the polygon borders nearest it (Caleb): the corner nearest each point along it, joined up along borders where it skips one, without loops. It starts on land and ends at the first coast it reaches (the sea or a lake). It joins another river at the first corner it shares with one, or at a corner of one within 0.6 cell spacings of its end. A stroke shorter than 1.5 cell spacings adds nothing. (Before, a drawn river was kept exactly as drawn.) |
| **Route downhill** | Click where a river starts (on land). From the corner nearest the click, the app follows the heightmap down along borders, corner to corner (a corner's height is the average of the land around it), to the coast of the sea or a lake, the map's edge, or a corner of another river, which it joins. Pits and flat ground are first filled in (as rain would pool and spill over), so every corner on land drains somewhere. |
| **Select** | Click a river. The panel gives its width at the mouth (in km, editable), its length, **Flow the other way** (swaps source and mouth) and **Delete** (or `Delete`/`Backspace`); `Escape` or clicking away lets go. A new river is selected once added. |
| Width | A new river is 0.2 cell spacings wide at its mouth by default (5.5 km on a 4,000 km map), set in the panel before drawing. Each river narrows toward its source, to a quarter of its width there. A river that joins another widens it from the join down: widths add as the square root of the sum of their squares, so two equal rivers make one about 1.4 times as wide. |
| Drawn | On land only: rivers stop at the shore (a stroke that runs on into the sea, or across a lake, is not drawn there). Under the icons. Atlas: two thin ink banks with pale water between; painterly: blue water with a darker edge. Very thin rivers are a single line. |
| Plants | A biome's plants are not drawn along rivers. |
| Undo | Adding, routing, editing the width (typing is one step), flowing the other way and deleting share the undo history with painting and icons. |

### Lakes

Painted water inside land (Caleb), with the Land & water tools. Routed rivers end at them as at the sea, and rivers are not drawn across them.

### Waterfalls

| Item | Choice |
| --- | --- |
| By themselves | Where a river goes over a cliff (since after Stage 7, see "Cliffs along polygon borders"). They follow the cliff and the river as either changes. |
| By hand | **Waterfall** in Icons mode (under Water), with a width and a direction. |
| Taking over | **Select** takes over a waterfall the app drew, as with a biome's plants: it becomes a placed icon facing the same way, and the app leaves out its own copy. |

### Directions: a drawing per direction (cliffs and waterfalls)

(The cliff drawings below were replaced by cliffs along borders after Stage 7; waterfall icons keep theirs.)

The map is seen from the south and from above, so a face always hangs straight down the page; only the rim's line changes with the direction. Turning the south-facing drawing tipped the face, rocks and water sideways, so each of the 8 directions has its own drawing (Caleb):

| Facing | Cliff | Waterfall |
| --- | --- | --- |
| S | The face hanging below the rim (as before). | The sheet falling between hatched rock (as before). |
| SE, SW | The rim slants; the face hangs below it, leaning a little toward the drop, so less of it shows. | The lip slants; the water falls straight down from it, leaning a little the same way. |
| E, W | The rim runs up and down the page; the face is seen side on, as a narrow band of strokes running down and out toward the drop. | Seen side on: the water pours out over the lip and arcs down toward the drop. |
| N, NE, NW | The rim (slanting on NE and NW) with the face hidden (as N before). | The lip, the river running to it, and mist rising beyond. |

- Picked with 8 buttons laid out as a compass ("Drop faces" for cliffs, "Falls toward" for waterfalls), which replace the 0 to 359° slider.
- The stored angle is unchanged (compass degrees). Cliffs placed before at other angles are drawn, and shape the ground, as the nearest of the 8.
- On the painterly map each drawing's fill fades out across the rim toward the foot of its face (or across the high ground on the near side of a drop facing away).
- "Fades out to the left/right" is still as seen with the drop facing you: on a drop facing away it is the other way round on the page.

### Format

- Format version **6** added the map's rivers: each with an ID, its points from source to mouth, and its width at the mouth. A Stage 4 map (format 5) opens with no rivers.
- Format version **7** (rivers along borders, after Stage 7): each river is its chain of polygon corners instead. A format 6 river keeps its old line until its map is opened, when it is moved onto the borders nearest it (Caleb: move them) and the world is saved again; this needs the map's polygons, which are stored apart from the world, so it cannot happen while the file is read. A river whose corners are not neighbors is joined up along borders; one that cannot be fitted is left out.
- In a file, rivers that make no sense (no ID, an ID used twice, a width not above 0, fewer than two corners, or for an old one fewer than two points) are left out; old points off the map are moved onto its edge.

### Also fixed

- A click right after an undo or redo could be checked against the icons as they were before it (the list was rebuilt on the next frame), so Select could take over an icon that had just been removed. The list is now rebuilt first.

### Speed

A brush stroke over a forest-covered continent (the Stage 4 measure): about 17 ms a frame typically, 67 ms at worst.

## Random generation (Stage 6)

The generator is the app's own code (`src/lib/map/generate.ts`), using general techniques: plates grown from random cells with ridges where they push together, as described for plate-based map generators (Nortantis's own docs say only that it uses a simple tectonic plate simulation; none of its code was looked at or used), and biomes from temperature and moisture after Whittaker's table, as in Amit Patel's polygon map generation.

### Setup

| Item | Choice |
| --- | --- |
| Where | Map setup only (Caleb): **Start with** open water (as before, the default) or **a generated map**. |
| Preview | **Generate** draws the map whole, by the map's own renderer, in either look. **Generate again** makes a new one with the current settings, as often as wanted; the same polygons are reused for the same size, so it takes about a fifth of a second. Changing the size clears the preview. Nothing is saved until **Keep this map**, which opens the editor in the look shown in the preview. |
| Settings | **Amount of land** (10 to 70%, default 35%), **Continents or islands** (one continent, a few continents (default), islands), **How mountainous** (few, low ranges to many, high ranges; default moderate), **Climate** (cold to hot; default temperate). |
| Stored | A generated map is stored like any other (polygons, land, biomes, elevation, icons, rivers), and from then on edited by hand. The settings and the generation's seed are not kept, and nothing is generated again later. No format change (still 6). |

### What it makes, in order

| Step | Choice |
| --- | --- |
| Land | Landmasses as blobs whose coasts are warped by noise: 1, 2 to 4, or 10 to 19 by the setting, spread over the map. Noise adds bays, peninsulas and small islands. Plates (9, 12 or 18) are grown from random cells at random rates, each drifting its own way; where two push together hard enough (more of them on a more mountainous map) the ground rises in a ridge, so mountains follow ridges; where they pull apart it sinks a little. The sea level is set so exactly the amount of land asked for is above it. Specks of land under about 6 cells go under, and puddles under 8 cells are filled in. Land is kept a little off the map's edge. |
| Elevation | Low along the coast, rising inland to several hundred meters; ranges on the ridges, as high as about 1,000 m (barely mountainous) to 5,000 m (very). |
| Lakes | About one per 1,600 land cells (fewer for islands), 3 to 14 cells each, filling hollows at least 4 cells from the sea and below 1,400 m. |
| Terrain icons | Stored as placed icons (Caleb). Plateaus (none to 4, more on a more mountainous map) on broad high ground away from the ranges. A few volcanoes (up to about 5, more for islands and on a more mountainous map), near a coast on a range, or on islands. Mountains from 1,500 m and hills from 450 m on and around the ranges, each sized by its polygon as Nortantis sizes its own and spaced across a range (the sizing set aside in Stage 4). |
| Cliffs | Along polygon borders, stored like cliffs drawn by hand (since after Stage 7). Escarpments inland (none to about 4, more on a more mountainous map), 6 to 20 corners long, wandering one way, the drop on the lower side; none to 2 along a stretch of the shore of the sea or a lake, dropping to the water. Once the rivers are made, more along the shore at the mouths of some of the bigger rivers (1 to 5), so they fall into the water (Caleb); placed after the rivers so they do not turn them aside. Drops 150 to 500 m inland, 80 to 300 m at the shore. |
| Rivers | Rain (from the moisture below) falls on each polygon, is shared among its corners, and runs downhill along borders over the ground as the icons shape it; where about twenty cells' worth has gathered there is a river. Each runs along borders from its source to the sea, the map's edge, or into a bigger river (ending on one of its corners); its width at the mouth grows with the water it carries (the largest about 0.45 cell spacings). Water runs through lakes: a river ends at the shore where it flows in, and another starts where the water flows out (so none runs along a lake's edge). They are stored like rivers drawn by hand. Below an inland cliff a river runs down the face and on the way the cliff faces, as rivers made by hand do. |
| Biomes | Temperature: from the climate setting (about -6 °C in the middle of the map when cold to 34 °C when hot), about 7 °C colder per 1,000 km northward, and 6.5 °C colder per 1,000 m up. Moisture: from the sea, falling off over about 500 km inland, more near rivers and lakes, less behind high mountains to the west (winds from the west), with noise. Then: ice below -4 °C; tundra below 2 °C; pine forest (tundra if dry) below 8 °C; then by moisture desert (warm and dry), grassland, forest, pine forest (cool and wet), jungle (hot and wet); swamp on warm, wet, low ground near water. Painted with the starter biomes, by name; a lone cell takes its neighbors' biome. |

### Also changed

- The editor's map and the preview share the code that lists every icon to draw (`src/lib/map/scene.ts`).

### Speed

In the test browser: about 0.1 to 0.2 s to generate a map; the first one at a size also makes the polygons (about 0.6 s).

## Entries (Stage 7)

### Views

| Item | Choice |
| --- | --- |
| Map and Entries | Two views of a world, switched in the header (Caleb), each with its own address (`/world/<id>` and `/world/<id>/entries/<entry>`), so Back and Forward work and reloading stays put. While the entries are shown the map stays as it was (its view, tool and undo history), with its keyboard shortcuts off. |
| The list | On the left: search, the type to show, filters for that type, and **New entry** (a menu of the 11 types; a new entry is named "New settlement" and so on, ready to rename). Each row shows the cover (or the type's letter), the name, the type and a little of the free write. |
| Search | Every word typed must appear in the entry's name, type, field values (names of the entries its fields point at included) or free write. Exact name matches come first, then names starting with the words, then names containing them, then the rest, each by name. |
| Filters | For the type shown, a filter per field: a range for numbers, sizes, technology level and dates (by year, BC included); a choice for the rest (an entry, a kind; "Independent" for a settlement with no nation). |
| The entries' code | Loaded the first time Entries is opened (its own file, about 150 KB compressed, mostly the editor), so the map opens as quickly as before. |

### The page

| Item | Choice |
| --- | --- |
| Look | Follows the world's look toggle, shared with the map and remembered per world (switching on either changes both). **Atlas**: a printed page on the map's own parchment (made in code), in ink, set in IM Fell English SC (titles, labels) and EB Garamond (text), with double rules and an ink frame around the fields and the cover. **Painterly**: a bright page with a wash of the type's color across its head (a biome's own color for a biome), rounded white panels, in the app's sans-serif. Both fonts are under the SIL Open Font License, bundled with the app (fontsource 5.3.0), so they work offline. |
| Editing | The page is the editor: the name (the title), every field and the free write change in place and save themselves. |
| Shown, not stored | A nation's settlements (those whose nation is it) and their total population; how many nations a faction is in. A settlement's biome and elevation come with Stage 8 (places on the map), a nation's territory and relations with Stage 9. |
| Linked from | Every entry lists the entries that point at it, and how: "mentioned in its text", or the field (nation, members, settlements it connects…). |

### Fields

| Type | Fields |
| --- | --- |
| Settlement | Nation (or Independent), dominant culture, demographics (each culture's share in percent, with the total shown), population, technology level, founded |
| Nation | Dominant culture, government type, capital, founded |
| Culture | Language (exactly one) |
| Language | Common letters or sounds, ones to avoid, typical syllable patterns, stress or emphasis, example names (text, for name checking in Stage 11) |
| Faction or people group | Type, membership, nations it is in |
| Geographical feature | Kind, size (km² or km) |
| Landmark | Kind |
| Road | Settlements it connects |
| Info node | (free write) |
| Group | Members (any entries) |
| Biome | Color and icons, the same as in the map's biome panel |

- **Technology level** (Caleb: named eras): Stone age, Bronze age, Iron age, Medieval, Renaissance, Early modern, Industrial, Modern.
- **Kinds and types** (Caleb: a list you can add to): starter lists for government (monarchy, empire, republic, democracy, oligarchy, theocracy, tribal confederation, city-state, dictatorship), faction (guild, religious order, military order, political faction, secret society, clan, trading company, rebel movement, people group), feature (mountain range, hills, volcano, plateau, valley, canyon, river, lake, sea, bay, strait, island, archipelago, peninsula, cape, forest, jungle, desert, swamp, plain, glacier) and landmark (castle, fortress, temple, shrine, ruin, monument, tower, bridge, mine, port, lighthouse, battlefield, tomb, wonder). Anything typed instead is offered afterwards in that world.
- **Dates** (Caleb: before year 1 too): the real-world (Gregorian) calendar; the day and month are optional; years before 1 are BC, with no year 0.
- Fields point at other entries by ID, so renaming never breaks them.

### Free write

| Item | Choice |
| --- | --- |
| Editor | TipTap 3.33.1 (MIT), released two weeks before it was added. Headings (two sizes), bold, italic, bulleted and numbered lists, quotes (Caleb: simple formatting), from a toolbar or the usual shortcuts. It saves itself as it is typed. |
| Links | Type [[ (or use the toolbar's link button) and pick an entry by name. A link stores the entry's ID and always shows its current name; clicking it opens the entry. A link to a deleted entry reads "Deleted entry". |
| Stored | As HTML in the record's free write, and the IDs it links to in the record's links. Only the editor's own kinds of text are kept when it is read back, so anything else in a stored text (from an imported file, say: scripts, images, frames) is dropped and never runs. |

### Images

- A gallery on each entry; its first image is the cover (Caleb), shown at the top of the page and in the list. **Make this the cover** moves another first; **Remove** deletes it from the world.
- Stored with the world, apart from the record, and exported with it. An image over 2 MB, or wider or taller than 2,400 pixels, is scaled down to 2,400 pixels on its long side and stored as WebP (high quality); smaller ones are kept as they are. A file that is not an image is refused with a reason.
- Clicking an image shows it large.

### Deleting

Asks first. Other entries' fields stop pointing at the deleted entry; links to it in their text read "Deleted entry". Its images are deleted. Deleting a biome also takes it off the map, as in the biome panel.

### Format

No change (still 6): records already held fields, free write, images and links. A settlement's demographics are stored as { culture ID: percent }.

### Also fixed

- The map's Space-to-pan and its other shortcuts ignored only ordinary text boxes, so a space typed in the free write was swallowed. They now ignore any place where text is being typed, and Space-to-pan is off while the map is hidden.

## Polygons and placing (after Stage 7)

- **Polygons**: one round of evening out instead of two (see Stage 2), for maps made from now on.
- **Sizing by polygon** (`polygonScale` in `src/lib/map/terrain.ts`), used for mountains, hills and volcanoes, by hand and by the generator: a polygon's width between its east-most and west-most neighbors, over the map's average, stretched by 1.7 away from 1 (it was 1.21) and kept within 0.4 to 2.3 (it was 0.45 to 1.9). On the new polygons, 5% of polygons give 0.4 times the width or less and 1% about 2.1 times or more; measured in Stage 4, the old sizing gave 0.59 and 1.65.
- **One icon per polygon** when placing (see Icons mode). Icons moved with Select still go anywhere.

## Cliffs along polygon borders (after Stage 7)

Cliffs were icons (Stage 4) with a drawing for each of 8 directions (Stage 5). After Stage 7 Caleb found them and their waterfalls looking wrong (above), and proposed that cliffs run along polygon borders like rivers. They replace the cliff icon (`src/lib/map/cliffs.ts`).

### Cliffs

| Item | Choice |
| --- | --- |
| Stored | `MapInfo.cliffs`: each cliff is its chain of polygon corners and its drop in meters. The drop is on the right of the line as it runs (seen on the map, north up), so reversing the chain turns it the other way. A chain whose first and last corners are the same is a ring. |
| Drawn | Along the same wiggly borders as the coasts and rivers, so the rim zigzags with the polygons. The map is seen from the south, so the rock face hangs straight down the page from the rim: about 1.5 cell spacings deep for a 300 m drop (from 0.5 for small drops to 2.2 for big ones), uneven along the cliff and dying away at its ends. How much of the face shows follows the way each stretch faces (smoothed over about 0.6 cell spacings, so the borders' small turns do not count): all of it where the drop faces the viewer, less as it turns sideways, none where it faces away, where only the rim shows and nothing is drawn beyond it (Caleb). Hatching from the rim down, closer together where the face turns away from the light (from the upper left), cracks, and loose rock at the foot. When zoomed out only part of the hatching is drawn, so faces do not fill in. |
| In front | A face hides what is behind it, rivers and the coast included: on the atlas it is filled as land (the paper under the land's tint), on the painterly map with a rock color, darker toward the rim. Cliffs are drawn before the icons, so an icon in front of a cliff is drawn over it. A biome's plants are kept off the faces and rims. |
| Ground | The ground on the high side is raised by the drop: to the full drop about a polygon back from the rim (tilting a little toward it, so water just behind goes over the edge), then sloping gently back down over about 8 cell spacings. The step dies away at a cliff's ends (not on a ring). Cliffs step the ground before hills, mountains, volcanoes and plateaus raise it. |

### Cliffs mode

| Item | Choice |
| --- | --- |
| **Draw** | Drag along where the cliff runs (Caleb: like a river). It is moved onto the borders nearest the stroke, over land and the shore only, corner to corner, without loops. The drop is on the right of the way you drag; short marks show that side while drawing. A stroke more than 6 cell spacings long that ends within 1.2 of where it began makes a ring. New cliffs drop 300 m, set in the panel. A stroke shorter than 1.5 cell spacings adds nothing. |
| **Select** | Click a cliff's rim or face. The panel gives its drop (editable), its length, **Drop the other way** and **Delete** (or `Delete`/`Backspace`); `Escape` lets go. A new cliff is selected once added. |
| Undo | Drawing, the drop (typing is one step), turning and deleting share the undo history with everything else. |

### Waterfalls

| Item | Choice |
| --- | --- |
| Where | Every polygon corner has three borders, so a river going over a cliff runs along the rim for at least one border. A waterfall appears where a river reaches a cliff from one side and leaves it on the other; where it starts on the rim and leaves on the low side; and where it ends on a cliff at the shore of the sea or a lake, coming from the high side (it falls into the water, Caleb). It is at the corner where the river goes over. |
| Drawn | Where the face shows, as part of the cliff: the river's water falling from the rim to the foot of the face, with streaks, spray where it lands and ripples below; the rim is left open along the stretch where the river runs to it and over. Where the face is out of sight (a drop facing away), the waterfall drawing (the lip and mist, facing the nearest of 8 directions), which **Select** in Icons mode can take over, as before. |
| Width | Caleb: waterfalls were far wider than their rivers. A river widens over about a polygon before a waterfall to 1.8 times its width; the falling water is a little wider than that; below, the river narrows back to its own width over about a polygon. Waterfalls placed by hand keep the size set. |
| The river below | A river made by hand (drawn or routed) or by the generator that goes over a cliff runs down the face (out of sight) to its foot, then on the way the cliff faces for about 1.2 cell spacings before following the ground (Caleb: only when a river is made; rivers already on the map are left as they are). Ground on a cliff's low side does not drain back under its face. Where a river's borders come out from under the face a little to one side, it is drawn straight down from the lip to the pool and on from there (the drawing only; the river is unchanged). |

### Format

- Format version **8** adds `MapInfo.cliffs`. Cliff icons from earlier formats are removed (Caleb), along with the keys of the app's waterfalls on them that were taken over. Waterfalls placed by hand, or taken over, stay.
- In a file, cliffs with no ID, an ID used twice, no drop, or fewer than two corners are left out. When a map opens, a cliff whose corners are not on it is left out, and one with a gap is joined up along borders.

### Removed

The cliff icon, its 8 direction drawings and shapes, and the "Drop faces" buttons. The zigzag samples made for the cliff icons were not used.

## Map items, part 1: settlements, text and nodes (Stage 8)

Stage 8 is built in three parts, each with its own checkpoint: settlement icons, text and nodes; then roads; then decorations. Caleb's answers before it started:

| Question | Caleb |
| --- | --- |
| Nodes | A node is attached to text or an icon, never on its own, and shows no text of its own (text is placed separately). Making one offers a new entry or one that exists. Placing it on an icon or text attaches it, so it moves and is deleted with that item. |
| Settlement icons | Picked by hand. "Those plus more": farm, village, town, city, walled city, castle, port, ruins. Fixed sizes, not by polygon. "I would like the ability to choose the color of the roofs of each. Also, like with the geographical features be prepared for custom requests later on." |
| Roads | "Both, as Nortantis does": along polygon borders, and drawn freely through points (part 2). |
| Landmark icons | "Not yet." |
| Text | The kinds Nortantis has: title, region, mountain range, other mountains, city, lake, river, road. It can be turned, run over several lines, curve along a line, and have its own size. Font set A, "Engraved". The soft edge behind the letters: "Keep it". |

### Settlement icons

| Item | Choice |
| --- | --- |
| Drawn | In code (`src/lib/map/art/settlements.ts`), in the same ink as the terrain, seen from the south and a little above: each house shows its gable end to the front and its roof and side receding up and to the right; shaded faces are hatched. Farm (farmhouse, barn, ploughed field), village (a few houses, sometimes a small church), town (houses around a church with a steeple), city (many houses, towers, a great church), walled city (a city in a ring of walls with towers and a gate), castle (a keep in a curtain wall with corner towers), port (houses, a pier, a moored ship), ruins (broken walls, a broken tower, rubble). 8 drawings of each. Lines are set as for a drawing 1.4 cell spacings wide whatever the settlement's size, so small buildings are not drawn too heavy. |
| Size | Fixed by kind (Caleb), in cell spacings: farm 0.9, village 1.4, ruins 1.4, castle 1.8, town 1.9, port 1.9, city 2.5, walled city 3.0. Width can still be set before placing and changed on a selected one, as for every icon. |
| Placing | In Icons mode, under **Settlements**, one per polygon like the other icons. A biome's plants are kept off them. |
| Roof color | Each settlement has its own roof color (Caleb), set before placing and on a selected one; red-brown (`#a8553c`) to start. It shows on the painterly map; the atlas stays in ink. |
| Later kinds | Each kind is one drawing function and one line in `KINDS`, so kinds Caleb asks for later are added the same way. |

### Text

| Item | Choice |
| --- | --- |
| Kinds and fonts | Set A, "Engraved" (Caleb), bundled with the app (SIL Open Font License, from `@fontsource`): Title in Cinzel Decorative bold; Region in Cinzel, widely spaced capitals; Mountain range in IM Fell English small capitals, spaced; Other mountains and City in IM Fell English; Lake, River and Road in IM Fell English italic. Sizes in cell spacings at 100%: title 2.3, region 1.5, range 1.1, city 0.95, lake 0.9, mountains and river 0.85, road 0.7. |
| On the map | Text is part of the map: it grows and shrinks with it, and is left out when its letters would be under 2.5 pixels tall. It is drawn over the icons, each letter first with a soft paper-colored edge, then in ink (dark brown on both looks). |
| Text mode | **Add**: click to add straight text of the chosen kind there, or drag along a line (a river, a range) to add text that follows it; its words are then typed beside the map (it starts as the kind's name, selected). **Select**: click text to select it, drag it to move it. A selected text has its words (several lines, except on a curve), kind, size (30% to 400%), turn (straight text) or **Make it straight** (curved text), and **Delete** (or `Delete`); `Escape` lets go. Every change joins the undo history; typing is one step per pause. |
| Curves | A drag is smoothed and kept as points relative to the text's middle, so moving it moves the curve. The words are centered along it, each letter standing on it; the curve is read left to right so letters never stand on their heads. |

### Nodes

| Item | Choice |
| --- | --- |
| Stored | The entry's ID on the icon or text (`entry`). An icon or text stands for at most one entry; an entry can have several nodes (a village icon and its name, say). |
| Nodes mode | Click an icon (the app's own plants and waterfalls included, which are then taken over) or a piece of text. If it is not a node yet, the panel offers **A new entry** (type and name, from what the item is: a settlement icon or city text makes a settlement, terrain and water icons and mountain, lake and river text a feature, range text a group, plants a landmark, other text an info node; the name is the text's words, or "New village") or **An entry that exists** (search by name among settlements, landmarks, features, info nodes and groups). If it is, the panel shows the entry, with **Open the entry**, **Link another** and **Unlink**. Linking and unlinking join the undo history (an entry made this way stays). Small marks show which items are nodes, in this mode only: at an icon's foot, under a text's words. |
| Entry pages | Settlements, landmarks, features, info nodes and groups have **On the map**: each of their nodes, with **Show on the map**, which opens the map in Nodes mode with that node picked and the view about 40 polygons across around it. |
| Biome and elevation | Settlements, landmarks and features show the biome and elevation at their first node (SPEC.md), read from the map each time: the elevation as the map shows it, terrain icons and cliffs included. On water, the biome is none and the elevation sea level. |
| Entries list | Place entries show their elevation in the list. With Settlements, Landmarks or Features chosen, **Filters** has an elevation range; entries not on the map are left out while it is set. |
| Deleting | Deleting an icon or text deletes its node. Deleting an entry takes its links off the map's icons and text, which stay. |

### Format

- Format version **9** adds `MapInfo.texts`, a roof color (`color`) on placed icons, and `entry` on placed icons and texts. Worlds from earlier formats open with no text.
- In a file, text of an unknown kind, or with no words, position or ID (or an ID used twice), is left out; words are cut at 500 characters; size is kept within 30% to 400%; a curve of fewer than two points is dropped; a roof color that is not a hex color is dropped.

### Noted to Caleb

- Roof colors show on the painterly map only; the atlas stays in ink.
- Node marks show only in Nodes mode.
- A river drawn by hand uphill across a cliff still gets a waterfall where it crosses. Caleb: "looks good".

## Map items, part 2: roads (Stage 8)

Caleb asked for "regular paths, bridges, and walled roads like mountain passes, tunnels and whatnot featured around the map". Nortantis's roads (looked up in its source, for behavior only) are plain lines (solid, dashes, rounded dashes or dots) through polygon middles or freehand points; it has no bridges, passes or tunnels, and makes roads between its cities when a map is made. Caleb's answers:

| Question | Caleb |
| --- | --- |
| Where polygon roads run | Middle to middle, as Nortantis (not along borders like rivers). |
| Bridges | Automatic where a road crosses a river, plus set by hand where it crosses other water. |
| A "walled road" | Both: a mountain pass with rock walls, and a fortified road with built walls. |
| How a stretch gets its kind | Automatic from the ground, and changeable by hand. The rule: a tunnel under a mountain or volcano, a pass among mountains but not under a peak (fortified roads by hand only). |
| Where a road meets a cliff | Switchbacks down the face. |
| Generation | No: roads are drawn by hand. |
| The look | Samples first. After seeing them: "the tunnels seem pretty far away from the mountain. everything else looks fine and we can ship it." The tunnel mouths were moved onto the mountains (below); the road line is the dashes shown. |

### Roads

| Item | Choice |
| --- | --- |
| Stored | `MapInfo.roads`: each road is the points it runs through, in map units (polygon middles for a road drawn on polygons, anywhere for a freehand one), and the stretches set by hand (from, to along its points, and a kind: road, bridge, pass, tunnel, fortified). Everything else is worked out each time it is drawn (`src/lib/map/roads.ts`). |
| Drawn | A dashed line (`#3b2f22` ink on the atlas, brown on the painterly map), over the rivers and under the icons, evened out along about a polygon either way, since the middles of polygons zigzag. A biome's plants are kept off it. |
| Bridges | Over a river: a short deck as wide as the river and a little more, in the land's color between ink rails that flare at the ends. Over other water, set by hand: a straight deck from bank to bank, with arches under its side where it runs across the page (the side seen from the south). A road over water with no bridge is not drawn. |
| Tunnels | Where the road runs under a mountain or volcano: inside the drawing's own outline (its mask), not a box around it, so the road shows up to the slope and runs a little way up it to the mouth (Caleb: the first mouths stood off the mountain). Hidden in between. Each mouth is an upright stone arch around a dark opening, drawn over the icons. |
| Passes | Where the road runs within 0.8 icon widths of two mountains or volcanoes but not under one: rough rock rims either side of it, the north wall's face hatched (it faces the viewer), short slopes falling away outside. Gaps under 1.4 polygons between pass stretches are filled; passes under 1.2 polygons long are dropped. |
| Fortified roads | By hand only: a wall each side with battlements on the outside, the north wall's face showing, and round towers about every 2.6 polygons, alternating sides. |
| Switchbacks | Where a road crosses a cliff's rim with at least 0.3 polygons of face showing, the road zigzags down the face (2 to 6 turns, by the face's depth) on a ledge, drawn over the face; where the face is out of sight it just crosses the rim. |

### Roads mode

| Item | Choice |
| --- | --- |
| **On polygons** | Drag along where the road runs: it goes through the middles of the polygons the stroke passes over, each the neighbor of the last, without loops. Following the stroke (as rivers and cliffs do here) rather than routing between its two ends as Nortantis does. |
| **Freehand** | Click each point; double-click or `Enter` finishes; `Backspace` takes back a point; `Escape` drops the road. |
| **Select** | Click a road. The panel gives its length, **The whole road** (Automatic or a kind, end to end), its **Stretches** as drawn, each with Automatic or a kind (over water: Automatic or Bridge), and **Delete** (or `Delete`). Dragging along the selected road marks a stretch, given a kind in the panel. Every change joins the undo history. |

### Format

- Format version **10** adds `MapInfo.roads`. Worlds from earlier formats open with no roads.
- In a file, points off the map are dropped, and so is a road left with fewer than two; stretches of an unknown kind or running backwards are dropped.

## Map items, part 3: decorations (Stage 8)

Nortantis's decorations (looked up in its source, for what it has) are icons placed by hand: compass roses, ships, sea creatures, an anchor, a sea chest, an X marker, and scale bars that are only pictures (they do not measure the map). Caleb's answers:

| Question | Caleb |
| --- | --- |
| Which decorations | The three in the spec: a compass rose, a scale bar, ships. |
| Scale bar | True distances, worked out from the map's size. |
| Units | Both: kilometers and miles. |
| Placing | Anywhere, free: placed by hand on land or sea, then moved, resized, mirrored or deleted (not one per polygon). |
| The look | From a sheet of samples drawn in code (4 compass roses, 4 ships, 3 scale bars, in both looks): compass rose A (classic), all four ships, scale bar A (two rows). |

### Decorations

| Item | Choice |
| --- | --- |
| Stored | `MapInfo.decorations`: each with its kind (compass, ship, scale), its middle, its width in map units, and for a ship its drawing and whether it is mirrored. |
| Drawn | In code (`src/lib/map/art/decorations.ts`), in the map's ink, at the map's scale (they grow with zooming), over the icons and under the text (`src/lib/map/decorations.ts`). Left out when under 8 pixels wide. |
| Compass rose | Eight points (the four long ones split dark and light; red and blue on the painterly map, the short ones gold) in a ring of 32 ticks, with N, E, S and W outside. 12 polygons across to start. |
| Ships | Seen from the side, facing east (mirrored: west): a galleon (three masts, castles, gun ports, pennants), a cog (one broad sail, striped red on the painterly map, small castles), a longship (curled prow and stern, shields, oars, a striped sail), a sailing boat (a fore-and-aft sail and a jib). Small waves at the waterline. 3.5 polygons wide to start. |
| Scale bar | Two rows of blocks: kilometers on top, miles under them, each the largest round distance (1, 2, 2.5 or 5 times a power of ten) within its width, cut into 4 or 5 parts and numbered, the unit after the last number; in IM Fell English. About a fifth of the map wide to start. |

### Decorations mode

| Item | Choice |
| --- | --- |
| **Place** | Pick a compass rose, a ship (its drawing, facing east or west) or a scale bar and its width beside the map, then click anywhere. |
| **Select** | Click one to select it; drag it to move it. The panel gives its width (a scale bar: its longest length), for a ship its drawing and **Faces east / Faces west**, and **Delete** (or `Delete`); `Escape` lets go. Every change joins the undo history. |

### Format

- Format version **11** adds `MapInfo.decorations`. Worlds from earlier formats open with none.
- In a file, decorations of an unknown kind, or with no place or size, are left out; a ship's drawing out of range reads as the galleon.

## Region overlays (Stage 9, part 1)

Stage 9 is built in two parts, each with a checkpoint (Caleb): the region overlays, then the diplomacy web. Nortantis (looked up in its source, for behavior only) paints political regions polygon by polygon on land, each with a color, and draws a line along their borders with the land shaded in from them. Caleb's answers:

| Question | Caleb |
| --- | --- |
| Painting | Brush and fill, as Nortantis and as biomes are painted here. |
| Where | Land only. |
| Overlap | "they will all be on separate overlays, so overlap is not an issue. if multiple overlays are visible at a time, the borders will change and the colors will also change slightly. you decide how that all works out." |
| Colors | Chosen per entry: each nation, culture and faction has a map color, starting with one picked to differ from the others of its kind. |
| Look | As Nortantis: a line along each region's border and a light wash of its color (no samples). |
| Showing | Toggled any time, like the elevation overlay, remembered per world on this computer. |
| Territory | Shown on nation, culture and faction pages alike: the land painted for each, in km². |

### Regions

| Item | Choice |
| --- | --- |
| Stored | `MapInfo.regions`: for each overlay (nation, culture, faction) a grid of two bytes per polygon, stored as a blob like the biomes, and its slots (the entries its values stand for; 0 is none, a deleted entry's slot is left empty). A polygon has one nation, one culture and one faction at most, each on its own overlay. A nation's, culture's or faction's map color is in its fields (`color`). |
| Regions mode | Pick the overlay (Nations, Cultures, Factions), then the entry to paint with, or None to erase; add a new one by name. The brush paints land; the fill fills the connected land with the same region as the polygon clicked. `Alt`+click picks the region under the cursor. Every stroke and fill joins the undo history. The overlay being painted is always shown. Its entries are listed with their color and the land painted for each, and the picked one's color can be changed there or on its page. |
| Land only | Painting skips water; land turned to water loses its regions. |
| Drawn | On the land, over the biomes and under the rivers, roads and icons: a wash of each region's color (multiplied into the paper on the atlas), stronger in a band about a polygon wide just inside its edge, and a line along the borders between regions (not along the coast), following the same wiggly polygon edges as the coast. |
| Several overlays | Caleb left how they combine to the builder: each overlay's borders have their own line (nations solid and heaviest, cultures dashed, factions dotted; nations drawn on top), and the more overlays are shown, the lighter each wash (about 0.7 of it for two, 0.6 for three), so their colors blend. |
| Showing | A **Regions** button over the map's corner opens switches for Nations, Cultures and Factions, remembered per world on this computer. The readout under the map names the regions under the cursor in the overlays shown. |
| Territory | Nation, culture and faction pages show their color (changeable) and their territory: the area of the land painted for them, in km², from the polygons' own areas. |
| Deleting | Deleting a nation, culture or faction takes its painted land back to none. |

### Format

- Format version **12** adds `MapInfo.regions` (empty for older maps) and gives every nation, culture and faction from an older world a map color, each kind's colors picked to differ.

## The diplomacy web (Stage 9, part 2)

The spec: a web of connections between nations, cultures, and factions or people groups; strands are mutual, a pair can have more than one, each has a base type (Allied, Friendly, Neutral, Tense, Hostile, At war, Trade partner) and free write; the web changes only by hand; a diplomacy strand is an entry type; a nation's page shows its relations. Caleb's answers:

| Question | Caleb |
| --- | --- |
| Where | A third view: Map, Entries, Diplomacy in the world's header. |
| Layout | On the map: each nation, culture and faction at the middle of its painted region on a faint copy of the map; ones not painted to the side. |
| Pairs | Any two of the three kinds. |
| Strands | As entries: each with its own page, in the Entries list and search; nation, culture and faction pages list their relations. |
| Lines | The proposal: Allied dark green, Friendly light green, Neutral gray, Tense amber dashed, Hostile red, At war thick dark red, Trade partner blue dotted. |
| Making strands | By dragging in the web, and from an entry's page (not from New entry). |
| Filters | Kinds and types. |
| The map under it | Atlas only. |

### Strands

| Item | Choice |
| --- | --- |
| Stored | Records of kind `strand` (already in the agreed data shape): fields `a` and `b` (the two sides, by ID; the order does not matter) and `type` (one of the seven, by key). No format change. |
| Name | A strand has no name of its own (the spec gives it none): it is called by its sides ("Arden – Brel") in the list, search, links and its page, so renaming a side renames it everywhere. |
| Page | Its two sides (any nation, culture or faction), its type, and free write, like any entry. |
| Relations | Nation, culture and faction pages list their strands (the type's line, the type, the other side, a link to the strand) and have **Add a relation**: pick the other side and the type. |
| Deleting | Deleting a strand deletes it. Deleting a nation, culture or faction leaves its strands, with that side not set (their free write is kept); the web does not draw them. |

### The view

| Item | Choice |
| --- | --- |
| The map | The whole map in the atlas look (land, biomes, rivers, cliffs, roads, icons; no text, decorations or overlays), faded under the web. It pans (drag) and zooms (wheel) like the map; **Fit** fits it again. |
| Markers | A nation is a circle, a culture a diamond, a faction a square, in its map color, with its name. Each sits at the middle of its painted region: the painted polygon nearest the region's center of area, so it is always on the region. Markers that land on each other are nudged apart. Ones not painted are lined up in a strip at the right, "Not on the map", which stays put while the map moves. |
| Lines | One per strand, straight between the two markers, styled by type (as proposed); several strands between a pair sit side by side. |
| Making | Drag from one marker to another, then pick the type. |
| Selecting | Click a marker: its relations, each opening its strand. Click a line: its sides, its type (changeable), **Open the strand** and **Delete**. `Escape` lets go. |
| Filters | Show or hide nations, cultures and factions (their strands go with them) and each type of strand; the type list is also the key to the lines. |

## The master timeline (Stage 10)

The spec: the real-world calendar, dates to the day with BC; "as many timelines of my own as I like"; no playback; a timeline event has a date, a title, the entries involved and free write, and entries show the events that involve them. Caleb's answers:

| Question | Caleb |
| --- | --- |
| Where | A fourth view: Map, Entries, Diplomacy, Timeline. |
| Events and timelines | "one master timeline with expandable ages" (instead of separate timelines). |
| Display | Both, switchable: a horizontal line and a list. |
| Spans | Events have an optional end date. |
| Ages | A named span of dates; the events dated inside it belong to it. Ages may overlap freely. They are entries, with a page and free write. |
| Founding dates | Shown on the timeline too, with a switch. |

### Events and ages

| Item | Choice |
| --- | --- |
| Stored | Events are `event` records: `date`, an optional `end`, `involved` (any entries); the name is the title. Ages are the agreed shape's `timeline` records (unused until now), labelled "Age": `start`, `end`, and a color picked to differ from the other ages'. No format change. |
| Belonging | An event belongs to every age its date falls inside (from the start of the age's start date to the end of its end date). An end date before the start is ignored. |
| Pages | Ages and events are entries (New entry offers both). An age's page lists the events dated inside it; an event's page the ages it falls in; every other entry's page the events it is involved in. |

### The Timeline view

| Item | Choice |
| --- | --- |
| Line | A horizontal line: ages as colored bands in lanes above it (overlapping ones in separate lanes), events below it (a dot, or a bar for one that spans time) in lanes so their names do not overlap, founding dates as small diamonds. Drag to move along it; the wheel zooms from millennia down to days (ticks in round years, then months, then days; 200 BC, 100 BC, 100, 200 with no year 0). **Fit** shows everything. |
| List | The same in date order: each age a section, open or closed, with what is dated inside it; events outside every age between the ages. |
| Expanding | Each age opens and closes (its arrow on the line, its arrow in the list, or **Expand / Collapse** beside them). A closed age hides what is dated inside it, unless another age it falls in is open; its band says how many are hidden. **Zoom to it** fills the line with an age. |
| Beside it | **New event** and **New age**; the selected event or age, with its name and dates (the same editors as its page), **Open the page** and **Delete**; a selected founding date links to its entry. Events and ages without their dates wait under "Not on the timeline yet". The founding-dates switch is above the timeline. |

## Languages and names (Stage 11)

The spec: a language stores general rules (common and avoided letters or sounds, syllable patterns, stress, example names, free write); it checks names and can generate them, for settlements, nations, features and personal names (not landmarks); it is assigned to cultures and culture-adjacent groups. Caleb's answers:

| Question | Caleb |
| --- | --- |
| How the rules drive names | Rules and examples: sounds and syllable patterns written in a simple form build names, the example names steer them; avoided sounds are never used. |
| Kinds of name | Endings (or beginnings) per kind. |
| Checking | Just a fit score. |
| Where | On the language's page, and beside entry names. |
| Who has a language | Cultures only (so not the spec's "culture-adjacent groups"). |
| Which language for an entry's name | Through its culture: a culture's own; a settlement's or nation's dominant culture's; a feature's from the culture painted under it on the map, else picked. |
| Stress | Shown with an accent in made names. |

### Rules

| Item | Choice |
| --- | --- |
| Fields | The language's fields stay free text, read in a simple form (the hints show it): sounds and avoided sounds separated by commas (a note such as "soft r" is left out); syllable patterns as C and V (CV, CVC, V) and a count ("two or three syllables"); stress as "on the first / second / second to last / last syllable"; example names separated by commas. New fields: endings, beginnings or words for each kind of name: "-holm" an ending, "Kar-" a beginning, "Mount" a word before the name. No format change. |
| Missing parts | With no sounds, the examples' letter groups are the sounds; with no patterns, the examples' syllables; with no count, the examples' syllable counts (else two or three). |
| Making names | Syllable by syllable from the patterns, a consonant sound for each C and a vowel sound for each V, sounds the examples use more often and letter pairs the examples have much more likely; after a vowel, a syllable starts with a consonant where the patterns allow; no tripled letters, no doubled vowel the examples lack, no avoided sound, no example name, at most ten letters before the ending. Where the stress is given, the stressed syllable's vowel gets an acute accent (Thessáro). One of the kind's endings, beginnings or words is added when it has any. |
| Fit score | 0 to 100: how much of the name is the language's sounds (35%), whether its syllables read as its patterns and count (25%), and how many of its letter pairs the examples have (40%); each avoided sound in it costs 35. Accents and the kind's words (Mount) are ignored. 75 and up "fits well", 50 and up "fits somewhat", below "fits poorly". |

### Where

| Item | Choice |
| --- | --- |
| Language page | **Names**: pick the kind (settlement, nation, feature, personal name) and make ten; click one to copy it. A box checks any name. A language with no rules says what to fill in. |
| Beside entry names | Under a settlement's, nation's, feature's or culture's name: its language (a link), the name's fit score, and suggestions of its kind (a culture's name is read like a nation's); clicking one makes it the name. A feature with no culture under it on the map offers a language to pick (not stored). An entry with no language through its culture shows nothing. |

## The diplomacy web and the timeline in the atlas style (after Stage 11)

Caleb asked for the diplomacy web and the timeline to be in the atlas style too. His answers:

| Question | Caleb |
| --- | --- |
| Which looks | Atlas only: always the atlas style, whatever the look switch says. |
| How much | The main area only, as on the Entries screen: the web over the map, and the timeline's line and list. The toolbar and the right-hand panel stay in the app's style. |
| Samples | None: build it, then he judges. |

| Item | Choice |
| --- | --- |
| Paper and type | The atlas page's parchment and inks (`.atlas-sheet` in `src/index.css`, the paper image shared with entry pages as `paperUrl()` in `src/lib/map/paper.ts`); EB Garamond for text, IM Fell English SC for headings. |
| The web | The faded map inside a double frame, as round a printed map; the "Not on the map" strip on the same faded paper behind a double rule. Markers outlined in ink (a nation now a ringed circle, as a capital on a map). Names in the map's own type: nations in IM Fell English SC, cultures in IM Fell English italic, factions in IM Fell English, with a paper halo; each name goes under its marker, or above, right or left where that is taken. Strands keep their colors by type, as inks (a little darker and less bright: friendly olive, tense ochre, hostile brick, trade ink blue), each on a pale edge so it reads over the map; the panel's swatches and entry pages' relations use the same colors. A selection is marked in the atlas's red-brown. |
| The line | Ages as bands with a thin inner rule and names in small capitals; the line a double rule; dates in Garamond; events as ink dots and bars, founding dates as brown diamonds and in italic; the selected one in red-brown. Fit leaves room at the right for the last names. |
| The list | A ledger: dates in brown, names in Garamond; each age a section under a double rule, its name in small capitals, its dates and count on the right; the selected row washed red-brown with a mark at its left. |

## The map toolbar fits (after renaming worlds)

Measured in every mode and tool (25 in all): the toolbar fitted at 1,920 pixels wide, but overflowed in 5 at 1,680, 15 at 1,440 and all 25 at 1,280 (Elevation the worst, about 400 pixels too long at 1,440); the modes alone took 686 pixels. Caleb was shown two staged mock-ups, two rows (modes and Undo/Redo above the mode's tools) or the modes in a dropdown, and picked the dropdown.

| Item | Choice |
| --- | --- |
| Modes | A **Mode** dropdown at the toolbar's left, in place of the eleven buttons; the toolbar stays one row at a fixed height, so the map never moves. |
| Fitting | Also a little tighter: gaps between groups 12 pixels (were 16), the height field and the Size slider a little narrower. Every mode and tool now fits from 1,300 pixels wide (measured at 1,300, 1,366, 1,440 and 1,920); below that it still scrolls sideways. |

## Crash safety (after renaming worlds)

Caleb picked this from a list of things to set in place before bigger plans: before it, a screen that failed to draw made the whole app blank, with no way to reach the world.

| Item | Choice |
| --- | --- |
| Where | Round the pages, round each of a world's views (the map, the entries, the diplomacy web, the timeline) on its own, and round the whole app. One view failing leaves the others as they were: the map keeps its view and its undo history while the entries fail, say. |
| What shows | In place of the screen that failed: "Something went wrong in the entries" (or the map, the diplomacy web, the timeline, this page, the app), that the changes made so far are kept (the app saves them by itself, apart from the screens), the error's own words, and **Try again**, **Export** the world (when one is open) and **Back to worlds** (a fresh start of the Worlds page). Opening another page or entry tries the screen again. The problem is also written to the browser's console. |
| Not covered | Errors outside drawing a screen (a button's action, a timer, the map's own drawing on its canvas) did not blank the app before and are not caught here; they show in the console. |

## Getting the other look ready (after renaming worlds)

Caleb picked the small speedups: the first painterly drawing (about 420 ms) quicker, and the fonts' unused alphabets out of the offline copy.

| Item | Choice |
| --- | --- |
| The first drawing in the other look | While the map is shown in one look, the other is got ready while the browser is idle (`warm` in `src/lib/map/render.ts`), starting 0.4 s after drawing stops, never during a brush stroke: the painterly land colors (the field picture), and the drawing of every icon in view at the size the view shows it. It works in slices of about 10 ms (one large drawing can take about 25 ms), so a click or key press meanwhile is answered at once; on a generated map it took about 2 s, and it starts over when the view or the map changes. Nothing on the screen changes. The browser holds drawing back until a picture is first used, so these pictures are made to be painted at once. Measured here on generated maps: the first painterly drawing 430 ms before, 36 ms after; the first atlas drawing in a world that opens in the painterly look 253 ms before, 33 ms after. Switching before it is ready is no slower than before. |
| The same picture | The land colors are painted in the same order whether all at once or in idle time (each color's polygons, 200 at a time), so both give exactly the same picture (checked pixel for pixel). Against the order before, the painterly map differs by at most 2 of 255 in a color, which cannot be seen. |
| Memory | Drawings made ahead of need do not count as in use, so the drawings' budget can let them go; none are made once the budget is three quarters full, nor any larger than 256 pixels (at that zoom few icons are in view, and they are made as they are drawn). The painterly field picture is now kept while the atlas is shown too (two pixels to a map unit: up to 16 MB, for a square map). |
| Font alphabets | Nothing changed. The offline copy already leaves out the fonts' Cyrillic, Greek and Vietnamese files (`globIgnores` in `vite.config.ts`); only about 5 KB more could be saved. The 200 KB given when the option was offered was wrong. |

## Drawing stability on dense maps and far in (after renaming worlds)

Caleb asked to "fortify the drawing stability at high zoom and when the map is dense". Measured first, on a generated map of 16,000 polygons with eight plants put on every land polygon by hand (about 43,000 icons), at twice the pixels of the screen (as a Mac's), zooming in a notch at a time to the deepest zoom and painting biomes. This machine's browser draws without a graphics card, so drawing times here are longer than on Caleb's computer; what is compared is before and after on the same machine.

| Found | Change |
| --- | --- |
| Painting on the dense map: every frame of a stroke worked out the whole icon list again and sorted all 58,000 icons, about 27 ms a frame here (7 ms on the same map without the plants). | The icons placed by hand are put in order once for each list of them (`placedBackToFront` in `src/lib/map/scene.ts`), and each frame only the biomes' own plants are sorted and merged in: about 12 ms a frame. The order is exactly the one sorting everything gives (checked on the dense map, with and without icons under painted water). |
| Far in: each icon's drawing is kept as a picture (and its outline for hiding what is behind) with room all round its frame; the drawings fill only 20 to 57% of those pictures. At the deepest zoom the pictures in use came to 99 to 117 million pixels (400 to 470 MB), four to five times what the drawings are meant to keep, as those in use are never let go. Chromium's code once let accelerated canvases use about 320 MB in all, then made new ones without the graphics card ([code review, 2016](https://codereview.chromium.org/2069143002)); today's figure was not found. | Pictures from 128 pixels up hold only the drawing: where each drawing reaches is measured once, with room to spare, and the picture is cut to that, on the same pixel grid (`extentOf` in `src/lib/map/icons.ts`). At the deepest zoom on the dense map: 45 million pixels (about 180 MB), and a drawing took 130 ms here instead of about 240 ms. Checked for every drawing, look and size: nothing is cut off. A smaller canvas is antialiased a little differently by the browser, so a few hundred edge pixels in a large drawing can differ slightly; on the map, zoomed in on both looks, at most 11 of 255 on 4 pixels. |
| The pool's lowest ripple line under three of the eight waterfall drawings facing south reached past their picture, so its ends were cut off. | Smaller pictures keep the room they had, widened where a drawing reaches past it, and larger ones are cut to the drawing, so those ripples are now whole at every size. |
| Tried and left out | Picture sizes in steps of about 1.4 instead of 2: 15 to 31% less memory far in, but about 45% more time making pictures while zooming. |

## Automated tests in the repository (after renaming worlds)

Caleb picked tests in the repository, with a check on GitHub.

| Item | Choice |
| --- | --- |
| Runner | Playwright's test runner (`@playwright/test`, pinned to 1.63.0, the version whose Chrome the cloud sessions have), `playwright.config.ts`. It starts the development server itself; each test gets a fresh browser profile (its own empty storage), at 1,600 × 950 (Chrome on a computer). `npm test`. |
| What is tested | 21 tests in `tests/`: worlds (making, renaming from the header and the empty name refused, the limit of three for making and importing, deleting after asking, export and import giving back the same world: records, icons, rivers, land); the map (land painted, undone and redone with the buttons and keys, still there after a reload; water over an icon taking it away and undo bringing both back; both looks drawn and every view opened with no errors; every mode and zooming far in with no errors; the map image at 2,000 pixels and the heightmap); icons (a settlement one per polygon, clicking again giving another drawing; the plant brush's density; the erase brush and its undo); entries (made from New entry, written and searched; stored free write never run as code; deleting one taking its links off the map); the diplomacy web, the timeline's ages, names from a language's rules; and the file format (worlds from every version read and brought forward, version 2's grid map dropped, a version 3 map given everything added since; files that are not world files or come from a newer version refused with a reason). |
| Looking inside | Through the screens first; what they cannot show is read from `window.__wb` (the store and database, development only, as before) and a new `window.__wbView` (the map's view, development only, in `src/map/MapCanvas.tsx`) to turn map points into points on the screen. The mode is picked from the mode buttons or a Mode dropdown, whichever the map has. |
| On GitHub | `.github/workflows/check.yml` runs the type check, the build and the tests on every push to a branch other than `main`; `deploy.yml` runs the same check first and publishes only if it passes. In CI a failed test is tried once more before it counts. |
| Not tested | The look of the drawings (checked by eye and with the one-off pixel comparisons written down above); speed (this machine draws without a graphics card). |

## Regional maps as sections of the world map (regional maps, part 3)

Regional maps were first made again on finer polygons, with the world's mountains drawn as mountain areas, each one range (after the FEGBA maps). Caleb found it clunky ("I was honestly thinking of much larger mountains like the ones in FEGBA, with more or less just one giant ridge"; then "let's just not do the whole big map thing and just use the map icons from the big map just blown up like the other icons"), and then settled on: "let's just make submaps sections of a big map with no edits to them". The mountain areas and the finer remaking are gone. His answers:

| Question | Caleb |
| --- | --- |
| Icons on a regional map (before sections) | The world map's own, blown up to their true size, volcanoes and plateaus too; hills, volcanoes and plateaus the same as mountains. Sections do this by themselves: they are the world map, zoomed in. |
| The world map edited after a regional map is made | The regional map stays as it was ("frozen"): later changes do not reach it. |
| What the view does | It opens with its box fitted to the window; zooming in and moving the map are allowed, but not past the box's edges; whatever lies outside the box, parts of mountains included, is hidden. |

| Item | Choice |
| --- | --- |
| What is stored | The box and a copy of the world map as it was: its land, biomes, elevation and region grids (blobs of its own), its rivers, cliffs, roads, maritime routes, text and decorations (all of them: they are few, and how each is drawn can depend on the others, a river's width on the rivers joining it), and the icons placed by hand whose drawings reach into the box (with half an icon's width to spare, for drawings that reach past their frames), as they were (IDs, sizes and entry links kept). The biome plants taken over by hand (`hiddenAuto`) are kept for the polygons near the box. The polygons are the world map's, stored once for both (a world map's polygons are never made again), so deleting a regional map leaves them. Measured on a generated map (16,000 polygons): 160 KB of grids and about 4 to 5 KB in the world's record for each regional map; the polygons (1.15 MB) are not stored again. Making one and showing it took 0.13 to 0.26 s. |
| How it is drawn | By the map's own renderer, from its copy, with the box as the part drawn (`bounds` on the scene, `src/lib/map/render.ts`): everything, icons included, stops at the box; the frame goes round the box, 2 pixels wide on screen however far in (the world map's frame grows with the zoom, and on a small regional map it was about 30 pixels wide). The view is fitted to the box, no further out, and moved no further than its edges (`clampView` in `src/map/MapCanvas.tsx`); the picture behind the canvas while zooming is of the box only. |
| Not edited | Over the map, a note where the tools were ("A section of the world map, kept as it was on …. It is not edited: changes go on the world map."); no panel of tools, no undo, no keyboard shortcuts; dragging moves the map. The look and the Regions, Routes and Elevation switches work as on the world map. The readout measures kilometers from the world map's top-left corner and gives the box's size. |
| Export | Not on a regional map for now: the export draws the whole map, and a regional map's whole map is the world map's. Exporting the box only would be a small change, if wanted. |
| Making one | Drag a box on the world map, name it, **Make this map**. No preview and no Make again: nothing in it is random now. The size limits stay (10 km a side at least, at most 4 times as long as wide). |
| Entries | Icons and text linked to entries keep their links, so an entry placed inside the box is listed in "On the map" on the world map and on the regional map. Deleting an entry takes its links off every map, and deleting a biome or a region entry clears it on every map, as before: a regional map never points to something deleted. |
| Format 14 (released with the regional maps) | The mountain grid (`MapInfo.mountainBlob`), used only before the regional maps were released, is gone. A regional map's `map` is the world map's description, copied, with the world map's `graphBlob`. |
| Size testing (how many a world can hold; Caleb: no limit if possible, the largest workable size found by testing) | Regional maps of random boxes (5 to 50% of the world map's width), here in headless Chrome. **A generated world** (205 icons placed): with 200 regional maps, a save after a change took 60 ms (20 with none), the world's record was 1.9 MB and the stored grids 33 MB; the world opened as quickly as with none (about 1.4 s to the map shown); showing a regional map took 25 to 40 ms. **A dense world** (39,222 icons placed by hand): each regional map copies the icons in its box, about 0.28 MB of record each; a save after a change took 46 ms with none, 124 ms with 50, 242 ms with 100 and 618 ms with 200 (the world's record 59 MB), and opening it 1.4 s, then 1.9 s with 200. **Memory**: each regional map shown stays loaded until the world is closed, about 3.5 MB each (100 shown: 350 MB more). No limit is set. Caleb's picks from these: store the copies apart, and keep only the map shown loaded (the next two rows). |
| Stored apart (Caleb's pick after the size testing) | Each regional map's icons, rivers, cliffs, text, roads and decorations are stored in a blob of their own (`<land blob>-items`, JSON with the format version), left out of the world's record (which names the blob, `itemsBlob`). They are written when the regional map is made, again only when they change (an entry linked on it deleted), and all of them when the world is saved in a newer format, so they are always in the record's format. They are put back before the world is read (`withItems` in `src/lib/store.ts`), so a world is upgraded whole; an exported file has them in the world, as before, and no blobs for them. One that cannot be read leaves that regional map without them, and the world says so when it opens. The shape in memory (`RegionalMap` in `types.ts`) is unchanged. Measured again, the code before and after this, on a dense world (39,000 icons placed; the world map read back 20,000 of them, the limit then, since raised: see "Reading back more than 20,000 icons on a map") with 200 regional maps of a sixteenth of the map each: a save after a change took 21 to 51 ms (192 ms before), the world's record 2 MB (22 MB before), opening it 1.7 s (2.0 s before, 1.6 s with none). With 200 regional maps of half the map each (2 MB of icons each), a save still took 48 ms. |
| Only the map shown loaded (Caleb's pick) | Only the world map and the regional map shown stay loaded: showing another lets go of the one before (`openMap`), and it is read again when shown (0.07 to 0.13 s on that dense world). One not saved yet stays loaded until it is. A map's polygons and grids take about 1.8 MB in memory at 16,000 polygons. |
| Also fixed | Icons drawn with a stand-in while their drawings were being made could stay blurry until something else drew the map again: a drawing that cancelled the one waiting for the view to settle left that wait marked as pending, and the map then ignored "drawings ready" (`drawSoon` in `src/map/MapCanvas.tsx`). Found on large mountains after switching looks; it could happen on the world map too. |

## City maps, part 1: making and showing (format 15)

Built from Caleb's answers below ("the shape works, go ahead"). Parts still to come: 2, landmarks (pictured, linkable) and ruins drawn ruined; 3, editing by hand; 4, size testing. A settlement of the ruins kind was laid out like a town (drawn ruined since part 2).

| Item | Choice |
| --- | --- |
| Format 15 (released with the city maps) | `WorldDoc.cityMaps`: one city map per settlement, read back only when its settlement is a settlement record (`readCityMaps` in `src/lib/world/format.ts`). Worlds before 15 get none. Beside the agreed shape, three things are stored that were not in it: the roof color (`roof`, taken from the settlement's icon when the map is made, as the world map's painterly settlements), the open squares (`squares`), and the ground's color in the painterly look (`ground.color`, from the biome under the settlement when made). |
| Stored apart | As regional maps: a city map's buildings and ground are in a blob of their own (`<id>-city`, `itemsBlob` in the record), written only when they change, always in the record's format, put back before the world is read; an exported file has them in the world. One that cannot be read leaves that city map without them, and the world says so when it opens. |
| Where it is made | On the settlement's page, a **City map** part: "Make a city map", or "Open the city map", or, for one not placed on the world map, "Place it on the world map first". Making it opens the maker in the Map view: a preview, its facts (kind and population), the size, a switch for each coast, lake or river touching the settlement's polygon, **Lay out again**, **Keep this map**, **Cancel** (or Escape). Nothing is kept until **Keep this map**. |
| Where it is shown | The Map view's list has a **City maps** group under the regional maps; picking one shows it in the map's place (`openCity` in `src/lib/store.ts`), and the map shown last is shown again when the world opens. Over it: a note naming the settlement and when it was laid out, the **Districts** switch (remembered per world, `cityDistrictsShownFor`), an **Elevation** switch (contours), the look (shared with the map) and **Fit**. The readout gives the meters east and south of the top-left corner, land or water, and the height; with the cursor off the map, the size, people and buildings. Zoomed in at most 12 pixels to the meter. No editing yet (part 3). |
| Size | The town's area from its population, at a density by kind: 150 people a hectare for towns, cities, walled cities, ports and ruins, 40 for villages and farms, 60 for castles. These are working figures, not checked: the study the 150 came from could not be reached from here. Without a population on the page, the usual for its kind: farm 15, village 250, town 2,500, city 12,000, walled city 15,000, castle 600, port 5,000, ruins 2,500. The map's side is 2.6 times the town's radius (at least 300 m), shown in km, and the slider offers half of that to three times it, in 50 m steps. The slider changes how much ground is shown round the town, not the town's size, which stays set by its population. |
| How it is laid out (the app's own code; Watabou's is not used) | Points spread round the middle, closer near it, eased into even cells (Voronoi); the cells within an uneven ring round the middle are the town, the rest the outskirts. The middle cell is the square; a castle's highest cell is its citadel. Roads leave the town the ways the world map's roads leave the settlement (one to four ways when none do), crossing rivers on bridges. Towns, cities, walled cities, ports and ruins have a street round every block; villages, castles and farms a few lanes from the middle. Blocks are cut into plots, each with a house to the street, yards and trees behind; houses thin out to the edge. A walled city's wall runs round the town on its land side, with a gate where each road leaves and towers every 70 m; a castle's wall runs round its citadel, with a keep and ranges inside. Outside the town: houses along the roads, fields with furrows, meadows, hedgerows and farmsteads, and woods where the biome has plants (deserts left bare). Widths: roads 8 m, streets 5 m, lanes 3 m, walls 3.5 m. |
| Water | Each coast, lake or river switched on is brought to the town on the side it is on: a coast or lake shore across that side (a port right at the water), a river across the map the way it runs, its width from its width on the world map (40 m where it is drawn at its usual width, kept between 6 and 400 m). A water body is the sea if it reaches the world map's edge, a lake otherwise. |
| Ground | Heights from the slope of the world map's elevation round the settlement, with gentle rises and dips (more where the ground is hilly), never below sea level, low toward the water. Shown only with the **Elevation** switch, as contour lines, every 1, 2, 5, 10, 20, 50 or 100 m, whichever suits the rise. |
| Districts | Only for towns of at least 1,000 people (not villages or farms) with room for them: one for every 2,500 people and one more, from 2 to 12. Named by what is in them where it fits (Market, Castle, Harbour, Docks, Lakeside, Riverside, High Town on hilly ground), the rest from a list of quarter names (Old Town, Temple Quarter and the like); each a colored wash with its name, as the world map's regions. No title text is put on the map. |
| Looks | Atlas: ink on the parchment, buildings hatched on one side when zoomed in, trees as scalloped crowns. Painterly: the ground in the biome's color, roofs in the settlement's color, the water blue. The same zoom limit and the same fonts as the map. |
| Measured (headless Chrome, here) | Laying out: a town of 2,500 about 40 ms (about 690 buildings), a walled city of 15,000 about 120 ms (about 4,800 buildings), a port of 5,000 about 1,300 buildings, a village 131, a castle 392, a farm 4. The first drawing 70 to 340 ms, later ones a few ms. |

## City maps, part 2: landmarks and ruins

At part 1's checkpoint Caleb liked the look ("I like how that looks for now"), but expected things "a lot bigger": "like the default SimCity view but top down". SimCity's own default zoom could not be found in a source, so the same town was shown to him at four zooms; he picked the third ("about right"): about 330 m across a window 1,600 pixels wide. So a city map, and the maker's preview, now open at 5 screen pixels to the meter (`OPEN_SCALE` in `src/city/CityCanvas.tsx`; a map too small for that opens fitted) on the map's middle, which is the town's; **Fit** shows the whole map, and the closest zoom is still 12 pixels to the meter. In the maker, laying out again keeps the view, and a new size fits the map so the change is seen. District names grow with the map until their spacing is 16 pixels on screen (the largest letters about 24 pixels tall), then stay that size: sized to the whole map, they filled the window close in. His answers for part 2:

| Question | Caleb |
| --- | --- |
| Landmarks the app places by itself when it lays out a town (drawn as pictures seen from the south, linkable to landmark entries) | All four offered: temples (one by the market in towns, more in cities, a shrine in villages); castles (the keep inside a castle's walls, a castle on the highest ground of cities and walled cities); a lighthouse at a port's harbour; towers and monuments (a monument in the main square, a tower or two in larger towns). Anything else is placed by hand, once editing comes (part 3). |
| A landmark linked to an entry of another Kind (a Tower entry linked to a temple) | The picture follows the entry, where that kind has a town picture (Castle, Fortress, Temple, Shrine, Tower, Monument, Lighthouse, Tomb); other kinds keep the picture. The link is made from the city map, to a landmark entry the world has or a new one made there. |

Built from those answers (the builder's choices; format 15 was not yet released, so nothing was raised):

| Item | Choice |
| --- | --- |
| Pictures | Drawn in code (`src/lib/city/art.ts`) in the map icons' ink, seen from the south and never turned, the far sides going back up and to the right; each the same every time (seeded by the landmark's ID), drawn in meters straight onto the map, so it is sharp at every zoom. Eight: castle (a keep with battlements and four turrets), fortress (a low walled fort), temple (a nave with a west tower and spire, and a spire over the crossing when large), shrine (a small gabled chapel with a bell-cote), tower, monument (an obelisk on a stepped base), lighthouse (a lit lantern in the painterly look), tomb. Each stands on its footprint (`x`, `y`, `size` in `CityLandmark`), with a soft shadow; the plan buildings and trees under it are taken away when the town is laid out. Pictures further down the page are drawn over those behind them. |
| Where the app puts them (`generateCity`) | A castle: in a castle's walls; in cities and walled cities on the highest patch of the town not beside the square or the town's edge, with its own ring wall and a **Castle** district. A monument in the middle of the main square (towns, cities, walled cities, ports, ruins). A temple in the largest patch beside the square, toward it (38 to 44 m in cities, 26 to 32 m otherwise); cities have one more for every 6,000 people (2 to 4 in all), spread through the town. A tower in towns of 5,000 people, two from 12,000. A shrine on a village's green. A port's lighthouse on the shore of the town nearest its middle, 7 m in from the water, when the sea or a lake was brought to it. Farms have none. |
| Linking | Clicking a landmark on a city map picks it (Escape or **Close** lets it go); the readout names the one under the pointer. A panel then links it to a landmark entry the world has, makes a new one (its Kind from the picture: a temple makes a Temple), or takes the link off (`linkLandmark`, `newLandmarkEntry` in `src/lib/store.ts`). The picture is worked out from the linked entry's Kind each time it is drawn (`pictureOf` in `src/lib/city/landmarks.ts`), never stored. A landmark entry's page has an **On city maps** part listing its landmarks ("Temple on the city map of Harrowgate") with **Show it**, which opens that city map with the landmark picked and in view. Deleting the entry takes the link off; the landmark stays. |
| Ruins | Laid out as a town, then: three buildings in ten gone, their foundations left (low broken lines in the grass), a tree grown on some; of the rest, most roofless (drawn as walls broken at random, the corners lasting longest, sometimes most of a side down, rubble by the gaps, grass and bushes inside), and a few still roofed (greyer roofs in the painterly look). Grass and bushes over the streets and the square, trees in the yards and the streets; the fields all left to meadow, no farmsteads, and twice the woods, nearer the town. Its landmarks are drawn broken off at a ragged line below their roofs, with rubble and bushes. At first a missing building was left off the map (the agreed shape marked only whether a building was roofless) and ruins had no town wall; at the checkpoint Caleb asked for both ("Add both"): `gone` was added to `CityBuilding` (format 15 not yet released), and ruins have a wall as a walled city does, stored as the stretches still standing (14 to 50 m, gaps of 8 to 24 m between), about half the towers fallen, a gate only where its stretch stands, stones fallen at each broken end. |
| Measured (headless Chrome, here) | Laying out with landmarks: a town of 2,500 about 40 ms, a walled city of 15,000 about 140 ms, ruins of 2,500 about 40 ms. A drawing after the first, landmarks and ruins included, a few ms. |

## City maps, part 3: editing by hand (asked after part 2)

After part 2's checkpoint Caleb asked for both additions to ruins (foundations, a broken wall; see part 2) and then part 3. His answers:

| Question | Caleb |
| --- | --- |
| What can be changed on a city map by hand | Buildings and landmarks (add, move, turn and delete houses; place, move, resize and delete landmarks, any of the eight pictures); streets, walls and gates (draw, reshape and delete roads, streets and lanes; walls, their towers and gates); districts (rename and recolor them, and repaint which blocks belong to which with a brush); text and decorations (labels on the city map, and the world map's decorations: compass rose, ships, scale bar). With Undo, as on the world map. Not offered: trees, woods, fields, water. |
| Adding houses | One at a time: a click drops a house sized and turned to face the nearest street; a drag draws one of any size. |
| A street moved or deleted by hand | The houses it now runs over make way (are removed); nothing else changes, and nothing placed is laid out again. |

Built from those answers (the builder's choices; nothing was added to the stored shape, so format 15 is unchanged):

| Item | Choice |
| --- | --- |
| Modes | A **Mode** dropdown over the city map, as on the world map: **View** (as before: clicking a landmark links it), **Buildings**, **Landmarks**, **Streets**, **Walls**, **Districts**, **Text**, **Decorations** (`src/city/CityView.tsx`; panels in `src/city/CityPanels.tsx`; what the tools work out in `src/lib/city/edit.ts`). Each editing mode has its tools over the map and, beside it, what the next one will be and the settings of what is selected. The map is moved with the hand button or H, by holding Space, or with the middle button; [ and ] size a brush (from 4 m to 120 m across). Erase brushes outline in red what they would take, with no circle, as on the world map. |
| Undo | One history for each city map, kept while the app is open (not stored): the buttons, Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y. A click, a drag or a brush stroke is one step; a slider dragged or a field typed into within a second is one step. Undoing a landmark's move does not undo a link to an entry made since. |
| Houses | **Add**: a click drops a house centred on the click, 11 m by 8.5 m in towns, cities, walled cities, ports and ruins, 9.5 m by 7 m in villages, farms and castles (the app's usual sizes), its long side along the nearest street (an outline shows where it will go); a drag draws a rectangle lined up with the nearest street, at least 2.6 m across. **Select**: a click picks a building (its size shown beside the map), a drag moves it (an outline follows the pointer until it is let go), **Turn** turns it round its middle (from −180° to 180°, from where it was when picked), Delete takes it away. **Erase**: a brush. A house added or moved belongs to the district of the block its middle is in. On ruins a house added stands whole, roofed. |
| Landmarks | **Place**: any of the eight pictures, at a width chosen beside the map (by default the app's own: castle 30 m, fortress 36, temple 30, shrine 8, tower 9, monument 6, lighthouse 10, tomb 8; from 3 m to 120 m), its footprint centred on the click. Houses and trees on its footprint make way, as when the app lays a town out; also when it is moved, made wider or given another picture. **Select**: a drag moves it; beside the map its picture (fixed while a linked entry's Kind decides it), its width, Delete, and the link to an entry as in View. **Erase**: a brush. |
| Streets | **Draw**: a road (8 m), street (5 m) or lane (3 m), chosen beside the map, clicked point by point; a point within 9 screen pixels of a street's or wall's own point goes onto it, else onto its line, so new streets join the old. It is finished by clicking its last point again, double-clicking or Enter; Backspace takes the last point off, Esc stops. Houses within its width (and 0.4 m) and trees under it make way. Where it crosses water it is drawn as a bridge, as the app's own. **Select**: its points are dragged (it is reshaped, and houses in its new way make way), a double-click on it puts in a point, Alt+click takes one out; its kind changed beside the map (a wider one makes way too); Delete. **Erase**: a brush; each street touched goes whole. |
| Walls | **Draw** as a street; clicking the first point again closes it round. A new wall gets a gate where a road or street (not a lane) crosses it, a tower at each corner and every 70 m (none within 14 m of a gate), as the app's own outer walls. Houses and trees it runs over make way. **Select** reshapes it as a street, its towers and gates moved onto the nearest point of its new line. **Gate** and **Tower**: a click on a wall puts one there, a click on one takes it out. **Erase**: a brush; a wall goes whole, with its towers and gates. |
| Districts | Beside the map, the districts with their number of blocks; the one chosen is painted with a brush over the blocks (the block under the brush, and those whose middle it reaches), shown as it goes, one undo step for a stroke; at the stroke's end the buildings' districts follow. Each can be renamed and recolored; a new one starts with no blocks and a color from the same set as the app's; deleting one gives each of its blocks to the district nearest it (the last one cannot be deleted). The districts are always shown in this mode. Maps without districts (villages, farms, towns under 1,000 people) have no blocks to paint. |
| Text | As the world map's Text mode (the same kinds and fonts; a click adds straight text, a drag along a line adds text that follows it), sized on every city map by a spacing of 12 m (`CITY_TEXT_SPACING`): a City label's letters about 11 m tall at 100%, a house's length. |
| Decorations | The world map's three, their sizes in meters: by default a compass rose 144 m across, a ship 42 m, a scale bar 22% of the map's width (as on the world map). A scale bar under a kilometer reads in meters and feet. Drawn over the buildings and landmarks, under the text. |
| Speed | Each building's drawing is now kept by building (`buildingDrawing` in `src/lib/city/render.ts`), seeded by where it stands rather than its place in the list, so taking one house away changes no other's shading or ruin. Measured (headless Chrome, here): on a walled city of 15,000 people (4,460 buildings), adding a house shows in about 60 ms; working out all the buildings again took 223 ms before this, 14 ms after. |

## City maps, part 4: size testing

How large a city map, and how many of them, a world can hold (Caleb: no limit if possible, the largest workable size found by testing). Measured here in headless Chrome, which draws in software (a Chrome drawing on a graphics card is probably quicker at filling shapes, not at making them), as on a window of 1,600 by 950 pixels at 2 device pixels a pixel (a Mac's screen; part 3's "about 60 ms" for an edit was measured at 1). Towns were laid out as the maker does, from a made-up place (a river, three roads, a forest biome unless said).

**One city map, by population** (the maker's first size):

| People | Kind | Side | Buildings | Trees | Laid out | First drawing | Whole map drawn again | Drawn at the opening zoom | A house added, shown | Record / blob |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2,500 | town | 600 m | 712 | 237 | 36 ms | 0.16 s | 55 ms | 103 ms | 105 ms | 21 KB / 74 KB |
| 15,000 | walled city | 1.45 km | 4,921 | 1,764 | 89 ms | 0.45 s | 0.22 s | 142 ms | 156 ms | 128 KB / 478 KB |
| 40,000 | city | 2.4 km | 13,460 | 8,700 | 0.16 s | 2.1 s | 0.70 s | 245 ms | 279 ms | 462 KB / 1.35 MB |
| 100,000 | city | 3.8 km | 34,190 | 15,738 | 0.34 s | 5.4 s | 1.3 s | 407 ms | 508 ms | 1.0 MB / 3.5 MB |
| 250,000 | city | 6 km | 86,796 | 33,142 | 0.64 s | 20 s | 2.8 s | 832 ms | 1.1 s | 2.4 MB / 8.9 MB |
| 12,000, the size slider at twice the first size | city | 2.6 km | 3,795 | 34,314 | 92 ms | 19 s | 1.4 s | 363 ms | 344 ms | 1.15 MB / 392 KB |
| 40,000, the size slider at its largest (3 times) | city | 7.2 km | 13,494 | 198,956 | 0.27 s | 627 s | 6.5 s | 1.5 s | 1.5 s | 6.8 MB / 1.4 MB |

Laying out stays quick at every size; the drawing is what limits it. **The first drawing grows with the square of the trees**: nearly all of it is spent making the trees' crowns into one shape, and in Chrome closing each crown's outline in a shape that already holds many others costs more the bigger the shape is (20,000 crowns: 5.8 s closed one by one, 6 ms not closed; 80,000: 98 s in one shape, 0.3 s in shapes of 250). The fields' outlines are made the same way. Woods grow with the ground round the town, so the maker's size slider brings many trees: in a forest biome, a town of 2,500 has 446 trees at the first size and 22,510 at the largest; a city of 12,000 has 2,268, then 27,070 at twice the size and 64,660 at the largest (in grassland a third to a half as many). The maker draws its preview after each **Lay out again** and each size, so it stops for as long. **Panning and zooming**: a city map is drawn again whole for each frame of a pan or a zoom (not, as the world map, moved and scaled until it stops), so the times in the "drawn at the opening zoom" column are a frame's: about 7 frames a second on a walled city of 15,000 here, 2 on a city of 100,000.

**Many city maps in one world** (kept through the store as the maker keeps them; the world map a generated one). A save after a change writes the world's record, which holds each city map's streets, squares, walls, districts, fields and trees (the buildings and ground are in its blob, written only when they change); every city map is read into memory when the world opens.

| City maps | Buildings in all | A save after a change | A save after a city map edit | Record | City blobs | Opening (the data) | Memory (JavaScript) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| none | | | | | | | 11 MB |
| 25 of mixed sizes (each 20: 10 villages, 5 towns, a port, 3 cities, a walled city) | 24,081 | 33 ms | 36 ms | 0.83 MB | 2.4 MB | 72 ms | 24 MB |
| 50 mixed | 47,538 | 52 ms | 51 ms | 1.6 MB | 4.7 MB | 113 ms | 35 MB |
| 100 mixed | 115,999 | 150 ms | 146 ms | 3.9 MB | 11.5 MB | 267 ms | 66 MB |
| 200 mixed | 232,671 | 201 ms | 209 ms | 7.4 MB | 23 MB | 584 ms | 115 MB |
| 10 cities of 40,000 | 136,855 | 195 ms | 194 ms | 4.1 MB | 13.7 MB | 286 ms | 71 MB |
| 25 cities of 40,000 | 342,819 | 332 ms | 340 ms | 10.2 MB | 34.4 MB | 725 ms | 162 MB |
| 50 cities of 40,000 | 685,591 | 550 ms | 576 ms | 20.4 MB | 68.7 MB | 1.4 s | 390 MB |

With 200 mixed: the world opened from its address to the map shown (the last made, a walled city) in 1.1 s; another city map (12,000 people) shown in 0.32 s; exported in 1.1 s (a 32 MB file), imported in 1.3 s. With 50 cities of 40,000: opened to the map shown in 2.8 s, another shown in 1.0 s, exported in 3.1 s (91 MB), imported in 4.0 s. Memory counts JavaScript only, not the drawings.

Caleb's answer, after these measurements:

| Question | Caleb |
| --- | --- |
| What to change | All four offered: trees made quickly, panning and zooming as on the world map, the streets, squares, walls, fields and trees stored apart, and only the map shown kept in memory. |

| Item | Choice |
| --- | --- |
| Trees and fields made quickly (`src/lib/city/render.ts`) | Each closed outline (trees' crowns, grass and bushes, fields, and the other closed lines; buildings already had a shape each) is made in a small path of its own and added to its layer, so closing it costs the same however much the layer already holds. The drawing is the same, pixel for pixel. |
| Panning and zooming (`src/city/CityCanvas.tsx`) | As on the world map: while the view moves, the last drawing is moved and scaled to match it, with a picture of the whole map behind it, and the map is drawn again once the view stops (110 ms after a pan, 260 ms after a zoom); the canvas stops being moved in the same moment it is drawn again, so no frame shows it moved twice. The picture (at most 4,096 device pixels a side) is drawn in idle time when what it shows has changed (0.4 s after, 2 s after an edit), or copied from the screen when the whole map has just been drawn at its scale. |
| Drawing close in (`Tiled` in `src/lib/city/render.ts`) | Chrome strokes the whole of a shape, even what is off the screen, so a close drawing of a big city spent most of its time on what was not seen. Buildings, trees, fields and the ruins' growth are split into square tiles (a sixteenth of the map's side, at least 150 m) by where each piece reaches, and only the tiles reaching the window are drawn. A few edge pixels can differ by a shade from the whole map drawn: Chrome picks how it smooths a shape's edges by how many points the shape has. |
| Stored apart (`CITY_FIELDS` in `src/lib/store.ts`) | A city map's streets, squares, walls, fields and trees go in its blob with its buildings and ground, written only when one of them changes. The record keeps the landmarks (they link to entries: deleting an entry takes the links off without reading any blob), the districts (about 37 KB at 40,000 people), the text and the decorations. Format 15 was not released then, so it was not raised; a blob written before this (buildings and ground only) is read with the rest from the record and written whole at the next save. |
| Only the map shown in memory (`loadCity`, `unloadHidden`, `cityLoaded` in `src/lib/store.ts`) | When a world opens, only the city map shown last is read whole; the others keep what is in the record (landmarks, districts, text, decorations) with the rest empty. Showing one reads its blob ("Opening the city map…" meanwhile). One shown before is let go of when another map is shown, once its changes are saved. One not in memory is never saved (its blob stays as it is) and is not changed by hand. A world in an older format and an exported file are read whole. The undo history of a city map edited is kept while the app is open, as before, so what it holds stays in memory too. Which map a world shows when it opens is kept by the world's ID, so an exported world imported back into the same browser opens on the map shown last. |

**Measured again** after the four, with the same scripts on the same machine (before → after):

| People | First drawing | Drawn at the opening zoom | A house added, shown | Whole map drawn again |
| --- | --- | --- | --- | --- |
| 2,500 | 0.16 → 0.15 s | 103 → 90 ms | 105 → 88 ms | 55 → 49 ms |
| 15,000 | 0.45 → 0.37 s | 142 → 105 ms | 156 → 131 ms | 0.22 → 0.22 s |
| 40,000 | 2.1 → 0.95 s | 245 → 109 ms | 279 → 152 ms | 0.70 → 0.68 s |
| 100,000 | 5.4 → 1.8 s | 407 → 125 ms | 508 → 227 ms | 1.3 → 1.3 s |
| 250,000 | 20 → 3.7 s | 832 → 126 ms | 1.1 s → 461 ms | 2.8 → 2.7 s |
| 12,000, twice the first size | 19 → 1.6 s | 363 → 110 ms | 344 → 121 ms | 1.4 → 1.4 s |
| 40,000, the largest size | 627 → 6.8 s | 1.5 s → 131 ms | 1.5 s → 197 ms | 6.5 → 5.8 s |

While the view moves, nothing is drawn now (the last drawing is moved and scaled), so a pan or a zoom no longer slows with the map's size (not timed frame by frame here); the drawing at the end is the "opening zoom" column when close in. The whole map drawn again has not changed: when all of a big city map is in view, drawing it once the view stops takes as long as before, and the page does not answer meanwhile (1.3 s at 100,000 people, 2.7 s at 250,000, 5.8 s for 40,000 on the largest ground). The picture behind the drawing is drawn as long, in idle time, after a change to what it shows.

| | 200 mixed | 50 cities of 40,000 |
| --- | --- | --- |
| A save after a change | 201 → 28 ms | 550 → 63 ms |
| A save after a city map edit | 209 → 98 ms | 576 → 214 ms (307 ms in a second run) |
| Record | 7.4 → 0.78 MB | 20.4 → 1.9 MB |
| City blobs (all stored the same: what left the record) | 23 → 29.6 MB | 68.7 → 87.2 MB |
| Opening (the data) | 584 → 33 ms | 1.4 s → 62 ms |
| Memory (JavaScript) | 115 → 21 MB | 390 → 29 MB |
| Opened from its address to the map shown | 1.1 → 0.58 s | 2.8 → 0.64 s |
| Another city map shown (now read from storage first, timed until drawn) | 0.32 → 0.27 s (12,000 people) | 1.0 → 0.37 s |
| Exported / imported | 1.1 / 1.3 s → 1.2 / 1.3 s (32 MB) | 3.1 / 4.0 s → 3.4 / 3.9 s (91 MB) |

## District names kept apart (after part 3)

At part 3's checkpoint two pairs of district names ran into each other on a generated city ("Scholars' Quarter" and "Old Town", "Castle" and "Merchants' Quarter"). Looked into before asking Caleb: each name went where its district had the most room (the spot farthest from its border), at a size from its district's area, and was never checked against the other names; long names are often wider than their district. Part 3 had not caused it: the same 56 generated towns (2,500 to 40,000 people, some on a coast or a river), laid out with the code from before part 3 and with part 3's, gave the same names in the same places, five towns with a pair of names over each other or touching (measured as boxes: the letters' height and width, with a little room), all cities of 25,000 people or more. Caleb's answer:

| Question | Caleb |
| --- | --- |
| How district names are kept apart | Moved apart: each name goes to the roomiest spot of its own district that is clear of the other names, at its usual size; only where no spot is clear is it drawn smaller until it fits. A name can still reach past its district's edge. |

| Item | Choice |
| --- | --- |
| How (`districtNames` in `src/lib/city/render.ts`) | The districts with the least ground are placed first (they have the fewest spots). Each name's spots are on a grid over its ground (23 by 23), the roomiest first; it takes the first whose box, with a third of a letter's height round it, is clear of the names already placed. Failing that, it is tried at 90%, 80%, … down to half its size; failing that too, it goes at half size where it covers the least. Names are measured at the largest they are drawn (the whole map in view); closer in they are smaller round the same middles, so they stay apart at every zoom. They are measured once the map's fonts have come (worked out again then). |
| Measured (headless Chrome, here) | On the same 56 towns: no names over each other (5 pairs before), 9 of 376 names moved, none drawn smaller. Placing the names takes 8 ms on a city of 12,000 people, 13 ms at 25,000, 18 ms at 40,000; it is done again only when the districts change (each dab of the district brush). |
| Also fixed | A district added by hand (part 3) has no blocks until it is painted; its name was drawn at the map's top-left corner until then. It now has no name until it has blocks. |

## Building plans, part 1: making and showing (format 16)

Built from Caleb's answers below. Parts still to come: 2, furniture and fittings, the layouts of the kinds that are not one building (bridge, port, battlefield, monument, mine), and ruins made ruined; 3, editing by hand (the tools to be settled with Caleb first); 4, size testing. Until part 2, those five kinds are laid out as a plain building, and a Ruin is laid out whole as the kind picked, not yet ruined; the maker says so.

| Item | Choice |
| --- | --- |
| Format 16 (released with building plans, part 1) | `WorldDoc.buildingPlans`, as agreed. Read back only when its landmark is a landmark record, one plan per landmark, with a size (`readBuildingPlans` in `src/lib/world/format.ts`); a kind the app does not know is read as a plain building, a door of a kind it does not know as a door, and a stair leading to no other level of the plan is left out. Worlds before 16 get none. Beside the agreed shape, one thing is stored on each room: whether it is open to the sky (`open`: a courtyard, shaded apart from the floors). What a room's floor is made of in the painterly look was stored too at first; Caleb had it taken out, so it is worked out from the room's level each time it is drawn (`levelFloor` in `src/lib/plan/render.ts`): earth below ground, stone on the ground floor (the lowest level above ground), wood on the floors above. The plan's `width` and `height` are its sheet: the footprint and a margin round it. |
| Its size | From the landmark's footprint on a city map when the entry is linked to one (the first it is linked to): its width by the depth its picture gives (see "Which landmarks" below). Otherwise the usual size for its kind: castle 30 × 30 m, fortress 36 × 36, temple 30 × 16.5, shrine 8 × 6.4, tower 9 × 9, lighthouse 10 × 10, tomb 8 × 6.4, monument 6 × 6, mine 60 × 60, bridge 40 × 8, port 80 × 60, battlefield 200 × 150, a plain building 24 × 16. The sheet has a margin of 30% of the longer side all round (between 4 and 12 m), for the hatching and for crypts reaching past the walls. |
| Levels | By kind at first: castle 3 floors and 1 below ground, fortress 2 and 1, temple 1 and 1 (a crypt), shrine 1, tower 4, lighthouse 5 (the top one the lantern), tomb 1 and 1, a plain building 2 and 1, mine 1 and 2, the others 1. In the maker, up to 8 floors and 3 levels below ground. Named Ground floor, Second floor and so on up; Cellar, Lower cellar, Deep cellar below, or Crypt, Lower crypt, Deep crypt under a temple, shrine or tomb. One level is shown at a time, picked from a list, the highest first. |
| How each kind is laid out (the app's own code) | A castle or fortress at least 26 m across: a courtyard inside curtain walls, a tower at each corner (round for a castle, square for a fortress), ranges of rooms along three sides, a gatehouse on the fourth; smaller, a keep (a plain building with thick walls and arrow slits). A plain building: rooms split from the floor until they are about the right size, doors between them, windows on the outer walls, a spiral stair in a corner through every level. A tower or lighthouse: round, a spiral stair against its wall to the north-east, the door to the south, one room on each floor (arrow slits on a tower, windows higher up, all round a lighthouse's lantern). A temple: west to east, a narthex, the nave and the sanctuary with an apse, a vestry and a chapel beside the sanctuary; a crypt and undercrofts under the sanctuary; a tower over the narthex for the floors above (a gallery, ringing chambers, the belfry). A shrine: a sanctum, with a porch where there is room; a crypt below, an upper room or bell chamber above. A tomb: a burial chamber and an antechamber; below, a passage reached by a stair from the burial chamber, reaching past the tomb above, with vaults off it on both sides (an ossuary at the end); deeper levels by a spiral stair at the passage's south end. Rooms are named from lists by kind and by size. Stairs between two levels are at the same spot on both, each leading to the other. |
| Style | The old-school dungeon map (a style reference only): the walls solid ink, the ground outside hatched in short strokes in clusters, reaching about 2.4 m out from the walls (more below ground) with a ragged edge, and the floors plain. Atlas: ink on the parchment. Painterly: the walls in grey stone, the ground outside olive (rock below ground), the floors in stone, wood or earth colors by their level, glass in the windows. Doors, double doors, arches, portcullises, secret doors (an S over the wall), windows and arrow slits each have their own mark; stairs are drawn with their treads and marked "up", "down" or "up & down". Room names are fitted inside their rooms clear of walls and stairs, and left out when they would be under 6 pixels tall. |
| Grid | Squares of 1.5 m from the sheet's top-left corner, on the floors only, shown by a **Grid** switch over the plan (off at first, remembered per world, `planGridShownFor` in `src/lib/session.ts`); left out when its squares would be under 4 pixels. |
| Where it is made and shown | On the landmark's page, a **Building plan** part: "Make a building plan" or "Open the building plan". The maker opens in the Map view: the plan's facts (its kind, its footprint and where it came from), the levels (floors and below ground, the usual for its kind at first), for a Ruin the kind it is laid out as (one at random at first), **Lay out again**, **Keep this plan**, **Cancel** (or Escape). Shown in the map's place, with the map list (a **Building plans** group), a note naming the landmark and when and as what it was laid out, the level, the Grid switch, the look and **Fit**; the readout gives the room under the cursor and the meters east and south of the top-left corner. It opens fitted, zooms in to 120 pixels to the meter, and is moved and zoomed as a city map (the city map's canvas made into one for both, `src/components/SheetCanvas.tsx`). A landmark on a city map linked to an entry with a plan has **Open the building plan** in its panel. |
| Stored apart | As city maps: a plan's levels are in a blob of their own (`<id>-plan`), written only when they change; only the plan shown is kept in memory whole, the others read when shown. Deleting the landmark entry deletes its plan (the warning says so); a plan is also deleted from the map list. |

## Building plans, part 2: furniture and fittings, the kinds that are not one building, ruins

Built from Caleb's answers below ("Building plans (asked after the city maps)"), and his answer on water (below). Still to come: part 3, editing by hand (the tools to be settled with Caleb first), and part 4, size testing. Plans kept before part 2 stay as they were made: no furniture, and not laid out again.

The bridge and the port each need water on the plan, which the stored shape did not have. Caleb's answer:

| Question | Caleb |
| --- | --- |
| How the water for a bridge and a port is had | Stored: each level can hold areas of water (the river under a bridge, the harbour at a port), drawn as water in both looks and changed by hand later like the rest. A new format (17); older worlds are brought forward with none. (The other choices were no water drawn, or water worked out from the layout each time, which could not be changed by hand.) |

| Item | Choice |
| --- | --- |
| Furniture and fittings (`furnish` in `src/lib/plan/furnish.ts`) | Once the rooms are laid out, each room gets what its name says it holds. A bedchamber or chamber has a bed, a chest at its foot, a wardrobe, a hearth and a table with chairs when large. Barracks have cots, a table with benches and a rack. A hall has a hearth on its long wall, long tables with benches, and a high seat at the far end. A kitchen has a hearth, a table with stools, barrels and a shelf. Stores, cellars, a pantry, a granary or a wine cellar have barrels, crates and sacks in clusters from a corner. A smithy has a hearth, an anvil and a workbench. A sanctuary or chapel has an altar (in a sanctuary, standing free as far from the doors as it can, facing them). A nave has pews in rows with an aisle; a narthex has a font. Crypts and vaults have sarcophagi; a burial chamber has one in its middle; an ossuary has niches. A courtyard has a well, a gate chamber a windlass, a lantern its lamp, a belfry its bell, a stable troughs, a garderobe a privy against its thickest wall, and so on. Each piece goes in turn against a wall (its back to it), in the middle, in a cluster or round a table. It is kept clear of the walls, the doorways (a circle round each door), the stairs and the room to step on and off them, the stairs' words, the windows (tall pieces only) and the pieces already placed; what does not fit is left out. The spots are scored and the best that fits is taken, with a little chance so rooms of the same kind differ. It has its own random from the plan's seed, so the layout itself is the same with or without it. A room drawn over another (a shed in a yard) keeps the other's pieces out of it. A room with no walls (a mine's tunnels) puts pieces against its sides, away from where it opens into another. |
| Furniture drawn (`src/lib/plan/furniture.ts`) | From above (a port's bollards and cranes too), each kind its own drawing in code: ink outlines on the paper in the atlas look, colors in the painterly look, the small details only from 7 pixels a meter. Stored as the agreed `PlanFurniture` (kind, middle, turn, size across; its depth comes from its kind). A kind the app does not know is drawn as a box, so new kinds need no format change. Room names keep off the furniture where they can. |
| A mine (`mine` in `src/lib/plan/sites.ts`) | The Pithead: a fenced yard with a gate to the south, the headframe over the shaft, and a ladderway down the shaft through every level. A winding house stands by the shaft; an ore store, a smithy, an office and a store are round the yard, apart from each other, the way from the gate to the shaft kept clear. Spoil heaps lie in the far corners. With a second floor, a loft over the winding house, up its own stair. Each level below is tunnels cut from the rock (rooms with ragged sides and no walls). A shaft station (a landing on the deeper levels) has two to four drifts off it, some with a jog, and crosscuts off those. At the ends are stopes and an ore chamber; there is a pump room at the bottom, a store at the top, and carts in the drifts. The tunnels reach out under the ground round the pithead: a small mine's sheet is made larger for them (at least about 36 m across). |
| A monument (`monument` in `sites.ts`) | Its base: a few steps all round (by its size) up to a flat top with the monument on it (a statue), and braziers at the corners when there is room. With more floors, sheer tiers step in above the base, each standing solid on the terrace below it (drawn hatched, as the ground outside) with a flight up its south face. The top one is the Platform with the monument. Below ground, a vault under it, reached by a stair from the base. Its terraces are stone at every level. |
| A battlefield (`battlefield` in `sites.ts`) | Two camps facing each other across the field, west and east, each inside a palisade, with a gate toward the enemy and one behind. Rows of tents face the main lane between the gates, with the commander's pavilion at the back of the lane and campfires along it. Horse lines (troughs) and parked wagons are at the back; rows of stakes stand before each camp. |
| Format 17 (released with building plans, part 2) | `PlanLevel.water`: areas of water, each an ID and an outline (`PlanWater`). Where an outline meets the sheet's edge the water runs on past it (no shore drawn there). Read back with at least three points (`readPlanBulk`); a plan's levels are stored apart from the world, so a level from before 17 is simply read as having none. |
| Water drawn | Over the ground and its hatching, under the floors (a bridge's deck and a port's quays stand over it). Atlas: a cool grey over the paper, small wave marks in the ink, and ripples along the shore fading outward, as on the city maps, with an ink shore line. Painterly: the map's sea blue, lighter shallows along the shore in bands (no blur, which costs more the closer in), and the map's coast line. |
| A bridge (`bridge` in `src/lib/plan/sites.ts`) | Laid out running east to west, then turned to run along its footprint's longer side. The deck spans a river running north to south under its middle, the banks ragged, out to the sheet's edges. Parapets run along both sides; piers stand about 8 to 14 m apart, each with a pointed refuge over its cutwater on both sides. A gate tower stands at each end (a bridge under 24 m long has one in its middle). In each, the gate passage has a portcullis on its outer face and an arch toward the river (both portcullises on a tower in the middle). Beside it, a guardroom with a spiral stair up. Above, a guardroom on each floor and the tower top open to the sky, with arrow slits. Levels: 1 to 3 floors (Deck, Tower rooms, Tower tops), 2 at first; none below. Water is on every level. |
| A port (`port` in `sites.ts`) | Laid out with its water to the south, then turned so the water is on a side picked at random (south, west, north or east). A stone-edged quay runs along the water across the footprint; beyond the footprint the shore is ragged. One to three piers reach out into the harbour, with bollards along them. Along the quay's edge are bollards, a crane for about every 40 m (its jib out over the water) and goods in heaps. Behind the quay, a row of warehouses, lanes between some, each with double doors onto the quay. They hold goods stacked in rows, two deep with aisles between. Over them are Lofts (sacks and crates, windows over the quay) and below them Cellars, with a straight stair along each one's back wall. Levels: 1 to 3 floors (Quayside, Lofts, Upper lofts), 1 at first; 0 or 1 below (Cellars). Water is on every level above ground. |
| Turned a quarter turn at a time (`turnLevels` in `src/lib/plan/parts.ts`) | A bridge and a port are laid out one way round and then turned whole: every point and every direction (doors, windows, stairs, furniture). The plan's sheet is the footprint's either way. |
| Levels by kind (`KIND_RANGE`, `levelRange` in `src/lib/plan/generate.ts`) | Usual levels as before. A mine has 1 or 2 floors (the Pithead, and the Loft) and 1 to 3 levels below (First, Second, Third level). A battlefield has one level (The field). A monument has 1 to 4 floors (Base, Second tier, Third tier, Fourth tier) and 0 or 1 below (Vault). A bridge and a port are as above. The other kinds keep 1 to 8 floors and 0 to 3 below. The maker offers only these. Every kind now has its own layout; a Wonder or a Kind typed in is still laid out as a plain building. |
| A Ruin made ruined (`ruin` in `src/lib/plan/ruin.ts`) | Laid out whole as the kind picked in the maker, furnished, then made ruined, with a random of its own. The walls are kept as the stretches still standing: about 80% on the ground floor, less on each floor up, less again on the top one, and about 90% below ground; thick walls stand better than thin ones. Heaps of stone (rubble) lie in the gaps, to either side. The floors have fallen through in places: more often the higher the level, and only where there is a room below to fall into. Each hole is a ragged outline in its room, clear of its walls and the stairs, and the fallen floor lies as rubble on the level below under it. The doors have rotted away to their doorways (drawn as arches; a secret door stays one). Doors and windows in fallen stretches go with them. Furniture made to last (altars, fonts, wells, sarcophagi, hearths, statues, troughs, anvils and the like) stays; about a fifth of the rest stays; nothing stays in a hole or under rubble. The rooms, their names and the stairs are kept. Drawn with the holes as a dark drop with a ragged ink edge, and the rubble as heaps of stones over the broken wall ends. |
| The floors' edge | An ink line round all the floors of a level, drawn under the walls. It shows alone round rooms with no walls (a mine's tunnels) and in a ruin's gaps (the line of the fallen wall's footing). |
| Names on a large sheet | Up to 1.2% of the sheet's longer side (instead of at most 1.3 m), so the names on a large sheet (a battlefield's camps) can be read with the whole sheet in view; a sheet under about 108 m is as before. |
| Measured (headless Chrome, here) | Laying out with furniture: a plain building 24 × 16 m, 20 ms; a castle 60 × 50 with 3 floors and a cellar, 120 ms; a fortress 140 × 140 with 4 floors and 3 below, 170 ms; a mine 200 × 200 with 3 levels below, 76 ms; a battlefield 400 × 400, 2 ms; the castle and fortress made ruined, 100 and 190 ms; a bridge 200 × 20 m, 3 ms; a port 80 × 60 with 3 floors and cellars, 25 ms, and 300 × 200, 140 ms. |
| Code | The helpers the layouts share (a level as it is laid out, rooms, walls, doors, stairs) moved to `src/lib/plan/parts.ts`; the kinds that are not one building are in `sites.ts`, ruins in `ruin.ts`. |

## Building plans, part 3: editing by hand (asked after part 2)

After part 2 was merged Caleb asked for part 3. Already settled ("Building plans (asked after the city maps)"): levels can be added or deleted by hand. His answers:

| Question | Caleb |
| --- | --- |
| What can be changed on a plan by hand | All of it, each with Undo as on city maps: walls (draw, reshape, delete, how thick); doors and windows (place, move, delete in a wall, their kind and width); rooms (rename, change their outlines, add, delete, open to the sky); stairs (place, move, turn, delete, straight or spiral, the level each leads to, its other end following); furniture and fittings (place any of the app's kinds, move, turn, resize, delete); text and decorations (as on city maps); water (draw, reshape, erase); ruin damage (add and take away rubble and fallen-through floors, on any plan, not only ruins). |
| Rooms and walls | A click inside an area closed by walls makes a room filling it; a room's outline can also be drawn or reshaped point by point. Rooms never change by themselves when walls change. |
| A level added by hand | Starts with the outside walls of the level next to it, with no rooms, doors or furniture inside, so it lines up with the floor below or above. |

Built from those answers (the builder's choices; nothing was added to the stored shape, so format 17 is unchanged):

| Item | Choice |
| --- | --- |
| Modes | A **Mode** dropdown over the plan, as on the city maps: **View** (as before), **Levels**, **Walls**, **Doors and windows**, **Rooms**, **Stairs**, **Furniture**, **Water**, **Ruin damage**, **Text**, **Decorations** (`src/plan/PlanView.tsx`; panels in `src/plan/PlanPanels.tsx`; what the tools work out in `src/lib/plan/edit.ts`). Each works on the level shown. The plan is moved with the hand button or H, by holding Space, or with the middle button; [ and ] size a brush (from 0.5 m to 24 m across). Erase brushes outline in red what they would take, with no circle. Every change goes through `setPlanLevels` in `src/lib/store.ts`. |
| Undo | One history for each plan, kept while the app is open (not stored), as a city map's: the buttons, Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y. A click, a drag or a brush stroke is one step; a slider dragged or a field typed into within a second is one step. Undoing shows the level the change was made on. |
| Levels | Beside the plan, the levels top first; a click shows one. **Add a floor on top** and **Add a level below ground** (a level is added at the top or the bottom only, so the levels between stay as they are). A new floor is named by its place (Second floor, Third floor…), a new level below Cellar, then Lower cellar, then Level 3 below; each can be renamed. Its walls are those of the level next to it that have no room on one side (a room open to the sky counts as outside): a wall kept whole keeps its shape; where only some of a wall is outside, those stretches are kept as walls of their own. **Delete this level** (not the last one; Undo brings it back) takes with it the stairs on other levels that led to it. |
| Walls | **Draw**: clicked point by point, at a thickness set beside the plan (0.5 m at first, from 0.05 to 6 m); a point within 9 screen pixels of a wall's corner, a room's or water's corner, or where two walls meet goes onto it, else onto a wall's line, so new walls join the old. Shift keeps each stretch to steps of 45°. A point past the sheet's edge is put on the edge. It is finished by clicking its last point again, double-clicking or Enter (open), or by clicking its first point again (closed round); Backspace takes the last point off, Esc stops. **Select**: its points dragged, a double-click on it puts in a point, Alt+click takes one out; its thickness and length beside the plan; Delete. The doors and windows in a wall reshaped move to the nearest spot on its new line. **Erase**: a brush; each wall touched goes whole, with its doors and windows. Nothing else changes when walls change: rooms, furniture and stairs stay where they are (Caleb, for rooms). |
| Doors and windows | **Place**: the kind and width chosen beside the plan (door 1 m, double door 1.8, arch 1.6, portcullis 2.4, secret door 1, window 1, arrow slit 0.5) go into the wall nearest the click, within 0.6 m or 12 screen pixels, turned along it; a click away from walls says why nothing was placed. **Select**: dragged, it goes to the nearest spot on a wall near where it is let go (another wall, if it is dragged there); its kind (a door's among the doors', a window's among the windows') and width beside the plan; Delete. **Erase**: a brush. |
| Rooms | **Fill** (Caleb's choice): a click finds the space round it closed by walls (to 4 to 30 cm, by the sheet's size), and its outline is made straight and put along the walls' middle lines, as the app lays out its own rooms (the walls are drawn over the room's edge). A click in a room already there fits that room to the walls again (keeping its name and the rest); elsewhere it makes a new room with the name set beside the plan ("Room" at first). A click where walls do not close round the spot, in a wall, or in a space too small says why nothing was made. **Draw**: its outline clicked point by point, onto walls and corners as a wall is; finished as a closed wall. **Select**: its points dragged, put in and taken out as a wall's; beside the plan its name, **Open to the sky**, its area in m², Delete. **Erase**: a brush. |
| Stairs | Each flight is two stairs, one on each level, at the same spot (as the app lays them out). **Place**: a click places one with the settings beside the plan (straight or spiral; 1.2 m wide, a straight one 3 m long, its way up north; leading to the level above, or below on the top floor); a drag from the foot to the top draws a straight one that long, that way. A spiral clicked inside one already there goes through it, so one spiral can lead through several levels. **Select**: a drag moves it, and its other ends with it; beside the plan straight or spiral, its width and length, a turn, the level it leads to (its other end moves there), Delete (its other ends go too). **Erase**: a brush; the other ends go too. |
| Furniture and fittings | **Place**: any of the app's kinds (sorted by name), at its usual size (changeable) and facing south, west, north or east, chosen beside the plan. **Select**: a drag moves it; its kind, size and a turn beside the plan; Delete. **Erase**: a brush. Pieces are never moved aside by walls or other pieces. |
| Water | **Draw**: outlines clicked as a room's (on the sheet; where one runs along the sheet's edge, the water runs on past it, as the app's own). **Select**: its points dragged, put in and taken out; Delete. **Erase**: a brush. |
| Ruin damage | On any plan (Caleb). **Rubble**: a click drops a heap of stones at the size set beside the plan (1.6 m across at first); a drag lays heaps along it. **Fallen floor**: a click in a room (not one open to the sky) opens a ragged hole there, as a ruin's own, clear of the walls; where it does not fit at the size set, it is made smaller until it does, and a click where none fits says so. A hole made by hand puts no rubble on the level below (the app's own ruins do). **Erase**: a brush, over heaps and holes. |
| Text and decorations | As on the city maps (the same tools, kinds and fonts), sized on every plan by a spacing of 1.2 m (a City label's letters about 1.1 m tall at 100%); decorations sized in meters, by default a compass rose 14.4 m across, a ship 4.2 m, a scale bar 22% of the sheet's width. |
| Fixes to part 2 found here | The ripples along water's edge in the atlas look were drawn widest last, over the others, so only one showed; now the widest is drawn first. A room's name now keeps off a straight stair by the stair's own turned outline (not a square as wide as its length), and tries spots to either side when its middle is taken, so names in narrow rooms beside stairs show; names on existing plans can sit a little differently. |
| Speed | The hatching round the walls is kept by the level's walls and rooms, so an edit that does not change them (furniture, text) does not work it out again. |

## Building plans, part 4: size testing

How large a plan, and how many of them, a world can hold (as for regional and city maps, Caleb: no limit if possible, the largest workable size found by testing). The largest plan the app makes is one whose landmark is 120 m wide on a city map (the widest a landmark can be made there), with the maker's most levels (8 floors and 3 below); by kind alone, a battlefield is the largest sheet (200 × 150 m). Measured here in headless Chrome, which draws in software, as on the plan's canvas in a window of 1,600 by 950 pixels at 2 device pixels a pixel (a Mac's screen); the level drawn is the one with the most in it.

**One plan:**

| Plan | Sheet | Levels | Rooms | Furniture | Laid out | First drawing | Drawn again | Close in (40 px/m) | Closest (120 px/m) | Every level shown once | A piece added, drawn | A wall added, drawn | A room filled | Stored |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Tower 9 × 9 m, 4 floors | 17 × 17 m | 4 | 4 | 26 | 51 ms | 99 ms | 20 ms | 20 ms | 37 ms | 29 ms | 19 ms | 20 ms | 9 ms | 9 KB |
| Castle 30 × 30, 3 floors and 1 below | 48 × 48 | 4 | 30 | 116 | 75 ms | 150 ms | 42 ms | 48 ms | 20 ms | 70 ms | 48 ms | 52 ms | 23 ms | 39 KB |
| Fortress 36 × 36, 2 and 1 | 58 × 58 | 3 | 28 | 179 | 60 ms | 153 ms | 36 ms | 50 ms | 31 ms | 75 ms | 40 ms | 43 ms | 34 ms | 29 KB |
| Plain building 24 × 16, 2 and 1 | 38 × 30 | 3 | 19 | 165 | 41 ms | 128 ms | 45 ms | 63 ms | 36 ms | 57 ms | 44 ms | 47 ms | 17 ms | 21 KB |
| Castle 120 × 120, 8 and 3 | 144 × 144 | 11 | 78 | 427 | 261 ms | 131 ms | 18 ms | 33 ms | 29 ms | 217 ms | 28 ms | 62 ms | 30 ms | 118 KB |
| Fortress 120 × 120, 8 and 3 | 144 × 144 | 11 | 82 | 544 | 203 ms | 132 ms | 21 ms | 35 ms | 31 ms | 208 ms | 23 ms | 42 ms | 32 ms | 89 KB |
| Plain building 120 × 120, 8 and 3 | 144 × 144 | 11 | 65 | 627 | 483 ms | 117 ms | 19 ms | 31 ms | 30 ms | 202 ms | 20 ms | 39 ms | 54 ms | 150 KB |
| Temple 120 × 66, 8 and 3 | 144 × 90 | 11 | 42 | 440 | 90 ms | 133 ms | 27 ms | 37 ms | 36 ms | 136 ms | 30 ms | 40 ms | 42 ms | 60 KB |
| Mine 120 × 120, 2 and 3 | 144 × 144 | 5 | 90 | 97 | 73 ms | 132 ms | 15 ms | 80 ms | 44 ms | 112 ms | 16 ms | 33 ms | (tunnels: no walls round) | 47 KB |
| Port 120 × 120, 3 and 1 | 144 × 144 | 4 | 36 | 899 | 82 ms | 172 ms | 24 ms | 52 ms | 38 ms | 98 ms | 33 ms | 52 ms | (on the quay: open) | 88 KB |
| Battlefield 200 × 150 | 224 × 174 | 1 | 2 | 253 | 3 ms | 133 ms | 20 ms | 19 ms | 18 ms | 19 ms | 20 ms | 59 ms | 35 ms | 20 KB |
| Fortress 120 × 120, 8 and 3, ruined | 144 × 144 | 11 | 82 | 94 | 216 ms | 141 ms | 21 ms | 37 ms | 32 ms | 237 ms | 28 ms | 45 ms | (in a gap: open) | 81 KB |

The first drawing includes what is done once for any plan (the fonts and patterns made), so even a tower's takes about 0.1 s. A level is worked out when it is first shown and again after each change to it; with its drawing, that took 15 to 62 ms at every size. Adding a level by hand (its outside walls) took at most 6 ms, and snapping a point under 1 ms.

**Many plans in one world** (kept through the store as the maker keeps them; the world map a generated one). Each plan's levels are in a blob of its own, written only when they change, and only the plan shown is kept in memory, so the world's record holds little for each (its landmark, kind, size and seed).

| Plans | A save after a change | A save after a plan edit | Record | Plan blobs | Opening (the data) | Memory (JavaScript) |
| --- | --- | --- | --- | --- | --- | --- |
| none | | | | | | 11 MB |
| 25 of each kind at its usual size (tower, castle, fortress, temple, shrine, plain building, lighthouse, tomb, mine, port in turn) | 18 ms | 17 ms | 0.01 MB | 0.5 MB | 22 ms | 14 MB |
| 50 of each kind | 20 ms | 17 ms | 0.01 MB | 0.9 MB | 10 ms | 15 MB |
| 100 of each kind | 28 ms | 17 ms | 0.03 MB | 1.8 MB | 15 ms | 15 MB |
| 200 of each kind | 10 ms | 9 ms | 0.05 MB | 3.7 MB | 22 ms | 15 MB |
| 25 castles 120 × 120 with 8 floors and 3 below | 13 ms | 19 ms | 0.01 MB | 3.0 MB | 23 ms | 14 MB |
| 50 of those | 20 ms | 22 ms | 0.01 MB | 5.9 MB | 22 ms | 14 MB |
| 100 of those | 30 ms | 10 ms | 0.03 MB | 11.8 MB | 17 ms | 15 MB |
| 200 of those | 10 ms | 10 ms | 0.05 MB | 23.6 MB | 20 ms | 15 MB |

With 200 of each kind: the world opened from its address to the plan shown in 0.33 s; another plan (a castle) shown in 88 ms (49 ms of it reading it from storage); exported in 0.17 s (a 5.3 MB file), imported in 0.17 s. With 200 of the largest castles: opened to the plan shown in 0.34 s, another shown in 0.10 s, exported in 0.70 s (25 MB), imported in 0.71 s.

**Editing in the app**, on a 1,600 by 950 window at 2 device pixels a pixel: the longest pause between frames after each action (the page cannot answer meanwhile; a frame is 17 ms).

| Action | Castle 120 × 120, 8 and 3 | Plain building 120 × 120, 8 and 3 | Castle 30 × 30, 3 and 1 |
| --- | --- | --- | --- |
| Another level shown | 50 ms | 50 ms | 67 ms |
| The look switched | 33 ms | 33 ms | 50 ms |
| A piece of furniture placed | 50 ms | 50 ms | 67 ms |
| A wall's point clicked | 17 ms | 17 ms | 33 ms |
| The pointer moved while drawing a wall | 50 ms | 50 ms | 67 ms |
| The wall finished | 50 ms | 33 ms | 67 ms |
| A room filled | 100 ms | 117 ms | 117 ms |
| An erase stroke | 50 ms | 33 ms | 50 ms |
| Undo | 50 ms | 50 ms | 50 ms |
| Zoomed in (until drawn again) | 83 ms | 33 ms | 50 ms |
| Panned | 67 ms | 50 ms | 33 ms |

**Undo**: 250 pieces of furniture placed one at a time on the largest castle (the history keeps the last 200 steps) took the page's memory from 11.6 to 15.9 MB, the pieces included.

No limit is set and nothing was changed: a plan at the largest size the app makes is as quick to show and edit as a usual one, and many plans cost little, since only the plan shown is in memory. As things stand, the maker offers up to 8 floors and 3 levels below ground (the builder's choice in part 1), more can be added by hand (part 3, with no limit), and a plan's sheet follows its landmark (at most 120 m wide from a city map; by kind, a battlefield is 200 × 150 m).

## Building plans (asked after the city maps)

Next in the build order (regional maps, city maps, building plans). Already settled (see "Regional maps, city maps and building plans"): a building plan belongs to a landmark entry; its levels are floors, or common elevation planes, one shown at a time; it opens from its landmark. Caleb's answers now:

| Question | Caleb |
| --- | --- |
| How a plan is made | Laid out by the app, then by hand, as city maps: the app lays out rooms, walls, doors and stairs from the landmark's kind (and its place on a city map, if it has one), with a preview to lay out again before keeping; after that it changes only by hand. |
| What it shows | Walls, doors, windows and the stairs between levels; room names; furniture and fittings (beds, tables, altars, hearths and the like, drawn from above); text and decorations (a compass rose, a scale bar), as on the maps. |
| Which landmarks | Any landmark entry, made from its page. One linked to a landmark on a city map opens from there too. (A city map's landmark is stored as its middle, its width and a kind, and stands on a footprint of that width by a depth set by its picture, which follows the linked entry's Kind: a temple 0.55 of its width, a shrine or tomb 0.8, the others square. The plan follows that rectangle. This note first said only its width could be followed; corrected after part 1.) |
| Look | Follows the look switch, as the maps and entry pages: ink on parchment in the atlas look, color in the painterly look. |
| How many levels | Worked out from the landmark's kind (a shrine one, a castle several with a cellar), shown in the maker and changeable there, as a city map's size. Levels can be added or deleted by hand later. |
| Style reference | An old-school dungeon map: the hand-drawn tabletop style, walls hatched outside, a square grid on the floors. A style reference only, looked at, never copied. |
| Grid | Squares of 1.5 m (5 feet, as tabletop maps use), shown by a switch, off at first. |
| Ruins | A landmark of the Ruin kind is laid out as a whole building, then made ruined (fallen walls, rubble, missing floors), as a ruined town is; then changed by hand. |
| What a Ruin is laid out as first | Picked in the maker from the building kinds (castle, fortress, temple, shrine, tower, lighthouse, tomb), one at random at first. |
| Kinds that are not one building | Their own layouts: a bridge as its deck with towers, a port as quays and warehouses, a battlefield as camps, a monument as its base; a wonder, and kinds typed in that the app does not know, as a plain building (a hall with rooms). Castle, Fortress, Temple, Shrine, Tower, Lighthouse and Tomb are laid out as buildings, a Mine as tunnels on its levels. |
| Where a plan is shown | In the Map view, in the map's place, as a city map is, with its own tools, zoom and the look switch; listed in the map list; opened from the landmark's page and from the landmark on a city map. |
| Deleting the landmark entry | Deletes its plan, and the warning says so, as a settlement's city map. |

The stored shape (format 16), shown to Caleb and agreed: `WorldDoc.buildingPlans`, a list beside the city maps. Each plan: its landmark entry (one plan per entry); when it was made and what it was laid out from (a seed, the kind, ruined or not); its size in meters, taken when it is made and kept as made (from the landmark's footprint on a city map when the entry is linked to one, the first it is linked to; otherwise from the kind); its levels, lowest first, each with a name and its parts: walls (lines with a thickness; in ruins, the stretches still standing), doors and windows (where, which way, how wide, a kind), stairs (where, which way, how wide and long, straight or spiral, the level they lead to), rooms (a name and an outline; in ruins, where the floor has fallen), furniture and fittings (a kind, where, which way, a size), rubble (ruins), text and decorations. The levels' parts are stored in a blob of the plan's own (`<id>-plan`), written only when they change, and only the plan shown is kept in memory, as city maps. Units are meters from the top-left corner, north up.

## City maps (asked after the regional maps)

Caleb kept regional maps as they are, and moved on to city maps, next in the build order. His answers (they replace the earlier city map answers where they differ):

| Question | Caleb |
| --- | --- |
| Regional maps' open choices | Kept as they are: no Export on a regional map, the 2-pixel frame, the name "regional map". |
| How a city map is made | Generated, then edited by hand: made from its settlement's page, the app lays out its streets, walls and buildings from the settlement (its kind and population) and the ground around it, with a preview to generate again before keeping; after that it is changed by hand. Nothing changes by itself. |
| What it shows | Streets and buildings; walls and gates; districts; the outskirts (fields, farms, the roads leading out). |
| How buildings are drawn | From above, as a plan; the important buildings (castle, temple and the like) as pictures seen from the south. |
| Its ground | Taken from the world map round the settlement when it is made, and kept as made: later changes to the world map do not reach it (as regional maps). This replaces "the regional map when the settlement is placed on one". |
| Its size | Worked out from the settlement's population (from its kind, when no population is given), shown in km before it is made, and changeable there. |
| Landmark buildings | Can be linked to landmark entries, so they show on the entry's page; the building plans (later) open from them. Unlinked ones are just buildings. |
| Districts | Named and colored on the city map itself, not entries. |
| Style | Watabou's Medieval Fantasy City Generator, "but a much closer perspective and in the same medieval drawn style as our maps": zoomed in closer (bigger buildings, with more detail, the town filling more of the map), still seen from above; ink on parchment in the atlas look, color in the painterly look. A style and technique reference only, as the Nortantis art packs and FEGBA: looked at on its itch.io page, never copied, traced or kept in the repository; its source code is under GPL-3.0, so none of it is used. |
| Water | Chosen when it is made. On the default world (4,000 by 3,000 km) a polygon is about 27 km across, with the settlement in its middle and coasts and rivers along its edges, about 13 km away, while a town and its fields cover a few km: at true distances most towns would have no water. So each coast, lake or river touching the settlement's polygon is listed with a switch: brought to the town (on the side it is on, and running the way it runs) or left out. |
| A settlement not placed on the world map | Placed first (its page says so): the ground comes from its place. |
| Deleting a settlement with a city map | The city map is deleted with it, and the warning says so. Landmark entries linked on it stay; only their links to it go. |
| Ruins | A settlement of the ruins kind is laid out like any town, then drawn ruined: broken walls, roofless or missing buildings, overgrown streets. |

## Regional maps, city maps and building plans (asked after the zooming fixes; not built yet)

Caleb's next ideas: two more sizes of map besides the world map, a regional map (a zoomed-in area of the world map, in more detail) and a city map (the layout of a city), and, within that, the layout of a single building. For later; asked now so the plan can be settled first. A world holds one map today (`map` in `src/lib/world/types.ts`), so these need a change to the agreed data shape and the save format, asked before it is made.

| Question | Answer |
| --- | --- |
| A regional map, once made | Stands on its own (for simplicity): later changes to the world map do not reach it. |
| Showing regional maps on the world map | No need: regional maps are a separate thing. |
| Entries on both maps | One entry, with places on each map; a regional map can also have nodes of its own, where they are too fine for the world map. |
| More detail on a regional map | Mountains and the rest more realistically sized, as the area is smaller, and more realistic detail; not new art. |
| Regional maps of regional maps | No: one level is enough. |
| "Specific buildings" | The layout of a single building, with a view for each level (floor). |
| What a city map belongs to | Always a settlement entry; ruins too, if possible. |
| A city map's surroundings | Its geography is taken from the map around it; the plants are not. |
| Looks | Both looks (atlas and painterly), if possible. |
| How many maps a world can hold | No limit, if possible: the largest workable size is to be found by testing. |
| Inspiration for regional maps | FEGBA maps (the Game Boy Advance Fire Emblem map style), the mountains above all. A style reference only, as with the Nortantis art packs: drawn in code, never copied or traced. |
| How FEGBA applies | Not pixel art: the same shape and scale, in both looks. Reference: the FE7 (The Blazing Blade) and FE8 (The Sacred Stones) chapter maps on the Fire Emblem Wiki, looked at, never copied or kept in the repository. What they show: each mountain is one mass covering its real ground, often a long range running at a slant, many map squares long beside towns and forts one square wide; a crest of several peaks; lit slopes to the left and shaded slopes to the right, in ribs running down from the crest; a ragged foot, with small single peaks and low rolling hills round it. FE8 adds: long ranges running side by side at the same slant, filling most of a map in mountain country, with the green valleys and passes between them; deeper shade; grey and pale lilac mountains in the cold north, cream ones elsewhere. |
| Mountains on a regional map | Painted over polygons as areas (like biomes); the app draws each area as a range (crest, peaks, lit and shaded ribs, a ragged foot, small peaks round it). Made from the world map's mountains, at their real size, when a regional map is made. Caleb: "everything else will look alright". |
| Hills on a regional map | Stay icons. |
| Mountain colors on a regional map | On the painterly look, by the biome they stand in (as FE8's grey and lilac in the cold, cream elsewhere); on the atlas, in ink. |
| Mountain size on a regional map | More or less the true size of the mountains, for the map's scale. |
| What a building plan belongs to | A landmark entry. |
| A building plan's levels | Floors, or common elevation planes, one shown at a time. |
| Ruins and city maps | A settlement drawn as ruins is already a settlement, so it can have a city map; landmark entries typed Ruin need no exception. |
| Where a city map's surroundings come from | The regional map when the settlement is placed on one, otherwise the world map (land and sea, rivers, high ground); the city map draws its own finer shapes. |
| Build order | Regional maps, then city maps, then building plans, each with a checkpoint; the largest workable size tested along the way. The data shape and format change with the first of them, shown to Caleb before it is made; worlds made before are brought forward. |
| Where they open | The Map view lists the world map and its regional maps; a settlement's page opens or makes its city map; a building plan opens from its landmark. |

The regional map answers on detail and mountains above were later replaced: regional maps are sections of the world map (see "Regional maps as sections of the world map").

## Zooming without the blip or the blank (after the automated tests)

Caleb's feedback: "zooming in the screen blips then loads everything, and zooming out the screen outside the zoomed in part is blank then suddenly appears." While the wheel turns, the last drawing is moved and scaled; the map is drawn again 260 ms after it stops (his earlier choice: not between notches). Recorded frame by frame on a generated map:

| Found | Change |
| --- | --- |
| The blip: the new drawing was put on the canvas, but the canvas was still moved and scaled until the page caught up, so for one frame the new drawing showed moved and scaled a second time (zooming in, about 2.5 times too large; zooming out, about six times too small). | The canvas stops being moved and scaled in the same moment it is drawn again (`flushSync` in `draw`, `src/map/MapCanvas.tsx`). Checked: in the frame after every drawing, nothing is left over. |
| Zooming in, the icons were first drawn from drawings made for the old size (thicker, darker lines), and about 0.4 s later from new ones (about 7% of the screen changed). | Caleb's pick: their drawings at the new size are made while the wheel turns (`prepare` in `src/lib/map/render.ts`), in slices of about 10 ms. Right after a turn of the wheel Chrome was found to offer no idle time for about 200 ms, so a slice is done after 4 ms at most. On a generated map the drawing made when zooming stops then had them all, in each of four tries (it took 48 to 80 ms instead of 79 to 145), with no second drawing; nothing held the page up for over 40 ms while zooming. |
| Zooming out, only the shrunk last drawing showed, with nothing round it. | Caleb's pick: a picture of the whole map behind the canvas (`drawWhole`), shown only while the canvas is moved and scaled, in the look shown. The whole map fitted to the window at the screen's pixels (at most 4,096 a side; about 13 MB, and as much again for its icons' layer), drawn by the same renderer as the screen, as the screen would draw it at that zoom. Drawn again in idle time once drawing has paused: 0.4 s after a change to all of it (the look, the biome colors, the overlays shown, the window's size), 2 s after edits (so not between strokes), waiting a second at most for idle time. It also fills the edges while the map is dragged. |
| Its cost, here, at a Mac's pixels | A generated map: about 90 ms in the atlas look, 115 to 180 ms painterly. The dense map (43,000 plants placed by hand): about 240 to 280 ms, about what one drawing of the screen at that zoom costs; it first took 405 to 470 ms, drawing the plants the screen leaves out as too small, until it was drawn at the screen's pixel ratio. Its icons count as part of the screen's last frame, so the drawings the screen uses are kept. |
| Not changed | Far in (icons over 256 pixels wide), their drawings are not made while zooming: tried, it held the page up for 50 to 66 ms at a time while zooming, and those icons still sharpened a moment after the drawing (the size needed changes every few notches that far in). They sharpen a moment after, as before. A drawing of the whole map that is out of date (edited, then moved away and zoomed out within 2 s) shows the part edited as it was, for that moment. |
| Tried and left out | Copying the part of the map on the screen into the picture after each drawing, to keep it up to date without drawing it again: the paper's texture drawn far out does not match a closer drawing made smaller (the browser samples the texture differently), and the copied parts showed as lighter, smoother rectangles while zooming out. |
| The diplomacy web had the same blip (Caleb: "fix the diplomacy web too"). | The same change there (`flushSync` in its drawing, `src/diplomacy/DiplomacyView.tsx`). Then, at his next request ("add the whole-map picture to the diplomacy web too"), the picture of the whole map behind it, shown the same way (the faded atlas the web is drawn on). The map is not edited there, so it is drawn only when the web opens and when the map's drawing or the window's size changes, 0.4 s after, in idle time, fitted to the space left of the strip: about 110 to 140 ms on a generated map here. The web is still drawn again 120 ms after the view stops changing, as before. |
| Also fixed | Getting the painterly land colors ready in idle time (after renaming worlds) failed on a map of open water, with no land colors to paint, and showed an error in the browser's console. |

Four tests (`tests/zoom.spec.ts`): the frame after each drawing while zooming shows the canvas as drawn, on the map and in the diplomacy web (each fails on the code before), and zooming out shows the picture of the whole map while the wheel turns and not once it is drawn again, on the map (in the look shown) and in the web.

## Reading back more than 20,000 icons on a map (found in the regional maps' size testing)

Found while measuring regional maps on a dense world: a world was read back (opened, or imported) with at most 20,000 icons placed by hand on a map, a limit set in Stage 4 against damaged files; the rest were dropped, and the next save made that for good. Nothing stopped placing more: every map has 16,000 polygons, and the plant brush puts 3 plants on a polygon by default (up to 8), so planting most of the land passed it. Caleb gave the go-ahead to raise it.

| Item | Choice |
| --- | --- |
| The limit | 200,000 icons placed by hand on a map (`MAX_PLACED_ICONS` in `src/lib/world/format.ts`): above what the tools can make, 16,000 polygons with up to 8 plants from the brush and up to 4 of a biome's plants taken over by hand on each (192,000), and the same as the limit on plants taken over (`hiddenAuto`). Nothing else is limited by it, and nothing saved changes, so the format stays as it is. |
| Worlds already cut | Storage kept them all until the world was saved after being read back (any change saves it): a world reopened but not changed since has them all again. One saved since lost the rest. An export file made with the old limit was cut the same way (exporting reads the world as opening does). |
| Test | A generated map with 30,000 plants added by hand opens again with all of them (`tests/icons.spec.ts`); with the old limit it read back 20,000. |

## Land at the map's edges, and renaming worlds (after the map editing feedback)

Caleb asked for map generation to be able to let land reach the edges, like Nortantis, and for worlds to be renamed if they could not be (they could not). His answers:

| Question | Caleb |
| --- | --- |
| Land at the edges | A slider (not a switch). |
| Where to rename a world | From its name in the header. |

How Nortantis does it was read from its source, for behavior only ([MapSettings.java](https://github.com/jeheydorn/nortantis/blob/master/src/nortantis/MapSettings.java), [SettingsGenerator.java](https://github.com/jeheydorn/nortantis/blob/master/src/nortantis/SettingsGenerator.java)): an edge land probability beside a center one, both kept with the map; its random settings keep large maps' edges as sea. No on/off option was found.

| Item | Choice |
| --- | --- |
| Land at the edges | **Land at the edges**, the last slider in the generated map's settings: None, A little, Some, Much, A lot (0 to 1, None to start), from "Sea all round" to "Land runs off the map". The generator pulled the ground down into the sea along the edges (a band 7% of the short side wide); the slider weakens that pull, takes it away a little past the middle, and turns it into a pull toward land toward the top, and the landmasses may sit closer to the edges. The amount of land stays as set (the sea level is still found from it). Measured on three maps: land on the cells along the edges 0 to 2% at None, 13 to 31% in the middle, 23 to 53% at A lot, land 35% every time. Settings without it (older code) read as None, giving the same maps as before. The setting is not stored with the map (generation runs at setup only). |
| Renaming | The world's name in the header (the red button) is now a button, with a small pencil: it asks for the new name, with the old one filled in (Rename, Cancel; an empty name cannot be given). The name is trimmed and saved, and the Worlds page shows it. Before, that button went to the map view, which the Map button beside it also does. |

## Map editing feedback (after the maritime routes)

Caleb's feedback: zooming far in redrew too soon and made things pop in and out; an erase brush; icons should disappear under water drawn over them; icons as brushes, closer to Nortantis; no polygon highlight where a tool does not work on whole polygons (an edge highlight for rivers and cliffs); a brush should highlight every polygon in its circle. His answers:

| Question | Caleb |
| --- | --- |
| Which icons are brushed | Terrain and plants (settlements and waterfalls stay one click at a time, as Nortantis places cities). |
| A polygon that already has an icon | Left alone: the brush fills only empty polygons (Nortantis replaces). |
| Plants | A density setting, as Nortantis's tree brush. |
| What the erase brush erases | Whichever mode is picked, one kind of thing at a time. |
| Where it lives | In each mode. In Icons, any kind of icon. |
| Rivers, cliffs and roads | Each one the brush touches goes, whole. |
| The highlight | Whole polygons in Land & water, Biomes, Elevation, Regions, Icons and Roads on polygons; the edge in Rivers and Cliffs; nothing in Text, Decorations, Nodes, freehand roads and Select. |

How Nortantis's icon tool works was read from its source, for behavior only, nothing copied ([IconsTool.java](https://github.com/jeheydorn/nortantis/blob/master/src/nortantis/swing/IconsTool.java)): Draw, Erase, Replace and Edit modes; mountains, hills, dunes and trees brushed over land polygons (one icon a polygon, a random drawing, replacing what is there; trees with a density); cities and decorations one at a time; Erase a brush with a checkbox for each kind of icon.

| Item | Choice |
| --- | --- |
| Zooming | The cause was found, not guessed: zoomed far in, the sprites drawn for one drawing pushed out of the sprite cache the ones the next drawing needed, and the map, drawn again as sprites were made, kept changing (over 5 seconds sitting still it changed between most frames). Now sprites used in the current or last drawing are never dropped (the budget gives way until they are not in use); an icon with no sprite of any size yet gets a small one at once (scaled up until the right one is made) rather than being left out; sprites made in the background do not draw the map again while the view is still moving; and the map is drawn again 260 ms after zooming stops (110 ms after panning), so not between a wheel's notches. Sitting still after zooming to 2,290% and 6,000%, the map no longer changes. |
| Icon brush | **Place** with a terrain or plant icon is a brush (the Size slider shows): each land polygon under it with no icon placed by hand or by the generator gets icons; a biome's own plants do not count, so mountains go on forests and trees on grassland. Terrain: one icon in the polygon's middle, sized by its polygon around the width set, a random drawing. Plants: as many as **Density** (1 to 8, 3 to start), scattered over the polygon as a biome's are, each a little bigger or smaller. A polygon gets its icons once a stroke. At its smallest the icon brush is just the polygon under it, so a single mountain or plant group can be placed. One stroke is one undo step. |
| Erase | **Erase** in Icons, Rivers, Cliffs, Roads, Text and Decorations: a brush (the Size slider shows) taking away what its mode draws. Icons: any icon whose ground point is under it, placed ones and the app's own (a biome's plants, waterfalls the app drew), which go into the hidden list as when taken over. Rivers, cliffs, roads (or maritime routes with Maritime picked): each one the brush touches, whole. Text and decorations: each one the brush touches. One stroke is one undo step. |
| Water over icons | When a stroke or fill turns land into water, the icons placed by hand (or by the generator) standing on those polygons are taken away, as one step with the stroke: undo brings back the land and the icons, redo takes them again. While the stroke is under way they are not drawn. A biome's plants were already land-only. |
| The highlight | Every polygon whose middle is in a brush's reach (and the one under its center), as painting picks them, the outer edge strong and the edges between them faint: painting, the icon brush, and (after Caleb asked for the red circle to go, leaving only the tile highlights, as Nortantis has) the erase brushes. No circle is drawn; the pointer is a crosshair. One polygon: Fill, a settlement or waterfall, roads on polygons. The polygon edge nearest the cursor, along its wiggle: Rivers (Draw, Route downhill) and Cliffs (Draw). Nothing: Text, Decorations, Nodes, freehand roads, every Select, and moving the map. |
| Toolbar | The hints in the toolbar shorten first when it is crowded. The toolbar still scrolls sideways when it is longer than the window (as built in Stage 2): at 1,500 pixels wide it already did in most modes, and Undo and Redo can be out of view there (Ctrl+Z and Ctrl+Shift+Z still work); the Size and Density controls make Icons mode longer. Left as it is for Caleb to decide; he then picked a Mode dropdown (below). |

## Maritime routes and the Routes switch (after the map export)

Caleb asked whether roads can be switched off (they could not: only the region and elevation overlays could) and for maritime routes, simple dashed lines too, through rivers and lakes as well where that is realistic. His answers:

| Question | Caleb |
| --- | --- |
| Where they run | Whatever is realistic for the real world. |
| Drawing | Both tools, as roads have. |
| Look | Longer, finer dashes. |
| A show/hide switch | One switch for roads and maritime routes. |

What is realistic, looked up rather than assumed: boats went by sea, across lakes and along navigable rivers; where a river had falls or rapids, or one waterway was parted from the next by land, the boat was carried over the land (a portage) ([Portage](https://www.Wikipedia.com/wiki/Portage), [Portages and Water Routes](https://www.encyclopedia.com/history/dictionaries-thesauruses-pictures-and-press-releases/portages-and-water-routes)).

| Item | Choice |
| --- | --- |
| Stored | A maritime route is a road marked `water: true` (format 13); its points as for a road. It has no stretches (no bridges, tunnels, passes or walls). Older worlds' roads are all land roads, so the upgrade changes nothing. |
| Drawing it | Roads mode has **Road** / **Maritime** for new routes, beside the tools. **On polygons** (dragged): on the sea and lakes through the middles of the water polygons the drag passes over, each joined to the one before over water where it can be; over land within a polygon of a river, along that river's own drawn line (once on a river it keeps to it within 1.6 polygons); over other land, straight along the drag, a point every half polygon (the boat carried: round a waterfall, from one waterway to the next, or from a port to the water). **Freehand**: through the points clicked. |
| Look | Longer, finer dashes than a road, in the same ink: dashes 0.85 of a polygon with 0.5 gaps, 0.05 wide (a road: 0.42 and 0.26, 0.085 wide). Evened out more than a road over water (the middles of polygons zigzag), not along rivers or over land, so it stays on the river. Over the rivers and under the icons, like roads. Plants are not kept off it. |
| Selecting | **Select** picks roads and maritime routes alike; a maritime route shows its length and **Delete** (no stretches to mark). Undo and redo. |
| The Routes switch | **Routes**, over the map's top-right corner beside Regions and Elevation, shows or hides roads and maritime routes together, remembered per world on this computer (shown unless switched off). Roads mode always shows them. A hidden road hides all its drawing (bridges, tunnels, walls) and gives its ground back to the plants. An exported image shows what the switch shows. |

## SPEC.md brought in line (after the map export)

Caleb asked for all the documentation to be updated, `SPEC.md` included. Changed in `SPEC.md`, from his answers recorded above:

| Where | Change |
| --- | --- |
| General rules | The diplomacy web and the timeline are always in the atlas style (their toolbars and side panels in the app's). A world has four views: the map, the entries, the diplomacy web and the timeline. |
| Map | Exporting the map as an image and as a heightmap. |
| Entry types | A timeline event's optional end; the Age type. |
| Timeline (was Timelines) | One master timeline with ages, as a line or a list, founding dates on it too (was: as many timelines as I like). |
| Languages | Cultures only, and an entry's language through its culture (was: cultures and culture-adjacent groups). |
| Build order | A note that all eleven stages are built, and what was added after them. |
| Open items | Where the language tools go in the build order is settled (Stage 11); none are left. |

## Data structure (agreed with Caleb)

In `src/lib/world/types.ts`. Settled in Stage 1 because it is costly to change once material is entered.

- Everything in a world is a **record** with an ID and a kind: settlement, feature, landmark, road, info node, group, biome, nation, culture, faction, diplomacy strand, timeline, event, language.
- Records point at each other **only by ID**. Renaming never breaks a link, and a name only changes when Caleb edits it.
- **Structured fields** live on the record. Each kind's fields are added in the stage that builds it, following the spec's rule: a field only if Caleb would filter or compare by it.
- **Free write, images and links are optional.** A map node nobody wrote up is only its fields and location.
- **Blobs** (attached images, map data) are stored apart from the records, and records refer to them by blob ID.
- Every stored world and exported file has a **format version**. When the shape changes, `upgrade()` in `src/lib/world/format.ts` brings older worlds and files forward.

## Exporting the map (after Stage 11)

Caleb asked to be able to export the map as an image and as a heightmap (not in `SPEC.md` at first: he chose to have it built, and it was added to the spec afterwards). His answers:

| Question | Caleb |
| --- | --- |
| The image's look | The look on screen. |
| What the image holds | What is on screen. |
| Its size | Chosen at export. |
| What the heightmap is for | To look at or edit: an ordinary grayscale image. |

| Item | Choice |
| --- | --- |
| Where | **Export** over the map's top-right corner, beside the look switch: a size, then **Save the map image** or **Save the heightmap**. It says what the image will show (the look, and the overlays switched on) and what white stands for. |
| The image | The whole map (not only the part in the window), drawn by the same renderer from the same scene as the screen, so it is what the map shows: text, roads, decorations, rivers, cliffs, icons, and the region and elevation overlays switched on (and the overlay being painted, in Regions mode). Sizes are in map units, so a larger image is the same map in more detail, like zooming in; every icon's drawing is made at the size needed before drawing. A PNG named after the world ("Name map.png"). |
| Sizes | 2,000, 4,000 or 8,000 pixels wide, the height from the map's shape. A size over 16,384 pixels a side or 64 million pixels in all is offered but greyed out ("too large to make"): Chrome's canvas stops at 32,767 pixels a side and about 268 million in all, and memory runs out sooner. At 8,000 × 6,000 the image took about 6 seconds here and is about 45 MB. |
| The heightmap | The same width. Grey, linear: black is sea level, white the map's highest point (heights as the map uses them: painted, raised by icons and cliffs); the height of white is in the file name ("Name heightmap 0-3521 m.png") and in the menu. Each polygon's height is exact at its middle and runs straight between neighboring middles (across the triangles between them), so slopes are smooth and the highest point is exactly white. The land is cut to the coast as drawn; the sea and lakes (no depth) are black, and the land slopes down to them. An ordinary PNG (grey in all three colors), which opens anywhere; at 256 greys, low land on a map with high peaks is dark. |
| Stored | Nothing: both are made from the map when saved. No format change. |

## Cleanup of simulation leftovers (before Stage 2)

| Removed | Why | Effect on saved worlds |
| --- | --- | --- |
| `Settable` (a value worked out by the app or simulation, with a hand-set override) | Existed for simulation values. | None: nothing ever saved one. |
| `locked` on records | Locking existed to keep the simulation away from an entry. | None: nothing ever set it. |
| The Resource record kind | The Resource type existed only for the simulation's economy. | None: no Resource records were ever made. |
| Stage numbers in code comments | They pointed at the first version's build order. | None. |
| "An optional simulation" in the app's description (install prompt, page description) | No longer true. | None. |

Because no saved world or file changes shape, the format version stays at 1.

**Next format version is 3, not 2.** Version 2 was used by the abandoned `stage-2-map` branch (its square-grid map). If Caleb ever opened that branch locally, a world saved there says version 2 and holds that grid. Stage 2's polygon map will use version 3, and `upgrade()` will treat version 2 as "the old grid map", dropping it, so such a world is never misread.

## Look

- The portal's, Synth Studio's and Stickman Arena's style for the app's frame and menus: cream, navy and red; Norwester headings; Archivo body text; staggered stripes; flat cards. Light mode only.
- Logo: the full Croswell Industries logo on Home; the C mark in the gap left of the bottom stripes inside a world.
- App icon: a cream landmass with a bay, a small islet and a red map pin, on navy.

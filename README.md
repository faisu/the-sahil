# 3D property showcases — website (Next.js)

Next.js 15 (App Router) site hosting three projects from one deployment. Deploys to Vercel with no configuration.

```
/                       Storey platform landing (components/Landing.jsx + app/landing.css, data in lib/platform.js):
                        pinned hero scrubs a live model (ghost → assembled → exploded → cut-away → night), manifesto,
                        pipeline with the stepping plan sketch (components/PlanSketch.jsx), capabilities, live projects, numbers, CTA
/sahil, /sahil/units    The Sahil, Mahim: the bespoke map + 3D scroll tour and the flat units page (below)
/krishna-kaveri         Krishna Kaveri (Dadamiya Infrastructure): GSAP scroll tour of the stilt + 5 building and its three furnished unit types
/krishna-kaveri/showroom, /mansouza/showroom
                        full-screen 3D showroom (components/Showroom.jsx + app/showroom.css, presets and hotspots in lib/showroom.js)
/mansouza               Mansouza CHSL (Dadamiya Infrastructure): GSAP scroll tour of the stilt + 10 redevelopment
lib/projects.js         project registry: names, facts, levels, model names, story sections, unit models and bounds
lib/projectStage.js     generic three.js stage for the per-level Dadamiya models (cut-away, explode, night, unit overlay)
components/GsapTour.jsx GSAP ScrollTrigger tour: camera orbit scrubbed per section, panel reveals, counters, progress rail
```

`/units` redirects to `/sahil/units`. The free-plan notice (watermark, bar and upgrade dialog) was removed: the site
demonstrates any of the three projects to a prospect without flags or environment variables.

## The Sahil

```
app/page.jsx            scroll tour (home)           components/Tour.jsx + lib/tour.js
app/units/page.jsx      flat units overview          components/UnitsView.jsx + lib/units.js
lib/scene.js            createBuilding (per-floor GLB loading, focus/slice/explode/night state) + createViewer (three.js canvas for /units)
lib/stage.js            createTowerStage: full-screen three.js scene for the home tour (lighting, shadows, reflections, drag to look)
lib/world.js            procedural setting: sky, sea and beach, streets, neighbours, palms, trees, cars
lib/interiors.js        furnished interiors (residence, lobby, gym, rooftop) after the brochure
lib/map.js              createMapStage: MapLibre map of Mahim with the tower, the exterior half of the tour  components/MapControls.jsx
app/globals.css         brochure design system
private/models          sahil_core.glb (exterior, 492 KB) + sahil_detail.glb (interiors, 280 KB), meshopt-compressed, served only via app/api/scene
public/assets/img       brochure renders (WebP + JPEG), logos, icons
```

## Virtual tour

The home page is a scroll-driven virtual tour with no pictures: every view is the 3D model.
Two stages share one camera path in the model's metre frame and cross-fade as you scroll
(`lib/tour.js`, `KEYS`, each with `mode: 'map' | '3d'`):

- **The real map** (`lib/map.js`): MapLibre with the tower on its plot for arrival, the aerial,
  the sea view, the location (chips and drive times fly the map), the street and the night view.
- **The 3D world** (`lib/stage.js` + `lib/world.js`): the tower in a procedural setting for the
  lobby, the cut-away 12th floor and its plan, an eye-level walk through the residence (living
  and dining, kitchen, master bedroom, namaz room), the 3rd-floor gym and the rooftop (pool, café,
  sit-out). Eye-level keyframes (`walk: true`) glide in straight lines with a wider lens; dragging
  turns the head. Changing floors, the camera steps out through the glass and back in.

### Furnished interiors

`lib/interiors.js` furnishes the floors after the brochure renders and plan. The brochure floor
plan registers exactly with the model (stair core and lift shafts coincide), so positions are
read off the plan in pixels (`X()/Z()`). The structural model's own partitions differ from the
brochure layout, so a furnished floor hides them (`REPLACED_CATS`) and draws the plan's walls,
floors, ceilings (timber panels, LED coves, downlights) and glazing instead.

- Typical residence (every floor 4–22): four bedrooms with platform beds, tub chairs and
  panelled walls, a U sofa under the crystal chandelier, marble dining for eight, a curved gloss
  kitchen with a stone worktop and jali screens, baths, wardrobes, a namaz room with a lit mihrab
  on the wall that faces the qibla, and the lift lobby.
- Ground floor: entrance lobby. 3rd floor: fitness centre. Terrace: pool deck under a louvred
  pergola, café kiosk with a canopy roof carrying a timber roof deck (stair, glass balustrade,
  planters), curved sit-out, planters and bollards.

Materials are PBR surfaces from **Poly Haven (CC0)** in `public/assets/tex` (marble, oak,
plaster, velvet, brick, pavers, deck timber…, 1k WebP). Hero furniture is either Poly Haven
models in `public/assets/models/ph` (lounge and arm chairs, marble drum tables, dining chairs,
chandelier, globe pendant, plants, slatted cabinet, bistro set, bar stools; simplified with
gltf-transform, 512 px WebP textures, ~2.7 MB in all) or modelled in code with rounded, smooth
geometry (sofas, beds, tub chairs, the kitchen run, pendants, the café, the pergola).
Sanitaryware and a few utility pieces are Kenney's **Furniture Kit (CC0)** in
`public/assets/models/furniture`. Licence notes sit alongside each folder. `createBuilding`
(lib/scene.js) builds a floor's interior the first time it is in focus, so the Flat Units page
shows furnished floors too.

### Walk-through camera

Eye-level keyframes (`walk: true` in `lib/tour.js`) glide along routes rather than straight
lines: `via` waypoints take the camera through the flat's doors and hall from room to room; a
change of floor backs the camera out through the south glass, rides the façade and dollies in
again; exterior shots arrive at an eye-level stop by orbiting to a point outside the glass and
dollying in (and leave by backing out first). While a walk stop is active the focused floor's
façade skin is hidden (`open` state in `lib/scene.js`), so the room shows through the glass on
the way in and out. `window.__tour.settled` reports when the damped camera has reached its
keyframe (used by screenshot tooling).

## Map stage

OpenFreeMap "liberty" style, the tower on its plot through a three.js custom layer. Knobs in `lib/map.js`:

- `SITE` — plot centre lng/lat (19.038245, 72.839001; 122/124 SVS Road, seaward side of the road).
- `MODEL_BEARING` — compass bearing of the GLB's +Z side (curved bay).
- `VIEWS` — camera presets for the chips (plot, from the sea, shoreline, neighbourhood, Mumbai).
- `DESTINATIONS` — the brochure drive-time places; the list in the panel flies the map to each one.

## Visitors, model protection and plan notice

- **Visitor tracking**: Vercel Web Analytics (`<Analytics />` in `app/layout.jsx`). Turn it on in
  Vercel → Project → Analytics; visitors, page views, countries and referrers show there. No cookies.
- **Model protection** (`lib/sceneGuard.js`, `app/api/scene/*`): the GLBs are not public files. The
  page opens a 5-minute scene session, then fetches each model AES-encrypted and decrypts it in
  memory. Requests without browser Fetch Metadata, from bots/AI agents/scripts (by user agent) or
  with a token from another browser get 403/404. `app/robots.js` and `noai` headers turn AI crawlers
  away. Set `SCENE_SECRET` (any long random string) in Vercel. This stops scrapers and casual
  downloads; nothing rendered in a browser can be made impossible to capture.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

## Deploy to Vercel

1. The repo lives at https://github.com/faisu/the-sahil.
2. In Vercel, **Add New Project → Import** that repo. The Next.js preset is detected from `vercel.json`/`package.json`; no build settings needed (build `next build`, output `.next`, Node 20).
3. Optional: set `NEXT_PUBLIC_SITE_URL` to the production domain so Open Graph URLs are absolute.

Or from the terminal:

```bash
npx vercel
```

`next.config.mjs` sets one-year immutable caching for everything under `/assets/`, so change a
filename when you replace a model or image.

## Dadamiya projects (Krishna Kaveri, Mansouza)

The models come from `../tools/dadamiya` (see `../Dadamiya/DADAMIYA_NOTES.md`). `split_floors.py KK|MZ
private/models` writes `kk_core.glb`/`kk_detail.glb` and `mz_core.glb`/`mz_detail.glb` with one node per level
and category (`G_ArchWalls`, `F03_Glass`, …), compressed with gltf-transform meshopt; the furnished units are
`kk_unit_A/B/C.glb` (meshopt + WebP). All of them are served through the same encrypted `/api/scene` route
(`lib/sceneGuard.js` `MODEL_FILES`). The tour's keyframes are derived from the project's bounds and levels in
`lib/projects.js`; to add a project, add its entry there and its models to `private/models`.

## 3D showroom (Krishna Kaveri, Mansouza)

`/krishna-kaveri/showroom` and `/mansouza/showroom` reuse `lib/projectStage.js` (created with `drag: false`; the
showroom runs its own persistent orbit) and the tour's camera keyframes (`lib/tourKeys.js`):

- one path, few controls: the bar at the bottom (`.sr-next`) holds the single next step for the stage the visitor is
  at (exterior → "Choose a flat" → tap a flat → "Walk through the rooms" → the step bar), the header holds
  Exterior / Interior, the clock and **More**. Everything else (camera presets, floor by floor, ground-floor walk, flat
  types, rendered still, 360°, turntable, reset, share, fullscreen, guided tour, about, help) is in the More sheet
  (`tools` in `components/Showroom.jsx`). Add a control there, not to the screen: the count of controls on screen is
  7 to 13 (22 on the floor of flats, 12 of them the flats themselves)
- drag to orbit, pinch / wheel / +− to zoom, arrow keys; turntable; reset
- Exterior / Interior toggle (interior = furnished cut-away of the typical floor; the unit models load on first visit)
- presets: façade, aerial, stilt, terrace, floor stack, typical floor (`showroomViews`; `fit` keeps them framed on any screen)
- hotspots on the exterior (`exteriorHotspots`; anchors are model points or a mesh category's bounding box) and on the
  floor (`project.finish.hotspots`), each opening a card; flat pins open the flat
- flat-type picker: each furnished unit as a dollhouse with its rooms and modelled area
- floor by floor: each storey from outside (camera level with it, the storey outlined; `facadeLevelOrbit`) or cut away
- exploded stack, fullscreen, share link (`?view=`, `?unit=`, `?level=`, `?storey=`, `&t=` clock hours, `&d=` day of year;
  the old `&night=1` opens at 20:30)
- the real look (`createProjectStage(..., { real: true })`, `lib/atmosphere.js`): flat paint colours with a slight
  shader mottle (`PAINT`, `project.paint`), a Preetham sky with procedural clouds and a blue hour after sunset,
  reflections baked from that sky, and the sun at its true position for Mumbai (19.07° N, 72.88° E, IST) at the clock
  time and date, casting shadows. Drawing north is taken as true north (`project.north`, radians, rotates it). After
  dark single window panes light up per room, warm-white street lamps along an indicative footpath throw pools of
  light, the stilt is lit and the low-rise neighbours show lit windows. An indicative road with kerb and parked cars
  sits on the gate side (`project.road.side`), with trees round the plot; anything that would stand between the camera
  and the building fades out. `project.viewFrom: 'north'` mirrors the exterior presets to the gate side and
  `project.hour` sets the opening time
- Krishna Kaveri's facade model carries the architect's detailing as extra categories (`Trim`, `Ironwork`, `Grills`,
  `Signage`, `SignLogo`; grills and signs are alpha cards with `kk_grill` / `kk_sign` / `kk_logo` textures) and a baked
  ambient-occlusion atlas on the second UV set (`project.ao`, `public/assets/tex/kk_ao.webp`). Models without normals
  get flat ones on load
- image finishing (`lib/postfx.js`, three's own passes): tiers `high` (MSAA 4x, GTAO, bloom, grade), `mid` (no GTAO),
  `low` (MSAA 2x, bloom after dark only; where phones start) and `off`. The stage drops a tier when the median frame
  runs over 30 ms (45 ms on `low`); `?fx=high|mid|low|off` forces one
- furnished Krishna Kaveri flats carry their room lighting baked into the glTF occlusion slot on the second UV set
  (`project.unitLight`); the real look uses it as a light map (sRGB, stepped back by day), the plain look as AO.
  Ceiling fittings are named `ceil_*` and wall points `elec_*`, and are hidden in the top-down floor cut-away
- stills (`project.stills`, `public/assets/img/kk/`): the Photo button fades to a path-traced still of the current
  preset (`hero_<view>_<day|dusk|night>.webp`, picked from the sun's height) or of the flat's living room
  (`unit_<X>_living.webp`); touching the model returns to live. The 360° button opens the flat's panorama
  (`unit_<X>_pano.webp`, `components/PanoView.jsx`; `pano.heading` is the starting direction in degrees)
- flats by floor (`project.flatLevels`, Krishna Kaveri): Interior shows a floor with its flats as plain coloured
  blocks, one colour per type (`lib/flatColors.js`; blocks are the unit `outline`s mirrored by `finish.copies`), with a
  chip per floor giving its flat count. Nothing furnished is loaded until a flat is picked (block, lettered pin or
  legend). The picked flat's unit model is then placed at that floor and mirror position (`state.unitAt`), and a strip
  of room chips (read from the model's `Floor_<id>_<kind>` plates, `stage.unitRooms`) puts the camera inside a room at
  eye level with the ceiling back on (`state.inside`; drag looks around, zoom changes the field of view); rooms too
  small to stand in are shown from above. Share links carry `&floor=`, `&pos=sx,sz` and `&room=<key>`.
  `project.cars: false` hides the stilt cars and the indicative road cars; `'stilt'` keeps the parked cars of the stilt plan and drops only the road cars
- room to room: the standing point of a room is the spot of its floor plate farthest from the walls and the furniture
  (`standPoint` in `lib/projectStage.js`: 15 cm grid, furniture by the bounding box of each named piece), facing the
  furniture. While standing somewhere the bottom bar gives previous / next / the way out (`.sr-walk`; its middle opens
  the list of all places), and signposts (`.sr-pin.go`) mark the nearest other places that can be seen from there
  (`stage.sight()`: none through walls); all come from one `nav` list in `components/Showroom.jsx`. The
  unit models carry a `Lobby` node (a stub of the lift lobby beyond the main door) that is shown only from inside
- **walking inside a flat** (`lib/walk.js`, Krishna Kaveri flats A, B, C): inside a room the visitor walks freely at eye
  height. Tap or click a spot on the floor to walk there (shortest way round the furniture), drag to look, pinch or wheel
  to zoom; on a keyboard W A S D or the up/down arrows walk and the left/right arrows turn. On phones two thumbsticks
  do the same (see "thumbsticks on phones" below). The walkable floor is worked out from the flat's own
  model the first time a room is entered (about 0.1 s): 8 cm cells, blocked by anything standing between 0.15 and 1.8 m
  above the floor (walls, door leaves, furniture, fittings), grown by 12 cm so the eye never touches a surface.
  **Rooms join wherever the model has an open doorway**, so a flat is walked from room to room through its doors
  in all three flats. The flat models were rebuilt on 7 Dec 2026 with
  the door openings cut (`tools/dadamiya/units.py`, `plan.py`). A tap on the floor of a room that cannot be reached on
  foot, the step bar, the room list and the plan step into that room instead.
  Flat B is an L (`outline`): the alcove east of the shaft belongs to the flat across the axis, which is not a plain
  mirror there. `outlineAcross` is that flat's footprint for the flat picker, and `finish.turn` puts this flat's alcove,
  turned half round about the shaft, into the furnished typical floor.
  The places sheet shows a small plan of the flat with a marker for where the visitor stands and looks; a room on the
  plan is a button. The ground floor is walked the same way from its stops (see "walking the ground floor").
- **going back** (`components/Showroom.jsx`, `writeUrl`, `goUp`, `restore`): going deeper (outside → flats of a floor → a flat → a
  room, or the 360° photo) adds a browser history entry; everything else rewrites the entry in place. The browser's Back,
  the header arrow and Esc all come up one level, and Forward goes back in. A deep link has no entries behind it, so there
  the arrow steps up by hand. `?hook=1` (or `window.__hook` set before load) exposes `window.__showroom` for test scripts;
  it is not set otherwise.
- **first visit**: the three-step walkthrough opens once per device (`localStorage` `sr-seen`), then one line of help the
  first time each kind of view opens (`sr-hint-<kind>`).
- **when loading fails**: the loading screen offers "Try again"; a flat that does not download says so and returns to the
  flat picker (`loadUnit` rejects and can be asked again); a browser without WebGL gets the rendered stills
  (`createProjectStage` throws `noWebGL`); `app/error.jsx` and `app/not-found.jsx` cover the rest.
- **signposts** stand in the doorway that the walk to the next room leaves by (from the walk map's path), named after the
  next room on the step bar.
- **photo walk** (Krishna Kaveri): a rendered 360° photo at a free spot of every room (`unit_<id>_pano_<room>.webp`,
  written by the flat bake), stepped between by the room names that stand in each photo; thumbnails of the same renders
  fill the room list. Positions are in `lib/kkPanos.js`, generated by `tools/dadamiya/photo_walk.py`. A mirrored flat
  shows the photo of its unmirrored type.
- **mini plan and room sizes**: inside a room a small plan sits in the corner with a dot where the visitor stands (tap a
  room to go there); "Room sizes" in More draws the room's width, length and ceiling height on the far walls, in metres
  or feet and inches. Sizes are the bounding box of the room's floor in the model: indicative.
- **stills and the live view share a camera**: `tools/dadamiya/hero_live_cams.json` holds the four outside presets as the
  showroom frames them at 16:9 (exported from the page with the `?hook=1` handle), and `bl_hero.py --cams=` renders from
  them. Change a preset's orbit in `lib/showroom.js` and the still must be rendered again, or the fade will jump.
- **stills by themselves**: an outside view that has a rendered still fades to it about 2.6 s after the camera comes to
  rest on the preset, once per view, and only if the visitor has not moved the camera; the first touch returns to the
  live model.
- **material schedule**: `lib/materialSchedule.js` is generated from `tools/dadamiya/material_schedule.json` (see
  `tools/dadamiya/MATERIAL_SCHEDULE.md`); the wall, trim, frame, column and plinth colours of Krishna Kaveri come from
  it. It is a proposal pending the developer's confirmation and the site says so in About.
- **thumbsticks on phones** (`components/ThumbSticks.jsx`, styles at the end of `app/globals.css`): on a touch device
  every free-camera 3D view has two translucent sticks in the bottom corners, as on a game pad. Each tracks its own
  finger, so both work at once; a dead zone at the centre, a squared response and easing keep the view from jerking.
  Nothing is drawn where there is a mouse (`?sticks=1` shows them anywhere for testing, `?sticks=0` hides them).
  What they do: inside a flat and on the ground floor the left stick walks and the right one looks; around the model
  (exterior, floors, exploded view, a whole flat, Mansouza) the right stick orbits and the left one zooms (up / down)
  and slides the view sideways; in the 360° still and the Sahil floor viewer the right stick turns and the left zooms.
  Tap-to-walk, drag, pinch and the step bar keep working beside them. The scroll tours (home, the three project
  pages) have no sticks: their camera follows the scroll and a stick would fight it.
  Phone on its side (`orientation:landscape` and under 520 px tall in `app/showroom.css`): the header shrinks to one
  thin row, the sticks take the corners and the step bar fits between them. Upright: the sticks sit above the step
  bar. There is no "rotate your phone" prompt; both ways work. Sticks hide while a sheet, a card, the tips or a
  rendered still is open.
- **walking the ground floor** (`groundWalk` in `lib/projectStage.js`): the stops of the ground-floor walk are now
  places to walk from. The walkable ground is worked out once from the loaded model inside the plot (compound wall,
  columns, walls, parked cars block), and again when the detail model arrives. Rooms behind a closed door in the
  model (lobby and lift lobbies, chowk, fitness centre, society office) are their own islands, reached by the step bar.
- ground-floor walk (`project.groundTour`, Krishna Kaveri): eye-level stops on the stilt taken from the labels of the
  stilt floor plan (`at: [x, z]`, `look` = compass heading, optional `pitch` up), reached from "Walk the ground floor"
  beside the next step on the exterior, or from More; same bar and signposts; share link `?walk=<stop id>`
- the clock (`components/SunClock.jsx`): 24-hour dial (drag the sun), slider, presets (sunrise, morning, noon, golden
  hour, dusk, night, now), season (today, equinoxes, solstices) and a time-lapse of the day
- a three-step walkthrough behind More → How it works (it no longer opens by itself), an info sheet listing what the model does not have

## Rebuilding the 3D model

From the repo root (needs `trimesh`, `rtree`, `numpy` and `@gltf-transform/cli`). The source
model `sayyed_house_full.glb` and `building_spec.json` come from the DWG extraction and are kept
outside this repo:

```bash
python3 tools/split_floors.py /path/to/sayyed_house_full.glb /path/to/building_spec.json
cd private/models
npx @gltf-transform/cli optimize sahil_core.glb sahil_core.glb --compress meshopt --instance false --join false --flatten true
npx @gltf-transform/cli optimize sahil_detail.glb sahil_detail.glb --compress meshopt --instance false --join false --flatten true
```

See `FEASIBILITY.md` for the evaluation, loading strategy and launch checklist.

## The way in: lobby, lift, flat (Dec 2026)

A visitor can arrive at a flat the way a resident does. `Showroom.jsx` keeps a `trip` (`{ key, type, sx, sz, east, level, leg }`) with five legs: entrance, entrance lobby, the lift of the flat's wing, the lift lobby on the flat's floor, the flat. It starts from "Lift to a flat" on the ground-floor step bar (a flat list with a floor row), from "Arrive by the lobby and lift" on an open flat, or from a link: `?trip=A:1,1&tfloor=F03&leg=0`.

- Each leg is walked on the real walk map, never through a wall. `stage.levelWalk(level)` builds the map of an upper floor from the building model, the same way `groundWalk` does for the stilt. The only cut is the lift ride (a short fade).
- The bar holds one next step ("Walk into the lobby", "Call the lift", "Walk to flat A"), plus Back (a leg back), Skip (a leg on) and Leave (keep standing there, walk freely). While walking the main button is Pause. The visitor can look around, use the sticks, W A S D or tap the floor at any time; a leg is finished by arriving at its end on foot, however one got there, and "Carry on" walks the rest from wherever one stands.
- At the lift the visitor calls it (the car comes, the doors part), steps in, presses the floor on the panel (the flat's floor is lit; other buttons explain and do nothing), rides with the doors shut while the display counts the floors, and steps out when they open. The eye rides with the car: there is no cut. Skip and Back still jump a leg with a short fade.
- The lifts are built by `lib/lifts.js`, not by the model, so that they can move: per landing a granite surround, steel reveal, call button, floor display and two sliding doors; per shaft one car (steel walls, lit ceiling, handrails, control panel). `project.lifts` gives the shaft positions; the model only has the doorway cut in the shaft wall (`lift_doors` in `tools/dadamiya/configs.py`). An unseen block in each doorway keeps the walk maps out of the shafts, so one enters a car only by the guided step. The lifts are hidden in cut-away, exploded and drawing views. The same file hangs the residents' name board (`project.nameBoard`, name slots left empty) on the lobby wall it finds with a ray.
- Leaving the guided way on an upper floor keeps the floor in the address (`?walk=lift-a&wl=F04`), so a reload returns there. Stepping into the flat from its lift lobby is one history entry, so the browser's Back returns to that lobby.
- Which lift: the wing the flat is in (`east` = flat centre x > 0), not its mirror sign. The flat's door is not listed anywhere: of its rooms, the one with the shortest walk from the lift is where one comes in (`tripFindDoor`).
- Every leg is a history entry, so the browser's Back and Forward step through the legs; a reload comes back at the same leg and floor.
- The model: flat entrance doors on the upper floors used to keep a thin skin of wall on the far face (the door was cut one leaf wide). `build.py` now clears that skin on every floor, as it did on the ground floor.

## Ground floor finishes and cars (Dec 2026)

`build.py` (`lobby_finish`) finds the entrance lobby, hall and lift lobbies from the walls and gives them a tiled floor, tile cladding to 1.2 m under a granite band, paint above, a flat ceiling with downlights, letter boxes, and a glazed portal at the lobby mouth; the lift lobbies of floors 1–5 get the floor and wall finish. These are new model categories (`LobbyFloor`, `LobbyClad`, `LobbyPaint`, `LobbyCeil`, `LobbyTrim`, `LobbyLight`, `FurnSteel`), coloured in `lib/atmosphere.js` from the proposed material schedule; the floor tile is drawn in code (no image file). They are baked with the rest of the core, so they carry the same ambient-occlusion light; there is no separate lamp bake. The parked cars are six models of the Kenney Car Kit 3.1 (CC0, kenney.nl/assets/car-kit; source and checksum in `Dadamiya/assets_cc0/kenney_car-kit/SOURCE.md`), placed by `facade.py` (`car_model`) in four paint colours; their faces are sorted into the showroom's own paint, glass, trim, tyre and lamp categories, so the kit's texture does not ship. Without the kit folder the build falls back to a profile-built car (`car`). All of it is indicative, not a finish or fitting list.

Headless Chrome logs `net::ERR_ABORTED` for some `/api/scene/part/*` requests. Traced at network level: every byte arrives (data received equals `Content-Length`) and the model loads; the abort is only logged when the body is read as a stream, which `fetchModel` does to show the loading percentage. Read in one piece it never appears.

## Flat doors and asset versions (Dec 2026)

**The flat's door.** The journey's last stop is in front of the flat's entrance door, shut, with a number plate.
"Open the door" (or a tap on the door) fetches the flat's furnished model, puts it in place behind the door, swings the
leaf in and walks the visitor through; the flat's own room walk then takes over without a cut. A failed download leaves
the visitor at the shut door with the usual message, and the button tries again.

- `lib/doors.js` hangs the doors (frame, leaf, handle, plate, an unseen stop for the walk maps) on every flat floor from
  `project.entryDoors` in `lib/projects.js`: the two jambs and the way in for the unmirrored flat of each type.
- The model leaves those leaves out: `entry_doors` in `tools/dadamiya/configs.py` lists their hinges.
- A shut door is not walked through, so free walking on an upper floor stays in the lift lobby and staircase.
- The door numbers are provisional (floor, then 01-06 round wing A and 07-12 round wing B): replace
  `entryDoors.number` when the developer's numbering is known.
- URL: `leg=4` is the door. Browser Back from inside the flat returns to the shut door, then to the lift lobby.

**Asset versions.** `/assets` is served as immutable, but the baked shading (`kk_ao.webp`), the other textures and the
rendered stills keep their names when they are baked or rendered again. A returning browser then paired its stored
shading image with a newer model, whose shading layout is packed differently, and the shading landed on the wrong
surfaces (dark patches on walls and terrace). `next.config.mjs` now takes a version from each file's contents at build
time and `lib/assetV.js` adds it to the address (`kk_ao.webp?v=...`), so a changed file is always fetched afresh.

## Smoothness: hand-offs without long frames or cuts (Dec 2026)

The frame rate was steady, but each hand-off began with one long frame (130-350 ms) and several steps were cuts.

- **Programs before first sight.** Every material has a solid and a see-through form (while it fades), and the
  cut-away, flat picker and finished floor bring materials of their own. `warm()` in `lib/projectStage.js` puts each
  state on once behind the loading screen, compiles its programs off the main thread and draws one frame of it into a
  one-pixel buffer (shadow pass and geometry). Adds about 0.3 s to loading.
- **Flats made ready in small jobs.** `warmUnit()` queues a flat's programs, textures (one at a time) and geometry (24
  meshes at a time) between frames; flats that arrive together are unpacked one after another.
- **Walk maps ahead of need.** `buildWalkMapIdle` (`lib/walk.js`) works a map out a few milliseconds at a time;
  `prewalk()` starts the ground floor after loading and the flat's floor when a journey starts. A caller that needs a
  map sooner finishes it at once.
- **Fetching ahead.** With the flat picker open, the flats are fetched (after the camera has settled); in a flat, its
  360 photo; in a photo, the two nearest it leads to. Skipped when the browser asks to save data.
- **Walked, not cut.** Room to room, ground stop to stop, and Skip / Back within a floor are walked along the walk map
  (`stroll` in `Showroom.jsx`), eased, the eye following the way. With no way on foot, or one too long to watch
  (22 m, 14 m for Skip / Back), the short dip to dark remains.
- **Input.** The wheel and +/- set where the zoom is going and the view eases there; a released drag coasts and
  settles; arrow keys nudge; W A S D and tapped paths come up to pace and slow down. All off under reduced motion.
- **Interface.** Sheets, the toast and the loading screen fade out (`useLinger`) instead of vanishing.
- **Effects.** When frames run slow, the top tier's contact shading fades out before the tier steps down.


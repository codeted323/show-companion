# Show Companion: how it works

A spoiler-safe "who's who" for TV shows. You set where you paused, and it shows
only what you've seen so far.

**No framework.** It's plain HTML, CSS and JavaScript (ES modules), plus **D3**
for the map. No React, no Vue, no build step: edit a file, refresh, and you see the change.

---

## 1. File map

```
index.html                Page skeleton: home page, show header, tabs, one <section> per tab, spoiler dialog
css/app.css               All styles. Colours are variables at the top; the map panel is at the bottom.
js/app.js                 The brain: routing, state, and every view's render function
js/data.js                Loads show.json and applies your overrides.json on top
js/time.js                The spoiler clock: "S3E7@42:13" -> sortable number; time parsing/formatting
js/map.js                 The focus web (D3): Ring and Lateral views
js/views/*.js             The other map views: caseboard, columns, flow, arcs, matrix, storyline (+ common.js helpers)
js/util.js                Helpers: esc() for safe HTML, initials(), store (localStorage)
js/hooks.js               YOUR file: toolbar button, card button, avatar content, after-redraw
data/site.json            Site settings: your GitHub repo (for "Add a show" issues)
data/shows.json           The list of shows on the home page
data/<show>/show.json     Everything about one show. Written by Claude.
data/<show>/overrides.json  YOUR corrections for that show. Wins over show.json.
data/<show>/scenes.json   Optional. Scene times from the subtitles and who's named in each (no dialogue). Used by Storyline.
.nojekyll                 Tells GitHub Pages to serve files as-is
```

## 2. The big idea

1. Every fact, connection and question has an **`at`** time: when you learn it, e.g. `"S3E7@42:13"`.
2. Your position (season, episode, seconds) becomes the same kind of number.
3. Something shows only if its `at` is **at or before** your position, or spoilers are unlocked.
4. Any change (time, tab, filter) updates `state` and calls `render()`, which redraws the views from scratch.

## 3. Pages and addresses

| Address | Shows |
|---|---|
| `site/` | Home: your shows with where you left off, plus "Add a show" |
| `site/#silo` | That show |

"Add a show" can't build a show by itself. It gives you a ready-made request to paste into your Claude chat,
or opens it as a GitHub issue in the repo set in `data/site.json`.

## 4. Running it on your computer

`fetch()` doesn't work for files opened straight from disk, so run a tiny server in the repo folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. GitHub Pages works as-is.

## 5. Data: `show.json`

```jsonc
{
  "id": "silo", "title": "Silo", "imdb": "tt14688458",
  "version": 2,                                  // goes up each time Claude updates the show
  "changes": [{ "date": "2026-12-04", "text": "What changed" }],   // newest last; shown under the tabs
  "note": "Data caveats, shown under the tabs",
  "loadedThrough": "S3E7",                      // later episodes say "not loaded yet"
  "firstLines": { "S3E7": 46 },                 // when the first subtitle line starts, per episode (seconds)
  "timeOffsets": {},                            // optional default shift per episode; the Sync control overrides it
  "timelines": [
    { "id": "silo", "label": "Silo 18", "hub": "juliette" },
    { "id": "past", "label": "Before Times", "hub": "daniel" }
  ],
  "seasons": [{ "n": 3, "episodes": 10, "detail": "episode" }],   // detail: "season" or "episode"
  "episodeTitles": { "S3E7": "Radio" },
  "relationshipTypes": { "family": { "label": "Family", "color": "#3f7d76" } },

  "people": [{
    "id": "juliette",                    // unique, lowercase, no spaces. Used everywhere.
    "name": "Juliette Nichols",
    "timeline": "silo",                  // a timelines[].id
    "role": "Engineer from Mechanical; now Mayor",
    "cast": "Rebecca Ferguson",          // optional, shown as "Played by"
    "summary": [                         // who they are, background, disposition. The newest one reached is shown,
      { "at": "S1E10@end", "text": "..." },   // so it updates as the story reveals more without spoiling
      { "at": "S3E5@48:30", "text": "..." }
    ],
    "facts": [{ "id": "f-juliette-3", "at": "S3E1@03:00", "text": "...", "timing": "approx" }]
  }],

  "relationships": [                     // person <-> person. Later entries for the same pair REPLACE earlier ones.
    { "id": "r-12", "a": "juliette", "b": "sims", "type": "enemy", "label": "Seems hostile", "at": "S3E1@10:00" },
    { "id": "r-13", "a": "juliette", "b": "sims", "type": "ally", "label": "Secretly protecting her", "at": "S3E5@15:00" }
  ],

  "conceptKinds": {                     // the types in the map's "Show" menu (besides People)
    "place": { "label": "Places", "color": "#5aa9e6" },
    "group": { "label": "Groups", "color": "#e6c35a" },
    "idea":  { "label": "Ideas & events", "color": "#9b8cf0" }
  },

  "concepts": [{                         // places, groups, objects, ideas
    "id": "raiders", "name": "Raiders", "kind": "group", "desc": "Judicial's armed enforcement squad...",
    "short": "Raiders",                  // optional short label for the map
    "facts": [{ "id": "f-raiders-1", "at": "S1E10@end", "text": "...", "timing": "season" }]
  }],

  "conceptLinks": [                      // person <-> place/idea
    { "id": "cl-22", "person": "sims", "concept": "raiders", "label": "Commands Judicial security", "at": "S1E10@end" }
  ],

  "questions": [{                        // open questions + hidden fan speculation
    "id": "q1", "question": "Who killed Orla Kent?", "at": "S3E4@10:00",
    // optional "answer": {"at": "S3E8@51:30", "text": "..."}: once reached, it moves to "Answered" and its speculation hides
    "speculation": "...", "about": ["orla", "billings"]   // also shown on these people's cards
  }]
}
```

### `at` strings

| Value | Meaning |
|---|---|
| `S3E7@42:13` | Season 3, Episode 7, 42 min 13 s |
| `S3E7@42:00` | same, to the minute |
| `S1E10@end` | end of that episode (season-level summaries) |

### `timing` on a fact

| Value | Tag shows | Meaning |
|---|---|---|
| `season` | `Season 1` | season-level summary |
| `approx` | `E7 ~42m` | estimated from recaps |
| `subs` | `E7 42:13` | pinned using subtitles |

### IDs

Every item has a stable `id`, so a correction can point at exactly one thing.
Prefixes: `f-` facts, `r-` relationships, `cl-` concept links, `q` questions.
People and concepts use their own ids (`juliette`, `raiders`).

## 6. Updates from Claude, and fixing data yourself

**Claude's updates** replace `show.json` (bumping `version` and adding a `changes` entry).
The site always loads the newest copy (`cache: "no-cache"`), so a refresh picks it up.

**Your fixes** go in `data/<show>/overrides.json`, which Claude leaves alone. It's merged on top of `show.json` by `js/data.js`:

```jsonc
{
  "people": [
    { "id": "kennedy", "role": "Outsider rebel" },                        // change a field
    { "id": "kennedy", "facts": [{ "id": "f-kennedy-2", "text": "Better wording" }] },   // edit one fact by id
    { "id": "newguy", "name": "New Guy", "timeline": "silo", "role": "...", "facts": [] } // add a person
  ],
  "relationships": [{ "id": "r-99", "a": "knox", "b": "shirley", "type": "ally", "label": "Old friends", "at": "S1E10@end" }],
  "hide": ["f-knox-4", "cl-7", "q3"]                                     // remove anything by id
}
```

Rules: same `id` = fields replaced; new `id` = added; anything in `hide` disappears.
The note under the tabs says when overrides are active.
If you'd rather Claude fold a fix into `show.json` permanently, just tell Claude.

## 7. State (in `js/app.js`)

```js
state = { showId, s, e, t, spoil, view, tl, mtl, sel, trail, q }
```

| Key | What it is |
|---|---|
| `s`, `e`, `t` | season, episode, **seconds** into the episode |
| `spoil` | spoilers unlocked? Always starts `false`, never saved |
| `view` | open tab: `now`, `people`, `map`, `story`, `ideas`, `notes` |
| `tl` | People tab filter: `all` or a timeline id |
| `mtl` | Map timeline: `all` or a timeline id |
| `sel` | the person or idea focused on the map |
| `trail` | recent focus history (the clickable "Trail"); empty-space taps step back through it |
| `pop` | id whose Case file is open on the map, or `null` |
| `mview` | map view: `board`, `columns`, `flow`, `arcs`, `matrix`, `story`, `ring`, `lateral` |
| `q` | People tab search text (matches name, role, actor) |

Visibility helpers: `seen(at)` (you've reached it), `shown(at)` (reached, or spoilers unlocked), `known(person)` (has at least one shown fact).

### Sync with your player

Your player's clock can differ from the subtitle times, for example when a trailer or recap plays first
(and doesn't when episodes autoplay back to back). Tap **Sync** in the header, then type the time on your
screen when the first line of dialogue starts. The site works out the shift from `firstLines` and saves it per
episode as `sync:<show>:<SxEy>` in this browser; facts then appear, and are labelled, on your player's clock.
**Clear** goes back to subtitle times.

### The time control

- `−1m`, `−10s`, `+10s`, `+1m` buttons step the time.
- Type in the box: `42` means 42:00, `42:13`, or `42.5` means 42:30. Enter confirms.
- In the box, ↑/↓ step one minute and Shift+↑/↓ step 10 seconds.
- The slider below moves in 10-second steps (0–70 min, set by `MAX_T` in `app.js`).

## 8. The map

Pick a view with the **View** menu above the map. The Timeline buttons and the **Show** menu (People, Places,
Groups, Ideas & events) filter every view, and everything stays spoiler-safe: views only get what you've reached.

| View | File | What it is |
|---|---|---|
| Case board | `views/caseboard.js` | Investigation wall: photo cards for people, pinned index cards for places, groups and ideas, coloured yarn (red people, blue places, yellow groups, green ideas). Tap a card to zoom in on it and its connections. **Drag a card to move it**; its yarn follows and the spot is saved in `boardPos:<show>`. +/−/Fit/Tidy buttons on the left (Tidy puts moved cards back). |
| Cross-reference columns | `views/columns.js` | One column per type under coloured header bars, every entry a tag, ribbons between columns; people-to-people links loop out to the left. Tap an entry: unrelated entries disappear and related ones slide together at the top. |
| Flow (Sankey) | `views/flow.js` | Same columns; bar height = how connected, ribbon thickness = how strong. Places, groups and ideas link through the people they share. Tapping traces every path through the selection. |
| Arc diagram | `views/arcs.js` | Everything on one line with arcs for connections. Sort by type, first seen, or most connected. Vertical on phones. |
| Matrix | `views/matrix.js` | Rows and columns of everything; a filled square = connected. "Clusters" order walks outward from the most connected entry so groups form blocks. Tap a square for what links them. |
| Storyline | `views/storyline.js` | Time left to right (season summaries, then episodes). Characters seen in 2+ columns are lines that run together when they share a moment. Groups come mainly from `scenes.json` (named in the same scene, counted double) plus facts that link people; a person only appears once they've been introduced. Tap a line to trace it, or a shaded cluster for that moment's card with its scene times. |
| Ring / Lateral | `map.js` | The original focus web: tap to focus, tap again for details. |

**Shared behaviour** (all views except Ring/Lateral):

- Tap anything: it's selected, its connections light up, and the **Case file** opens (`#mapPop`, `.casefile`).
  It slides in from the right on wide screens and up from the bottom on phones. It holds the summary, the known
  associates grouped by type, and a timeline of every fact you've seen.
- Tap empty space or press Esc: first closes the Case file, then goes back one step along the Trail
  (the previous selection, then nothing selected).
- **Moving around:** drag (one finger) to pan in every view; pinch, or Ctrl+scroll, to zoom; plain scroll or a
  trackpad swipe pans. The pan/zoom is `viewport()` in `views/common.js` (the Case board has its own).
- **Reset** (above the map) clears the selection and trail, closes the Case file and resets pan/zoom.
- Your view, Show menu, and the Arcs/Matrix sort choices are remembered.

**Adding your own view:** make `js/views/myview.js` exporting `create(host, api)` that returns `{ update(data) }`.
`data` is `{ nodes, edges, selected, panelOpen, kinds, types, story }`. Call `api.select(id)` when something is
tapped, and `api.back()` for empty space (or use `onEmptyTap(el, api)` from `common.js`). Mark tappable elements
with `data-hit`. For panning, draw into `viewport(svg).g`, call `.size(w, h)` with your content size, and return
`reset()` so the Reset button works. Then import it in `app.js`, add it to `VIEWS`, and add an `<option>` to `#mview` in `index.html`.

**Ring / Lateral details** (`map.js`):

Built with D3. Controls above the map:

- **Timeline:** All / one storyline.
- **Show menu:** tick any of People, Places, Groups, Ideas & events. With People switched off, places and ideas that share people
  are joined directly, labelled "via Sims, Bernard".
- **Circle / Lateral:** the layout shape. The choice and the Show menu are remembered (`mapPrefs` in localStorage).

Shapes: people ● (teal = timeline 1, orange = timeline 2), places ■, groups ⬢, ideas ◆. Colours for places, groups
and ideas come from `conceptKinds` in `show.json`.

Circle layout:

- **Overview:** everyone on a ring in three groups (timeline 1 people, places and ideas, timeline 2 people).
  Connections are ribbons bent toward the centre, so related clusters bundle together. Hover lights up one node's ribbons.
- **Focus:** tap any node. It moves to the centre, direct connections form the inner ring joined by thick labelled ribbons,
  second-degree connections sit faded on the outer ring, and everything else fades out. Tapping another node refocuses.
  The **Trail** above the map lets you jump back. **Overview** resets.
- **Tapping:** tap a node to focus on it; tap the focused node again to open its details popup (`#mapPop`: summary,
  connections grouped by type, and a button to the full file).
- **Empty space (or Esc):** first closes the popup if it's open; otherwise goes back one level along the Trail
  (to the previous focus, then to the overview).
- Drag to pan, and pinch or scroll to zoom. Zoom resets on every refocus.

Lateral layout:

- **Overview:** columns side by side (timeline 1 people | places, groups and ideas | timeline 2 people), with ribbons running
  between the columns. Links inside one column arc out to the side.
- **Focus:** the selected node in the middle, linked people in a column on the left, linked places, groups and ideas on the
  right, and second-degree links faded in the outer columns.

Main parts: `layout()` decides positions for each shape and mode, `bend()` decides how each ribbon curves, `ribbon()` draws a band between two points (same path shape in
both modes, which lets D3 animate it), and `update()` joins data to SVG elements. `app.js` → `mapData()` builds the
nodes and edges from visible people, concepts, relationships and concept links.

Node classes (style them in the "Case board" section of `app.css`):
`g.node.person` / `.place` / `.group` / `.idea`, `.grp-0` / `.grp-1` (non-people) / `.grp-2` (timeline 2 people), `.sel` (focused),
`path.shape`, `text.ini` (initials), `text.name`, `text.elabel` (ribbon labels).

## 9. IDs and classes you can target

**Fixed IDs in `index.html`**

| ID | What |
|---|---|
| `#home`, `#app` | home page / show page (one is `hidden`) |
| `#showCards`, `#newShow`, `#copyReq`, `#issueReq` | home page parts |
| `#hookBtn` | your toolbar button (see Hooks) |
| `#se`, `#ep`, `#tm`, `#mn`, `.step` | season, episode, time box, slider, step buttons |
| `#where`, `#epTitle`, `#lock` | status chips and spoiler button (`.on` when unlocked) |
| `#v-now` … `#v-notes` | one section per tab (`.view`, plus `.on` when open) |
| `#plist`, `#find`, `#tl` | People tab |
| `#mview` (View menu), `#fig` (map panel; `data-view` = current view), `#viewHost`, `#map` (Ring/Lateral SVG), `#mtl`, `#ddWrap`/`#ddTypes` (Show menu), `#trail`, `#mapReset`, `#mapPop` (Case file), `#maphint`, `#legend`, `#mapSel` | Map tab |
| `#story`, `#ideas`, `#nt` | Story, Places & ideas, notes |

**IDs generated from data:** `#p-<personId>` person card, `#c-<conceptId>` concept card, `#q-<questionId>` question,
`#story-S3E7` episode block, `g.node` with `<title>` = name on the map.

**Click attributes that work anywhere on the page:**
`data-open="<personId>"` opens a person's card, `data-concept="<conceptId>"` opens a concept card,
`data-focus="<id>"` focuses the map on a person or concept.

## 10. Anatomy of a person card (`renderPeople()`)

```html
<details class="card pc" id="p-sims" data-person="sims">
  <summary>
    <span class="av big">RS</span>                 <!-- avatar; inside = hooks.avatarContent() -->
    <div><h3>Robert Sims</h3><div class="role">Head of Judicial security · Silo 18<br>Played by Common</div></div>
    <button class="custom-btn" ...>Custom</button>  <!-- only if hooks.customButton.show -->
  </summary>
  <p class="bio">Judge of the Silo who...</p>     <!-- newest summary reached (bioOf / bioHtml) -->
  <h4 class="conn-h">What you've seen</h4>
  <ul class="facts"><li><span class="tag">E5 15:00</span>...</li><li class="spoil">...</li></ul>
  <div class="conn">                               <!-- linkList(): grouped connections; tap a chip to focus the map -->
    <h4 class="conn-h">People</h4><ul class="links"><li><a data-focus="camille">Married: <b>Camille Sims</b></a></li></ul>
    <h4 class="conn-h">Groups</h4><ul class="links"><li class="concept"><a data-focus="raiders">Commands Judicial security: <b>Raiders</b></a></li></ul>
  </div>
  <button data-focus="sims">Show on map</button>
  <details class="spec">Fan speculation...</details>
</details>
```

- `<details>` is the browser's built-in open/close box, so expanding needs no JavaScript.
- The avatar is `<span class="av">`. Add `.big` for the large size and `.tl2` for timeline 2's colour. CSS already sizes any `<img>` inside it to fill the circle (`.av img`).
- The map draws its own SVG nodes with initials. It doesn't use `.av`.

## 11. Hooks (`js/hooks.js`)

| Hook | When | You get |
|---|---|---|
| `toolbarButton` | page load | `{ show, label }`: the button at the top of every show page |
| `onToolbarButton({ show, people, rerender })` | that button is clicked | the whole show, every person, and `rerender()` to redraw after you change things |
| `customButton` / `onCustomButton(...)` | a card's button is clicked | one person, their card and avatar elements. Off by default (`show: false`) |
| `avatarContent(person, initials)` | every avatar drawn | return the HTML for inside the circle. Runs for **every** person on every redraw, so it's the one place to change all avatars at once. Look results up from something already loaded (e.g. a `Map` keyed by `person.id`) |
| `afterRender({ show, state })` | after every redraw | the finished page |

A pattern that changes everyone at once: in `onToolbarButton`, build or load a lookup keyed by `person.id`
(saving it with `store.set()` if it should last), then call `rerender()`. `avatarContent` then reads from that lookup.
Anything you change directly in the page vanishes on the next redraw, so keep it in a lookup that the hooks read.
Use `esc()` from `util.js` on any text you put into HTML.

## 12. Storage (no database)

Personal data lives in your browser's `localStorage` via `store` in `util.js`:

| Key | Holds |
|---|---|
| `pos:<showId>` | last position (`s`, `e`, `t`) and tab |
| `note:<showId>:S3E7` | your notes for that episode |
| `mapPrefs` | map view and Show-menu choices |
| `boardPos:<showId>` | Case board cards you've dragged (cleared by Tidy) |
| `arcSort`, `mxSort` | Arc diagram and Matrix ordering |

It stays on one browser and device. Show data is read-only JSON in `data/`.

## 13. Styles (`css/app.css`)

- **Colours:** the variables at the top. `light-dark(light, dark)` follows the device theme.
- **Map colours:** the "Case board" section at the bottom (always dark). Ribbon colours come from `relationshipTypes` in `show.json`; place/idea links use `CONCEPT_COLOR` in `app.js`.
- **Fonts:** Big Shoulders Display (headings) and Public Sans (text), from Google Fonts.
- Layouts go single-column under about 600–760px.

## 14. Common mods

- **Add a tab:** add a tab button with `data-v="xyz"`, add `<section class="view" id="v-xyz">` inside `#app`, write `renderXyz()`, and call it from `render()`.
- **Add a field:** put it in `show.json` or `overrides.json` (e.g. `"nickname"`), then use `p.nickname` in `renderPeople()`.
- **Spoiler passcode:** search `app.js` for `"spoil"`.
- **Map spacing:** in `map.js` → `layout()`, `R` is the overview ring, `R1x`/`R1y` the focus inner ring, `R2x`/`R2y` the outer ring.
- **Add a show:** normally done by Claude. Manually: `data/<id>/show.json`, then add a line to `data/shows.json`.

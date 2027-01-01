# Art wave — every component redrawn (2027-01-01)

161 atlas sprites improved + customizable avatars (197 QA cards) + 2 painting
sprites removed from the atlas. All 34 map component types / 84 distinct
in-use sprites covered. Before/after pairs: `work/art-wave/pairs/`
(5 grouped sheets + 161 individual pairs), avatar sheets
`work/art-wave/avatar-before.png` / `avatar-after.png`, rooms
`work/art-wave/rooms-before/` / `rooms-after/`.

## Floors, rugs, walls (36)
Seamless wrapped tiling everywhere (no cut marks, no per-tile grid seam on
carpets), true 90-degree herringbone library floor, staggered plank joints,
uniform grout, marble veins + brass/emerald inlay in the lobby, calm pile
carpets, knotted rug fringe + dotted guard bands + symmetric medallions,
round-rug tassels no longer clipped, wainscot/picture-rail/chair-rail walls,
dentil wall tops, woven coir door mats with brass end caps.

## Seating and tables (39)
Fabric weave, crowned piped cushions with AO gaps, rolled arms with scroll
shading, plump pillows, throws with fringe, grained tapered legs; beanbag
bandage patches replaced by piped cushion + open book; bench_side rebuilt to
read as a bench; mesh chair backs, chrome gas lift, twin-wheel casters;
desks with editor-UI monitor, individual keyboard keys, mouse, headphones;
counter clutter removed, pastry case, menu board; marble lobby tables with
bud vases (no broccoli tufts).

## Workspace, boards, windows (13)
Whiteboard/taskboard aligned grids and cards; notice board mountain photo
removed (team checklist card); bookshelf framed photo removed (vase);
brushed-steel coffee machine with beans, portafilter, twin streams; pleated
lamp shades with pull chains; partition now reads as frosted-glass interior
partition with sliding door, not a window; wall clock with 60 ticks and a
clear centre for live hands; calendar decluttered; windows with layered
ridges and tree crowns, folded curtains, brass rods, flower boxes.

## Nature and pond (23)
Leaves are asymmetric, veined, layered in 3 depth planes with contained
tips (no flat photo-like spears, no edge clipping); natural pots with soil,
saucers, drooping rim leaves; brass lobby planters; pond with mossy rim
stones, caustic web, lily pads, lotus, reeds; koi rebuilt top-down with
barbels, gills, translucent rayed fins, identical bodies across tail frames;
trees with bark, layered canopies, birdhouse/blossom/pine tiers; flowerbeds
with mulch, mounds, buds; umbrellas with panel shading and string lights.

## Games and special (50 + 2 fountains)
Arcade cabinets with CRT scanlines and coin doors; game table with felt
inlay, checker board, dice, cards; piano gloss, sheet music, metronome;
fountains with stone joints, caustics, tier curtains; fireplace brick arch,
soot firebox kept flame-free for the animated overlay, garland, log basket;
pingpong net mesh and score cards; Grandma Rose floral dress, lace hem,
apron bow, glasses glint in all 4 directions; broom/duster layered straw and
feathers; 32 atlas avatars with fabric, hair strands, backpacks, hijab folds;
utility disc/ring/dot/rounded/vignette falloffs softened for clean AA.

## Customizable avatars (avatar.js)
Hair volume with scalloped fringe and strand grooves, long-hair profile no
longer a detached slab, back-of-head crown swirl; iris depth, lashes,
feathered blush, sculpted nose; waist-tapered outfits with drape folds,
denim stitching, hoodie pocket; hands with thumbs; real sneakers; sitting
reads seated (knees toward viewer, hands on knees); walk steps bend at the
knee; crown/beanie no longer clipped by the canvas.

## Optimization
- Build minifies shipped JS with esbuild (source stays readable):
  dist 2.49 MB -> 2.13 MB, shipped JS 1.39 MB -> 1.03 MB despite richer art.
- Painting sprites removed: atlas 163 -> 161 regions, occupancy 84.5% -> 82.9%.
- Atlas one-time build ~119 ms -> ~242 ms headless (richer painters, paid
  once at load); runtime frame cost unchanged: desktop 12 fps / 4.29 ms ->
  12 fps / 3.4 ms, mobile 28 fps / 1.1 ms -> 30 fps / 1.07 ms (headless
  SwiftShader, relative only). Editor draw 0.2 ms cached scene.
- No sprite sizes, footprints, seats, collision, or map data changed;
  published map untouched (388 objects verified after deploy).

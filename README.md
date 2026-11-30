# sound-shapes

Ways of hearing shapes. A line drawing is seen all at once; a sound has to unfold over time. This web app tries different correspondences between the two, all inside one octave (A440 to A880).

Live: https://crumplabsandbox.github.io/sound-shapes/

## Mappings

| Mapping | Time is | Pitch is | Also |
| --- | --- | --- | --- |
| Trace | distance along the outline | x | y is brightness, a second voice, stereo position or loudness |
| Points of light | nothing (random points) | x | same choices for y |
| Scan | x (a line sweeps left to right) | y, several voices at once | |
| Radar | angle about the centre | distance from the centre | stereo position follows the ray |
| Direction | distance along the outline | the heading of the pen, one turn per octave | Shepard tone, so it also uses the octave below |
| Shape as waveform | none: the outline is one cycle of the wave | chosen with a slider | x to the left ear, y to the right |

Each mapping's panel in the app says what symmetry and corners sound like under it.

## Radar lab

A second page (`radar.html`) for the Radar mapping on its own: a beam sweeps out from a point inside the shape, and the distance to the surface is the pitch.

- **Flat or solid shapes**: the 22 line drawings, or ten solids (sphere, ellipsoid, cube, tetrahedron, octahedron, icosahedron, pyramid, cylinder, cone, torus). Solids can be tipped, turned and tumbled.
- **Sweep**: in 2D, drag to move the point the beam sweeps from. In 3D, sweep a ring at one height or a spiral from top to bottom.
- **Beams**: up to eight at once, spread around or stacked at different heights. When the number of beams matches the shape's rotational symmetry they stay in unison.
- **Space**: each beam's sound is placed where the beam points, with binaural (HRTF) or plain left-right panning. You can sit inside the shape or in front of it, and set the width, how much quieter far points are, and the room echo. Height can also change brightness, since up and down is the hardest direction to hear.
- **Stretch**: spread one shape's range of distances over the whole octave, so small differences (an octagon against a circle) are easier to hear.

## Bat sonar

A third page (`sonar.html`): fly through a simple 3D world and hear it by echo. Each call sends rays out ahead of you; every surface they meet returns the call after the time sound takes to get there and back, from the direction it was found in.

- **Bringing it into human hearing**: a real bat's echo from 1 m away returns in 6 ms and its call sits at 40 to 80 kHz. A slider slows sound down (20× by default), which stretches the delays into something a person can hear as distance and lowers the call by the same factor. A read-out shows the arithmetic.
- **Calls**: a falling chirp inside the octave, a slowed-down bat chirp, a click, or a steady tone. Calls can wait for the last echo, speed up as things get close, or run at a fixed rate. Flying towards something raises its echo (Doppler).
- **Distance as pitch**: the alternative used by some sonar aids for blind people. No calls; each direction hums at a pitch set by the nearest thing in it, A440 to A880.
- **Ears**: listen in 1, 5 or 15 directions, each placed around the head.
- **Worlds**: pillars, doorways, a tunnel, and trees with a moth. Soft things (tree crowns) return a smeared echo. You can hide the picture and fly by ear.

## Sound splats

A fourth page (`splats.html`): the sound equivalent of a Gaussian splat scene. The scene is a cloud of soft blobs. Each blob has a short note under a bell-shaped envelope, placed where the blob is, and the scene is played a few blobs at a time.

- **The code**: rules that turn a blob's properties into its note. Direction is placement around the head. Pitch (A440 to A880) can carry height, distance, size or colour. Length can carry size, tone can carry lightness, and distance can dull, quieten and add echo.
- **Playing order**: at random, or swept nearest-first, left-to-right or top-to-bottom. A pointer "spotlight" plays only the part of the scene you point at.
- **Spread**: multiplies every angle, because a scene in front of you fills only a narrow slice of the space around the head.
- **Listening test**: a two-interval test with a 2-down 1-up staircase for left/right, up/down, near/far and small/big. It reports the smallest difference you could reliably hear under the current code, and keeps a table (in the browser) so different codes can be compared.

## Subtext round 1

A fifth page (`subtext1.html`). Two Claude agents were given a review of the pages above and talked for 100 turns about better ways to hear 3D space. Five of the ideas they most wanted are built here to be tried. The conversation, a summary and how to run another round are in [`subtext/`](subtext/README.md).

- **Next door**: music behind a closed door and round a wall. The sound takes the shortest path round the walls, so keeping it straight ahead walks you to it. No code to learn.
- **Window**: you are carried sideways past two sounds of equal loudness; the nearer one slides past faster.
- **Click and clap**: one click, and each wall and pillar answers after the time sound takes to go there and back, slowed twelve times. An even row of pillars is an even row of beats.
- **Slices**: a solid read front to back as a bar of music, using only left-right, pitch and time.
- **Out there?**: the same beep built four ways, to find what makes a sound seem outside the head.

Each has a short test, and the page keeps a report (in the browser) to copy and hand to the next round of agents.

## Head model

A sixth page (`head.html`): one sound placed anywhere around a model head, at any direction and height, from 12 cm to 100 m away, with the sound at each ear worked out from the physics.

- **Sounds**: twelve, all computed: fly, mosquito, bumblebee, cricket, songbird, frog, owl, rattlesnake, voice, knocking, hiss bursts and a pure tone. Most are rich in treble because that is what the ear places a sound by; the owl and the tone show what happens without it.
- **Two heads to compare**: the browser's built-in ear filters, which were measured in real people's ears, or a head computed from scratch after Brown and Duda's 1998 structural model (a sphere for the timing difference and the head's shadow, plus five short echoes for the outer ear). Plain stereo panning is there as a baseline.
- **Distance physics**: level falls by half for each doubling of distance; the two ears' paths are worked out for the true distance, so a sound close to one ear is far louder in that ear; air removes treble over long distances; sound takes time to arrive, which gives the pitch drop of something flying past; and the place can be open ground (one reflection), a room (six first reflections and a tail that does not fade with distance) or nowhere.
- **Your ears**: height and front against behind are heard through the outer ear's colouring of the treble, which differs from person to person. A layer of those cues (a notch that climbs with height, a lift around 8 kHz overhead, less treble below and behind) sits on top of either head, with a strength control (1× is about natural, up to 3× exaggerated) and an ear size that slides the frequencies up or down. "Find my ear size" plays an overhead sound through pairs of sizes and keeps the one that sounds highest. Moving the mouse can turn the head, the cue people really use for front and behind.
- **Movement**: the sound can buzz around the head, circle it, fly past an ear, approach and recede, or go over the top. The head can be turned.
- **Tests**: the smallest change you can hear in direction, height or distance at the spot where the sound is (two sounds, which way did the second move, 2-down 1-up staircase); the same for direction at five places round the head, drawn on the map; and "Where is it?", twelve sounds from all round, click where each came from, scored for error and front-back swaps; and two one-minute checks, "Above or below?" and "Front or behind?", to run before and after changing the ear settings. Results are kept in the browser with the head, sound and place used, so they can be compared.

## Sound splats 2

A seventh page (`splats2.html`): float through a detailed world and try different ways of hearing what is in view. The world is one continuous place of about 19,000 splats: a three-room house with furniture, a garden with trees, a pond and a fence, a beach, the sea with a boat and a lighthouse, and mountains, clouds and the sun far off. Fly it yourself, jump to a place, or take the tour.

The sound does not copy the physics of sound. It borrows from seeing:

- **Nearer things hide farther things.** The ear is given an "ear's eye view", a 48 by 48 grid over the picture in which each cell keeps only the nearest thing, so nothing behind a wall sounds.
- **Far things are not dim.** Every note is equally loud unless you choose otherwise. Distance can be carried by pitch, by haze (duller and more echoing), by rhythm (three taps near, one far), by length, or by the order things are played in.
- **The eye adapts.** Distance is stretched to whatever is in view, so a room and a coastline both use the whole range.
- **Edges matter most.** Outlines can be played alone, found where a neighbouring cell is sky, much farther away, or another thing.
- **We see objects.** The eight largest things in view can each have one voice, and every material has its own kind of sound (stone pings, wood knocks, cloth hums, leaves rustle, water washes, ground thuds, glass rings, sky breathes).
- **You look at one thing at a time.** The pointer can act as a gaze that plays only what is near it.

This page is not held to one octave. Pitch can run over one, three, five or seven octaves, which lets it carry two things at once: the note within the octave for one (height, say) and the octave itself for another (distance, or material).

Ten ready-made combinations are on the left (hazy distance, distance as pitch, note and octave, natural voices, distance as rhythm, near to far, reading across, outlines, things, and sound's own physics for comparison), and every part of the code can be changed by hand.

## Sound splats 3

An eighth page (`splats3.html`): the same world, with the whole visible scene sounding at once. A splat picture is thousands of faint soft patches that only make a scene together; here every patch of the view gives off a stream of tiny sound grains from where it is.

- **The grain** is a pure tone under a bell-shaped envelope, a few hundredths of a second long: the sound counterpart of the Gabor patch, and the unit Gabor proposed for hearing in 1947. Each grain carries its patch's pitch and octave, a length (near is crisp, far is smooth), a richness, optionally a glide that follows the slope of the surface, and a place between the ears (which ear hears it first, and how much louder).
- **The synthesiser** (`js/gabor-worklet.js`) is an AudioWorklet that draws grains at random from a table of patches and renders up to 320 at once straight to the two ears, with no panner nodes.
- **Normalisation** is what keeps it from being a wall of noise. There is a fixed budget of grains a second shared among the patches, and the level is corrected for how many overlap, so a busy scene is no louder than an empty one. Patches that stay the same can fade, so that movement and change stand out. Outlines can take a larger share than flat surfaces. Attention can pull the budget towards the pointer.
- **Nine fields to try**: the whole field, depth field, note and octave, colours, slopes, only what changes, outlines, zoomed in (30 grains a second, each one audible) and flood (2,500 a second).

## Other controls

- **Shapes**: 22 line drawings, plus one you draw yourself. Rotate and resize any of them.
- **Listen blind**: "Mystery shape" picks a shape and hides the picture, so you can try to recognise it by ear.
- **Pitch steps**: continuous, or snapped to semitones or a scale.
- **Synthesizer**: three oscillators and noise into a 24 dB ladder filter, with filter and loudness contours and glide. It follows the layout of a classic three-oscillator monosynth and is written from scratch for this repo in `js/synth-worklet.js`.

## Files

- `index.html`, `css/style.css`: the page.
- `js/shapes.js`: the shape library and outline geometry.
- `js/modes.js`: the mappings. Add a new one by adding an entry to `MODES`.
- `radar.html`, `js/radar.js`, `js/solids.js`: the Radar lab and its 3D shapes.
- `sonar.html`, `js/sonar.js`: Bat sonar.
- `splats.html`, `js/splat.js`: Sound splats and the listening test.
- `subtext1.html`, `js/subtext1.js`, `js/st1/`: Subtext round 1, one module per experiment.
- `head.html`, `js/head.js`: Head model. `js/head-worklet.js` is the computed head and `js/head-sounds.js` the sound library.
- `splats2.html`, `js/splat2.js`: Sound splats 2. `js/world.js` builds its world.
- `splats3.html`, `js/splat3.js`, `js/gabor-worklet.js`: Sound splats 3 and its grain synthesiser. `js/splat-view.js` is the world viewer (camera, picture, ear's eye view).
- `subtext/`: the agents' conversation, what they were given, and the script that runs a round.
- `js/space.js`: the output limiter and room echo shared by the spatial pages.
- `js/panel.js`: the synth controls.
- `js/synth-worklet.js`, `js/audio.js`: the synth (an AudioWorklet) and its main-thread wrapper.
- `js/app.js`: controls and drawing for the main page.

There is no build step. To run it locally, serve the folder (for example `python3 -m http.server`) and open the page; it will not work from a `file://` URL because the synth loads as a module.

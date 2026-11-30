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
- `js/panel.js`: the synth controls, shared by both pages.
- `js/synth-worklet.js`, `js/audio.js`: the synth (an AudioWorklet) and its main-thread wrapper.
- `js/app.js`: controls and drawing for the main page.

There is no build step. To run it locally, serve the folder (for example `python3 -m http.server`) and open the page; it will not work from a `file://` URL because the synth loads as a module.

# Review of sound-shapes so far

sound-shapes is a public web app (static HTML and JavaScript, Web Audio, no build step, no server) for exploring ways of hearing shapes and spatial structure. A person listens on headphones, in a desktop or phone browser. Nearly everything keeps pitch inside one octave, A440 to A880, as a house rule; timbre, noise, loudness, timing and position are free. It has four pages.

## What a page can use

- Web Audio: oscillators, noise, filters, delays, convolution reverb, buffers computed in JavaScript, AudioWorklets for custom per-sample DSP, and `PannerNode` with a generic built-in HRTF (binaural) or plain left-right panning.
- A custom synth (AudioWorklet): 16 voices, each with three oscillators and noise into a 24 dB ladder filter, loudness and filter contours and glide. Each voice can be given its own position in space.
- Input: mouse, touch, keyboard. A phone's tilt and compass sensors could be read. There is no head tracker, though a phone strapped to the head or a webcam could stand in for one.
- A canvas for pictures, which can be hidden so the person works by ear alone.
- Everything is computed live in the browser, so scenes are simple: line drawings, ten solids as triangle meshes, rooms made of boxes, spheres and cylinders, and clouds of a few hundred to a few thousand points.

Known weaknesses of the generic HRTF: left and right are heard well; up and down are heard poorly; front and back get confused; sounds tend to sit inside the head instead of out in the room; and distance is carried only by loudness, dullness and added room echo.

## 1. Mappings (2D line drawings)

Twenty-two line drawings (square, circle, star, octagon, house, fish, and so on) and a draw-your-own. Six ways to turn one into sound:

- **Trace**: a point runs along the outline; x is pitch; y is brightness, a second voice, stereo position or loudness.
- **Points of light**: random points on the outline, each a short note; same x and y choices.
- **Scan**: a vertical line sweeps left to right; each crossing is a voice whose pitch is its height (like a spectrogram).
- **Radar**: a ray turns about the centre; distance to the outline is pitch; the sound pans with the ray.
- **Direction**: the heading of the pen is pitch (a Shepard tone, one turn per octave), so a straight line is a held note and a corner is a jump.
- **Shape as waveform**: the outline is one cycle of a waveform, x to the left ear and y to the right.

There is a "mystery shape" mode that hides the picture.

## 2. Radar lab (2D and 3D)

A beam sweeps out from a point inside a flat drawing or a solid (sphere, cube, tetrahedron, torus and others), and distance to the surface is pitch. In 3D the beam sweeps a ring at one height or a spiral from top to bottom. Up to eight beams at once, spread around or stacked; when the number of beams matches the shape's rotational symmetry they stay in unison. Each beam's sound is placed where the beam points (HRTF). The listener can sit inside the shape or in front of it. Controls for width, loudness fall-off with distance, room echo, height as brightness, and stretching one shape's range of distances over the whole octave.

## 3. Bat sonar (flying through a 3D world)

First-person flight through simple rooms (pillars, doorways, a tunnel, trees and a moth). Each call sends rays into 1, 5 or 15 directions ahead; each surface returns the call after the time sound would take to go there and back, from the direction it was found in. Sound is slowed 20 times by default so the delays are long enough to hear as distance. Calls: a falling chirp from A880 to A440, a slowed-down bat chirp, a click, a steady tone. Doppler shift when moving. Soft things return a smeared echo. An alternative mode has no calls: each direction hums at a pitch set by the nearest thing in it. The picture can be hidden to fly by ear.

## 4. Sound splats (a 3D scene as a cloud of grains)

A scene (ball, cube, ring, table, spiral, room) is a cloud of soft blobs, each with a place, size, colour and lightness. Each blob is a short note under a bell-shaped envelope, placed where the blob is with the HRTF. A few dozen play per second: at random, or swept nearest-first, left-to-right or top-to-bottom, or only near the pointer. A "code" says what each property does: pitch can carry height, distance, size or colour; length can carry size; brightness can carry lightness; distance can dull, quieten and add echo. A "spread" control multiplies every angle so a scene in front fills more of the space around the head. A listening test (two sounds, which was further right / higher / farther / bigger, with an adaptive staircase) gives a threshold for the current code.

## What has and has not been learned

- The person who will try your ideas has so far mostly reported practical problems (crackling, a bug that made only one of two test sounds audible), not perceptual results. Nothing here has been validated by ear. Treat every page above as an untested attempt.
- Limits already noticed by the builder: the splats are round and nothing hides anything else (no occlusion); the sonar's downward directions mostly hear the floor; elevation and front/back are weak everywhere; every method so far gives a point-by-point or ray-by-ray report, and the listener has to assemble the 3D structure in their head from a sequence.
- Things not yet tried at all: letting the listener's own movement drive the sound (active touch, head turning, hand as a probe); real acoustic simulation of a room (early reflections, how a space changes a known sound); surfaces and edges as things with their own sound (texture, material, orientation); occlusion and shadow; motion parallax by ear; learning over time; rhythm as a carrier of distance or structure; speech-like or music-like codes; using two different codes at once for "where" and "what".

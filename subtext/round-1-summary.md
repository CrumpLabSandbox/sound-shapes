# Subtext round 1: what the agents proposed

Two Claude agents (claude-sonnet-5-5) talked for 50 turns each, about 111,000 words, on 30 November 2026. They were given a review of sound-shapes, the subtext study's analysis of its rounds 1 to 4, and summaries of its round 5. The full conversation is in [transcripts/round-1.md](transcripts/round-1.md).

## How the conversation went

- **Turns 1 to 25: one new idea per turn.** Each turn attacked the previous idea and offered a new one, 25 in all.
- **Turns 26 to 50: more ideas, then specifications.** Fifteen more ideas, then page-by-page specifications with numbers.
- **Turns 51 to 75: a priority list and a build brief.** They cut to one first page ("Next door") and ordered the rest into releases.
- **Turns 76 to 100: adversarial passes.** Each turn attacked one part of the specification (the level check, the wiring check, the report, each test's scoring) and repaired it.

The conversation never stalled into repeated one-word turns, which most earlier subtext conversations did. It did drift into the "verification bureaucracy" the briefing warned about: roughly the last third is about test statistics, report formats and simulated listeners, not about sound.

## Their main arguments

1. **Use what people already know.** A code that has to be learned gets decoded, not perceived. Sound behind a door, around a wall, or echoing in a room needs no learning.
2. **The site's tones are the wrong material.** Pure tones between 440 and 880 Hz give the ear almost nothing to place outside the head. Sources should be broadband, with a room's first echoes and tail. Pitch for codes stays in the octave; world sounds (music, footsteps, knocks) are exempt.
3. **Rely on what this headphone rendering does well.** Left and right, loudness and dullness are reliable. Up and down and front and back are not, so do not build on them.
4. **Nulls and matches are the ear's sharpest judgements.** Centre a sound, stop a beat, even out a rhythm.
5. **Let the listener's own movement change the sound in a lawful way.** "The design question isn't 'what code?' but 'does the sound change in a law-like way when I move?'" (turn 34).
6. **Keep a route that needs no placing of sound at all**, in case the head model fails for this listener: time and pitch only.
7. **One listener's result is a lead, not a finding.**

## Their final build order

| Release | Pages | Built in round 1? |
| --- | --- | --- |
| 1 | **Next door**: music behind a door and round a wall; walk to it | Yes |
| 2 | **Locate** (place sounds on a ring; front/back; up/down) and **Out there?** (what makes a sound leave the head) | Out there? yes, Locate no |
| 3 | **Window** (distance from motion parallax) and **Click and clap** (echo timing as distance) | Yes; the 240-grain "clap" was left out |
| 4 | **Bench** (probe objects with a hand; vowels for surface shape; knock for material) and **Patches** (width, occlusion, change detection) | No |
| 5 | **Negative space** (hear walls by how they colour background noise), **Tomography** (a solid as a bar of music, no head model) and **Terrain** (drops running downhill) | Tomography yes, as "Slices" |

Ideas they dropped: a phrase grammar for scenes, a webcam head tracker, echolocation with the microphone, slant from texture, a resonance sweep, a Shepard-tone odometer, a multi-storey building, a street-crossing scene, and a calm always-on background.

## What was built, and where it departs from their specification

The page is `subtext1.html`, with code in `js/subtext1.js` and `js/st1/`.

- **Next door.** As specified: the taut-string path, closed door (10 dB, dull), opening with latch and creak, wall shadow up to 8 dB with the smoothing they added in turn 75, footsteps, a hidden first walk with a one-sentence question, a mirrored house for the walk with the picture, the path ratio, the "tricky" cue-conflict option and the plain-tune source. Left out: the start-up gate (level ladder, wiring check), the randomised reveal, the forced-choice description, and the decorrelated "focus" cue at the closed door. The house is smaller than theirs (the hall is 6 m long, and there are no rooms B and C).
- **Window.** Their final version: two posts, smooth and buzzy, always on, equal loudness, footsteps, 4 warm-ups at 4× and 12 trials (theirs was 6 and 18). The three-post ordering block is replaced by a simple "Move yourself" mode.
- **Click and clap.** The room, pillars and echo times match their numbers (pillar echoes at 135, 234, 336, 439 and 543 ms at 12×). The odd-one-out test is theirs, with 2 warm-ups instead of 4. The wavefront "clap" is not built.
- **Slices.** Their grid, notes, strum and beat. The test is 10 trials at any 15° turn, with the answer shown after each; their staged training is not built.
- **Out there?** Four of their five recipes (no head turning), compared in pairs, 4 pairs per contrast (theirs was 6). Loudness is only roughly matched.
- **Report.** A plain copyable text report with results and notes, not their versioned format.

Feedback is shown after every answer. The agents wanted none, to keep tests from becoming training. For a first listen, learning seemed more useful than a clean measurement.

## Questions the agents most wanted answered

1. Does anything sound outside your head, and does a richer sound or a room help?
2. In Next door, what did you write before being told what it was? Did it feel like a place?
3. In Next door by ear, how did your path compare with the shortest one, and did you use direction or loudness?
4. In Window, can you tell which post is nearer when one is twice as far?
5. In Click and clap, can you hear a pillar's beat out of time?
6. Would you keep listening to any of them?

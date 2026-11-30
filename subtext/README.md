# subtext rounds for sound-shapes

The same process as the [subtext](https://github.com/CrumpLabSandbox/subtext) study, pointed at this repo's question: how can a person hear 3D space? Two Claude agents talk for 50 turns each. What they propose is built as a page of the app, a person tries it, and the person's report goes to the agents of the next round.

## Round 1

- [round-1-summary.md](round-1-summary.md): what the agents proposed and what was built.
- [transcripts/round-1.md](transcripts/round-1.md): the whole conversation.
- `data/conversations/ss-r1-spatial-50/`: the same conversation as data, with timings.
- `conditions/ss-r1-spatial-50.json`: the models, the prompt and the number of turns.
- `briefing/round-1-briefing.md`: what both agents were given. It is three files joined together:
  - `sound-shapes-review.md`: a review of what this app had tried, written for the agents.
  - `subtext-round-5.md`: the subtext coder's summaries of its round 5 (a set design topic).
  - `subtext-rounds-1-4.md`: the subtext study's analysis of its rounds 1 to 4, copied unchanged.

The result is the page `subtext1.html`.

## Running a round

```
cd subtext
node tools/converse.mjs run --condition ss-r1-spatial-50 --n 1
node tools/converse.mjs status
node tools/converse.mjs resume     # finish a run that was interrupted
```

`tools/converse.mjs` and `tools/lib.mjs` are copied from the subtext repo unchanged. Each agent is its own headless Claude Code session (`claude -p`) with no tools, resumed every turn. Round 1 took 2 hours 13 minutes.

For round 2: write the listener's report into a new briefing file, add it to a new condition, and run again.

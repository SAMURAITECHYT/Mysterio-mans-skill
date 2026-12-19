# Talking head with graphics

Turns an approved cut into a storyboard with graphics. It is the second step of the fast way to edit a clip:

1. `node pipeline/instant.mjs <video> projects/<project>/out/draft` removes the mistakes and silences and shows one plain picture per sentence, in seconds. The user looks at that first.
2. When they are happy with the cut, `node pipeline/graphics.mjs <project> <spec.json>` makes exactly that cut and builds the storyboard from this template.

In the app the same two steps are the jobs `draft` and `graphics`.

The spec says which graphic goes on which scene, in a few lines (`example.json`). Scene numbers are the pictures of the draft's grid, counted from 1. A graphic lands on the word named in `says`. See `template.json` for every graphic.

The spec is a plan, written by the agent from the transcript (`contentskills_edit_clip` returns it scene by scene, with
everything an entry may name; `contentskills_add_graphics` builds from it). How much it shows is what the user asked for:
a minimal edit puts something only on the moments that need it (the hook, a figure, a thing named, the call to action)
and leaves the rest on the face; with nothing said, most scenes get something; "lots" puts something on nearly every
scene. The tone picks what fits: a professional talk gets cards and charts, not sirens, unless they are named. It shows
the thing that is said, not its name:
"add some sirens" is an `effect` entry, `{"scene": 8, "says": "sirens", "effect": "cop_lights", "sound": "siren"}`,
police lights with a siren sound; "add some charts" is a `chart`, with `"figures": false` when no figure is said. An
effect is any of the theme's effects or the shared ones (edit-fx, element-fx, overlay-fx, signature). It changes the
footage, so a graphic may share its moment, and the template's own effects and transitions keep off it. The template
itself never reads meaning into the words: the job stays a fast, fixed build.

## What it does by itself

- Scenes with a card (prompt, terminal, steps, chart, messages, picture) put the speaker in the lower half and the card above, on the accent colour. Everything else plays full frame.
- Scenes without a card get a hard punch-in zoom on a word, so the picture changes often. A jump cut inside a scene
  changes the framing too, so it reads as a punch rather than a skip. No zoom lifts the face under the app's top bar or
  into a graphic set above the head.
- Captions hide for a moment where the picture changes between full and half, so they never cross a card.
- `"effects": "lots"` (every scene) or `"some"` (every other) adds full-screen effects and transitions from the theme's own
  catalog: a layout effect (punch zoom, mosaic, slot reveal, strip split) takes over a scene's first beat on a sound, the
  next arrives by a transition with a hit on the cut. The hook plays clean; none lands where a card covers the cut, and a
  takeover ends before a card comes in, or before an effect the plan placed. Left out, or `"none"`, there are none.
  These only rearrange the speaker's own shot: what brings something new into the picture is the plan's own `effect` entries.
- With no `scenes`, short phrases the speaker says are set as text. A busy edit (`"effects": "lots"` or `"pace": "fast"`)
  also gets a graphic on every scene drawn from its own words: "Claude, change my theme" is typed as a prompt, "open
  Claude Code and type X" as a terminal, "nine platforms" counts up, DMs drop in as messages, "comment EDIT" puts the
  keyword up, otherwise one strong word lands big in the accent colour (behind the head, or in a slot). Each word goes up
  once, and the punch-in lands on it. It invents no figures, steps or messages.
- `"request"`: the user's own words. A pace ("fast paced"), an amount of effects ("lots of full screen effects"), a theme
  ("modern theme") and a named colour ("baby blue") are read from them for whatever the spec's own fields leave out.

## Change it afterwards

**Scene by scene** (`"only"`): the video editor opens on the cut alone (`"only": []`) and each scene is filled in on its own
(`"only": [3]`), while the user watches and changes things. Only that scene's graphics, zooms, effects, transitions and
layouts are replaced (`pipeline/scenes.js`); everything else in the storyboard stays as it is at that moment.

The result is an ordinary storyboard: change any entry, or run `graphics` again with another spec. The cut is not made again, so that takes seconds.

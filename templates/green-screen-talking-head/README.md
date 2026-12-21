# green-screen-talking-head: you, standing in front of your b-roll

Two upright videos in, one out. The background fills the frame. The speaker is cut out of their room and stands in the
bottom right corner, with no box and no border, as if filmed on a green screen. Their words come up one at a time, big and
white, in the free space beside the face. You do not need a green screen: the person is found by the cut-out that comes
with the library, on this computer.

```sh
cp templates/green-screen-talking-head/example.json my-video.json        # fill it in: the two videos are enough
npm run template green-screen-talking-head my-video.json my-video
npm run frames my-video 1 8 15 22 -- --sheet                             # look at it
npm run make my-video -- --scale 1
```

The smallest spec:

```json
{"video": "me-talking.mov", "background": "my-broll.mp4"}
```

The cut-out is made when the project is built (two to four minutes for each minute of video, longer on a small computer), so
the storyboard page already plays the finished picture: the speaker over the background, with the captions on top. Nothing
about the cut-out changes after that.

## How to film yourself

- A plain wall behind you, in a different colour from your hair and your clothes. This helps more than anything else: a
  white jacket in front of a white wall is the hardest thing to cut out.
- Even light on your face, from the front. With a window behind you your face goes dark, and it stays dark on the new background.
- Phone upright, head and shoulders in the picture, both shoulders whole. Where the picture cuts off an arm, the cut-out
  has a straight edge there.
- Keep your hands close to your body and move them calmly. A fast hand is a blur, and a blur has no clean edge.
- Nothing close behind you: step an arm's length or more away from chairs, plants and shelves.

## What happens to the background

It is cropped to 9:16 from the middle, plays at its own speed, and its sound is left out: only the speaker is heard.

| The background is … | What you get |
|---|---|
| longer than the talking | it stops when the speaker does |
| up to 1.5 s shorter | its last frame waits until the end |
| shorter than that | it plays again from its start |
| a still picture | it stays |

`backgroundStart` skips the first seconds of it. The build says in one line which of these happened.

**Words in the background.** Keep the background's own titles and labels in the top 1100 of its 1920 pixels: below that are the
speaker's hair and the captions. The check before the make cannot read words that are part of a video, so it does not warn
about them: look at a few frames (`npm run frames … --sheet`) wherever the background changes.

**In step with the words.** When the background is a row of clips, one for each thing said, give `beats`. Each says which part
of the background comes up, and on which words:

```json
"beats": [
  {"says": "number one", "from": 0, "to": 2.4},
  {"says": "number two", "from": 2.4, "to": 5.1}
]
```

`says` is the first words said when the part comes up. It is matched by sound, after the beat before it, so "ContentSkills"
and "content skills" are the same. `at` (seconds into the video) does it by time instead. `from` and `to` are seconds in the
background; without `to` the part runs up to where the next one starts. A part that is shorter than the talking over it waits
on its last frame, and the build prints where that lasts more than a moment, so you can give it a longer part.

**Already cut and timed.** A take that is already edited goes in with `"uncut": true` and its `"words"`, and a background made to
the same length simply plays from start to end: no `beats` needed.

## The speaker

`"speaker": {"side": "right", "size": 0.31, "x": 0.71, "y": 0.79}` is the default. `side` is `"right"` or `"left"`. `size` is
how wide the face is, and `x` and `y` are where its middle sits, all as parts of the frame. The face is put there in every
shot: after a jump cut the speaker does not hop about. Within a shot the speaker moves as filmed.

Change a number and build again: the cut take is kept (`speaker.mp4`), so only the picture is laid again. `"refresh": true`
cuts and prepares the take from the start.

On the left, the app's buttons take up part of the right side, so the captions have less room there and long words are smaller.

## The captions

They stay in the free space beside the face and never go onto it (`captionPlacement` in the storyboard, a box). The style is
`outline-word`: one white word with a dark outline, which reads on light and dark backgrounds. Another style of the theme goes
in `"captions"`; `false` leaves them out, and then the speaker can stand larger or nearer the middle.

## After it is built

Its shots are named for you (`sections`): a new one starts where the background changes (with `beats`) and where a sentence ends.

It is an ordinary footage project: graphics, sounds and music go into `storyboard.json` as usual, and stay when you build again
with the same take. A trim in the editor cuts the speaker and the background together. Building again after a trim (or
with another take, or `"refresh": true`) starts from the whole take: what was added is left out, and the build says so.

## What it needs

One person in the picture, facing the camera. Two people side by side are not supported.
The example uses the repository's own talking-head clip over its effects showcase.

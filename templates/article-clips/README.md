# article-clips: news with the receipts

A talking head explains a piece of news and shows where it comes from. Real screenshots of the articles, posts and pages
come up as white sheets on near-black, and the words that matter are marked while they are said.

```sh
npm run cut raw.mp4 my-news                                  # or your own edited clip, with "uncut": true in the spec
cp templates/article-clips/example.json my-news.json         # fill it in
npm run template article-clips my-news.json my-news
npm run frames my-news 1 8 15 22 -- --sheet                  # check the layout
npm run make my-news -- --scale 1
```

## The hook

The first thing on screen is always an article's headline above the speaker's head, its key words highlighted as they are
said. The build refuses a video that opens any other way. There are two ways to give it:

- **A real headline** (the first choice): `{"show": "clip", "source": "decrypt", "marks": [{"text": "Up to $8K", "says": "$8"}]}`.
  The page is captured, and the tab under the sheet names the site and the date.
- **Your own hook line**, when no headline says it well: `{"show": "clip", "headline": "ChatGPT will pay you up to $8,000 a
  month", "marks": [{"text": "up to $8,000", "says": "$8"}]}`. It is set like a news headline, on the same sheet with the
  same highlighter. Keep it to about 60 characters, without emoji. It is your line, so it has no tab, or one with your name
  or handle (`label`): the build does not let it name one of the sources.

Mark the words that would stop a thumb: the figure, the name, the verdict. One or two marks, not the whole line.

## What you supply

- `video`: the recording, 9:16, the face in the middle with some room above it.
- `sources`: every article, post on X or page you quote, each under a short name. With a `url` the page is opened at phone
  width and photographed, with the place of every word. With a `picture` (a screenshot of yours, for a page behind a
  sign-in) each mark needs its box in the picture's pixels: `x`, `y`, `width`, `height`.
- `beats`: what is on screen, in order. Each starts on the words in `says` and lasts until the next.

| `show` | Picture | Use it for |
|---|---|---|
| `clip` | an article's headline above the head, highlighted | the hook (always), a second article |
| `word` | one huge word over the speaker | the name of the thing, "5 things" |
| `stack` | one to three posts piling up, no speaker | "everyone is talking about it", the date |
| `split` | a passage on top, the speaker in the bottom half | most of the proof |
| `page` | a passage full screen, no speaker | the one point with two things to read |
| `stat` | a figure counting up over the speaker | money, counts |
| `talk` | only the speaker | "number two …", a breath between two sources |
| `bar` | a charcoal bar above the head | the closing ask, a role or a name |

A `point` on a beat puts a numbered tag at the top left ("02 | THE PAY") that stays until the next point.

## Marks

`{"text": "four full days a month", "says": "four full days"}`: `text` is the passage exactly as the page has it, `says` the
words the speaker uses for it. The mark is drawn on those words. A passage that is not on the page stops the build and says
which one, so a quote is never invented.

| `style` | For |
|---|---|
| `marker` (default) | the claim, the figure, the good news |
| `underline` (red) | a list, a condition |
| `box` (red) | a date, a catch, small print |

On a dark page the yellow marker would not show, so the passage gets a yellow underline.

## The rules

Taken from a finished 35-second video, measured frame by frame.

- **Open on the speaker, full frame, under a highlighted headline.** It is on screen from the first frames, and its key words
  are marked as they are said (at 1.3 s there).
- **Never the speaker in a small box.** Full frame, half the frame, or not there at all.
- **Every claim has its source on screen**, named on a tab under the sheet, with the date when it is news.
- **One passage per sheet, one or two marks.** The sheet shows the paragraph around the passage, with text 36 px tall or more.
- **The layout changes every 1 to 4 seconds.** That is the pace: hard cuts only, no zooms, no transitions. Inside a sheet
  there is one slow push towards the passage. The build warns about a beat over 4.5 s.
- **Full frame for each "number two"**, then the source. Going from one sheet straight to the next is for two passages that
  make one point.
- **No music.** The voice, and the small sounds of sheets landing and markers drawing.
- **Captions** two or three words at a time, white capitals, between the sheet and the face in a split. Check the spelling
  of names in `words.json` first: the hook's caption is read before anything else.

## Where the measurements live

| What | Where on the 1080 x 1920 frame |
|---|---|
| Headline sheet | x 60, y 226, 960 wide, as tall as the headline (340 at most) |
| Tag | x 60, y 222 |
| Split sheet | x 60, y 304, 960 x 358; the speaker from y 960 down |
| Full page | x 40, y 330, 1000 x 900 |
| Ground | #121213 |

They are the constants at the top of `build.mjs`. The look itself is the `modern` theme: `overlays/source-clip`, `big-word`,
`slot-word`, `stat`, `tag`, and the `heavy` captions.

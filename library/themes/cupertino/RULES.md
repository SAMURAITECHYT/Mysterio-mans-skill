# Cupertino rules

A video that looks like a phone and a laptop tell the story. Every graphic is a thing people already read without thinking: a note, an alert, a chat, a search, a dock, a widget. White cards, the system's own type, one spring.

Source of truth: `theme.json` for colours and fonts, `kit.js` for the card, its shadow and how it moves. Pieces name a colour by role (`C.blue`, `IOS.red`), never a hex of their own for something the kit has.

## Look
- White cards with big round corners and one soft shadow. Blue for what is chosen or typed, red for a badge or an alert, green for done. Nothing else is coloured, except a real picture or an app's icon.
- Type is San Francisco on a Mac and Inter elsewhere. Sentence case, tight, never all capitals.
- A card drops in on a spring, does one thing (a tick, a tap, a typed line), and lifts away. No glow, no shake, no flashes.
- One card at a time. A finger (the grey touch dot) shows what is tapped.

## Where things sit
- **Card above, speaker below.** While a card is up, the speaker sits in a rounded window under it, over a blurred copy of the picture: `{"at": 4, "x": 108, "y": 704, "width": 864, "height": 1000, "radius": 54, "shadow": 0.45, "backdrop": "blur", "ramp": 0.28, "ease": "glide"}`. That window clears every card up to 470 px tall, which is all of them at their defaults but `feed-fix` and the small `profile-grid`; for those, and for a list of four or more, start the window 40 px under the card and make it that much shorter. Between cards the speaker is full frame. Start the window about 0.2 s before its card, so it has settled when the card lands. `face` says where the face sits in the window: from about 0.46 down to 0.42 for a tight close-up, so the chin stays above the captions.
- With the speaker full frame, only a short card (up to about 270 px tall, such as `notes-card` or `app-row`) fits above the head. Never over the face.
- **Proof takes the whole screen.** `proof-split`, `profile-grid` with `"full": true` and `picture-window` with `"full": true` are cutaways with a full region. No speaker window on top of them.
- Captions: `"captions": "native-white"`, and leave the placement to the face: `"captionPlacement": "fixed"` runs over the chin of a close-up while the window opens and closes, so it is only for a speaker who sits further back. Where the picture behind them is bright, `native-pill`, or `"tone": "light"` on those words.

## Which piece for which beat
- One word that matters: `text/keyword-slam`. A promise or a list of steps: `notes-card`, `reminders-list`. A warning or a deadline: `delete-alert`.
- Something somebody said or asked: `message-thread`. Things arriving: `notification-stack`. A question people type: `search-bar`.
- Doing it with a tool: `prompt-window`. Tools named one after another: `mac-dock`. Platforms: `app-row`.
- A habit switched on or off: `settings-switches`. A figure: `number-widget`, `bars-widget`. Consistency over time: `profile-grid`.
- A screenshot or an article: `picture-window`, with `mark` round the part being read out. A result: `proof-split`.
- The speaker's name: `contact-card`. The ask at the end: `save-tap`, `follow-comment`, `guide-doc`.
- With no speaker: the title cards in `text/` (`headline-slam`, `statement`, `big-number`, `quote-card`, `end-card`).

## In a storyboard
- Each tap, tick and arrival lands on the spoken word: write the cue as that word's start. Give `at` the overlay's own start and every cue can be in video seconds.
- Sounds are the ones a phone makes, quiet: `pop`, `click`, `tick`, `notif`, at about -10 to -19 dB, one for each thing that moves.
- Full-frame scenes cut straight; where two need joining, `blur_dissolve` or `soft_zoom`, 0.2 to 0.4 s.
- Pictures in a card are the video's own (`assets/…`). The sample pictures are only there to show the piece.

## What not to do
- Never show a real person's account, messages or notifications, and never make a chat or an alert pass for a real one: the names and words are the script's.
- A figure in `number-widget`, `bars-widget` or `big-number` is the script's, with its source in `note`; clear the note's "Example" only when it is real.
- An app's icon only when the video is about that app, unchanged. The theme is not made or endorsed by Apple, Instagram or any app it draws.

The method (cut, visual plan, review, approval, quality check) is the same for every theme: the playbooks `make-video` and `video-rules`.

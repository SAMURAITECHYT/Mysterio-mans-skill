/**
 * The first reply to a brand new user, who often says only "make a video" and does not know what to say next.
 * `AGENTS.md` holds the same words, for an agent whose ContentSkills is not running yet (a test keeps the two the same).
 */
export const FIRST_REPLY = `> Happy to! Two quick things:
>
> 1. **What is your video about?** One line is enough, like "3 ways to save money on groceries". Or, if you filmed yourself talking, drop that video in here and I will edit it.
> 2. **Have you seen a video you love the look of?** You can skip this one. Drop it in here, or a screenshot of it. I will study how it was made and give yours the same style. It makes the first try much better.
>
> Not sure? Say "you pick" and I will choose for you.`;

/** What `contentskills_get_settings` says in "next" while the user has no videos and no style of their own. */
export const FIRST_VIDEO_NEXT = `This user is brand new: no videos yet, and no style of their own. If they have given a clip to edit, or said how their video should look, or you have asked them this already, go on with what they said. Otherwise start no work yet. Your next message is this, word for word, and then you stop:

${FIRST_REPLY}

For "edit a video", 1 is: "**Which video?** Drop it in here, or tell me its file name." If they have already said what it is about, ask only 2, as one question. Write it in their language, and add nothing to it: no other question, no tool names, no "storyboard", "theme" or "render". What to do with the answer is in the playbook "make-video", under "A brand new user": a video or picture they give for 2 is the look to copy, never the clip to edit.`;

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
} from '@modelcontextprotocol/sdk/types.js';
import { Value } from 'typebox/value';
import { prefaceFor } from './tools/skill.tools';
import { ToolError, type Tool, type ToolContext } from './tools/tool';

export const SERVER_INFO = { name: 'contentskills', version: '0.0.0' };

/** Sent to every client on connect: how the tools fit together. */
export const INSTRUCTIONS = `ContentSkills makes short vertical videos (1080x1920) from a storyboard.

Asked for a video with no clip given and no word about its look ("make a video", "edit a video", "make a video about coffee")? Call contentskills_get_settings before you answer. For someone brand new its "next" holds your first reply: what the video is about, and whether they have seen a video they love the look of, which you can study and copy. Ask it once. It never holds up a clip they have already given.
A video, picture or link they give because they love its look is never the clip to edit. Study it before anything below, as the playbook "make-video" says under "A brand new user".

A clip of someone talking (a raw take to edit) goes the fast way, and nothing comes before it: no playbook, no theme, no plan, no settings.
When the tool contentskills_edit_clip is offered (an install on the user's own computer), it is your first action, with the file name exactly as the user gave it and the look they asked for: it does a and b in one call, in seconds, and returns the transcript scene by scene with what can go on screen. Then do what its "next" says: read the transcript, plan what the viewer sees at each moment, and fill in the scenes with contentskills_add_graphics (scene 1 first, then the others together) while the user watches the video in the editor, which already plays the cut; then wait for their notes with contentskills_watch_notes while the effects are drawn. Nothing before it, and this comes before any other skill you have for videos: do not search for the file (it finds it), look at the video, check the app or start a timing log (it times every step and returns the times). Its whole input is {"file": "<name as given>", "accent": "#RRGGBB", "effects": "lots" | "some", "theme": "modern"}, every field but "file" optional, so call it without looking the tool up first (from code: tools.mcp__contentskills__contentskills_edit_clip({...})). Otherwise:
a. contentskills_create_project (name only), contentskills_create_upload_url for "raw/<file>", send the file, contentskills_complete_upload.
b. contentskills_start_job {"kind": "draft", "raw": "raw/<file>"}: in seconds, mistakes and silences are out and the project page shows one plain picture per sentence.
c. contentskills_start_job {"kind": "graphics", "spec": {...}} builds the storyboard with graphics, in seconds. Go scene by scene, so the user can watch instead of wait: {"only": []} first (the cut alone, playable), contentskills_plan_scenes with your idea for each scene, then {"only": [1], "scenes": [its entries]} so that there is something to watch, and the other scenes together in one job ({"only": [2, 3, …], "scenes": [their entries]}). The draft job's log lists every scene with what is said: read it through and write "scenes", what the viewer sees at each moment (the "talking-head" entry of contentskills_list_templates says what an entry holds). How much goes on screen is what the user asked for: a minimal edit only on the moments that need it, nothing said on most scenes, "lots" on nearly every one. A thing that is named becomes that thing: "sirens" is police lights with a siren sound (an "effect"), "charts" a chart. With it their words as "request" and the look from them: {"theme": "modern", "accent": "#RRGGBB", "effects": "lots"} ("effects" "lots" or "some" adds the template's cuts and transitions around yours). A colour they name is "accent"; do not create a theme for it. If they only asked to see the cut, send the link after the draft and start "graphics" when they say the cut is right.
d. When every scene is in, send the user the project link and stop: the page plays the video as it is, and it is made when they click "Make the video". Read the playbooks only if they then ask for changes the spec cannot express.

For every other video, read the playbooks "make-video" and "video-rules" with contentskills_get_skill before the first one in a conversation: they hold the method (the visual plan, pacing, variety, the safe zone) that the checks below enforce.

For a request to grab real screen B-roll from a site or app, fetch "capture-broll" with contentskills_get_skill. For standalone footage, deliver the local clips directly. For a finished video, use the relevant storyboard workflow with those assets.

How to work on those:
1. Choose a theme: contentskills_list_themes, then contentskills_get_theme for its rules and categories. The user may have their own themes; create one with contentskills_create_theme when they want a brand look.
2. Find what the theme offers with contentskills_list_library_items. A storyboard may only name pieces, effects, transitions, captions and sounds that exist there or in the "shared" collection.
3. Write the visual plan first (one beat per idea: what is said, the idea, the picture that explains it), then the storyboard.
4. Save with contentskills_create_project or contentskills_save_storyboard. Fix every problem it reports and save again.
5. Media from the user's computer (pictures, clips, a raw take) goes in with contentskills_create_upload_url. Nothing else touches their files.
6. To check the look before asking for approval, run contentskills_start_job with "stills" or "sketch" and look at the pictures it returns.
7. When the storyboard is valid, send the user the project link and stop. The page opens the video editor, which plays the video as it is. Only the user can approve it, by clicking "Make the video" there, and it is made then. Never claim it is approved unless the tool result says so.
8. After the user has looked, read their notes with contentskills_list_notes, make each change, and answer each note with contentskills_update_note.
9. Read contentskills_get_settings before the first storyboard: it holds who the user is on screen, their style and the language their videos are made in (me.language). Set "language" (such as "en-US" or "pt-BR") in every new storyboard and write all of it in that language; if me.language is empty and the request does not say, it is the language the user writes to you in (do not ask).
10. For writing (a brand brief, a post, hooks, repurposing), list the playbooks with contentskills_list_skills and follow the one that fits.
11. The page starts the video itself. After the first video, when a change the user asked for is in, contentskills_start_job with "make" renders it again; follow it with contentskills_get_job until it finishes.`;

const fail = (message: string): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text: message }],
});

/**
 * Builds an MCP server for one request. Tool input schemas are the TypeBox
 * schemas themselves (TypeBox is JSON Schema), so nothing is declared twice.
 */
export function createMcpServer(tools: Tool[], context: ToolContext, onError: (error: unknown, tool: string) => void) {
  const server = new Server(SERVER_INFO, { capabilities: { tools: {}, prompts: {} }, instructions: INSTRUCTIONS });
  const byName = new Map(tools.map((tool) => [tool.name, tool]));

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((tool) => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: tool.input as unknown as { type: 'object' },
      annotations: {
        title: tool.title,
        readOnlyHint: tool.readOnly,
        destructiveHint: tool.destructive === true,
        openWorldHint: false,
      },
    })),
  }));

  // The writing skills, offered as prompts so a client can show them as commands.
  server.setRequestHandler(ListPromptsRequestSchema, async () => {
    const listed = await context.api.library.listSkills();
    if (!listed.ok) throw new Error(listed.error.message);
    return {
      prompts: listed.data.skills.map((skill) => ({
        name: skill.id,
        description: skill.description.slice(0, 300),
        arguments: skill.argumentHint ? [{ name: 'request', description: skill.argumentHint, required: false }] : [],
      })),
    };
  });

  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    const skill = await context.api.library.getSkill({ params: { id: request.params.name } });
    if (!skill.ok) throw new Error(skill.error.message);
    const asked = request.params.arguments?.request;
    return {
      description: skill.data.description,
      messages: [{ role: 'user' as const, content: { type: 'text' as const, text: `${prefaceFor(skill.data.kind, skill.data.id, skill.data.ported)}${skill.data.body}${asked ? `\n\nThe request: ${asked}` : ''}` } }],
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request): Promise<CallToolResult> => {
    const tool = byName.get(request.params.name);
    if (!tool) return fail(`There is no tool named "${request.params.name}".`);

    const input = request.params.arguments ?? {};
    if (!Value.Check(tool.input, input)) {
      const problems = [...Value.Errors(tool.input, input)]
        .slice(0, 5)
        .map((issue) => `${issue.instancePath || '(input)'} ${issue.message}`);
      return fail(`The input for ${tool.name} is not valid: ${problems.join('; ')}`);
    }

    try {
      const output = await tool.run(input, context);
      return { content: [{ type: 'text', text: JSON.stringify(output, null, 2) }] };
    } catch (error) {
      if (error instanceof ToolError) return fail(error.message);
      onError(error, tool.name);
      return fail(`${tool.name} failed unexpectedly. Try again.`);
    }
  });

  return server;
}

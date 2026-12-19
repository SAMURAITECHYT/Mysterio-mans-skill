import { ToolError, type Tool, type ToolContext } from '@contentskills/mcp-server/tools';
import { Type, type TObject } from 'typebox';

// What the person's agent may do when a request reaches it from the web app (./agent.ts), with nobody watching.
//
// Every ContentSkills tool is named here, in one list or the other, and a test fails while a tool is in neither: a new
// tool stays out of unattended sessions until someone decides it belongs. The agent's sessions are served by an MCP
// server that offers only the allowed tools, so the limit holds whatever the agent or its permission mode does.

/** What applying a review note takes: reading the project and the library, changing the storyboard, making the video. */
export const UNATTENDED_TOOLS: readonly string[] = [
  'contentskills_whoami',
  'contentskills_list_projects',
  'contentskills_get_project',
  'contentskills_get_history',
  'contentskills_get_job',
  'contentskills_get_words',
  'contentskills_list_files',
  'contentskills_list_notes',
  'contentskills_add_note',
  'contentskills_update_note',
  'contentskills_save_storyboard',
  'contentskills_plan_scenes',
  'contentskills_add_graphics',
  'contentskills_save_words',
  // Only the kinds in UNATTENDED_JOB_KINDS, and never with a web address: see unattendedTools().
  'contentskills_start_job',
  'contentskills_get_settings',
  'contentskills_list_skills',
  'contentskills_get_skill',
  'contentskills_get_skill_file',
  'contentskills_list_templates',
  'contentskills_list_themes',
  'contentskills_get_theme',
  'contentskills_get_theme_code',
  'contentskills_list_theme_files',
  'contentskills_list_library_items',
  'contentskills_read_library_file',
  'contentskills_list_music',
  'contentskills_list_styles',
];

/** Kept for the person's own chat, where they see each call: code that runs in ContentSkills' own process, a theme's
 * code, deleting, settings, and the brand workspace. */
export const ATTENDED_ONLY_TOOLS: readonly string[] = [
  // Runs inside the pipeline's own process (Python effects and transitions, caption styles, a theme's kit).
  'contentskills_save_theme_python',
  'contentskills_add_theme_file',
  'contentskills_complete_theme_file',
  'contentskills_save_theme_kit',
  'contentskills_create_theme',
  'contentskills_update_theme',
  // A theme's pieces, shaders and animations: a theme is shared by every project that uses it, so a note on one
  // video does not change it unseen.
  'contentskills_save_piece',
  'contentskills_save_shader',
  'contentskills_save_lottie',
  // Deletes what the person made, or renames or archives it: a note on one video asks for neither.
  'contentskills_delete_project',
  'contentskills_update_project',
  'contentskills_delete_theme',
  'contentskills_delete_theme_file',
  'contentskills_delete_style',
  'contentskills_delete_brand_files',
  // Changes how every later video is made.
  'contentskills_update_settings',
  'contentskills_set_default_style',
  'contentskills_save_style',
  'contentskills_save_reference_style',
  'contentskills_use_style',
  // New projects and files, music and the brand workspace: not what a note asks for. edit_clip reads a recording from
  // wherever it lies on this computer.
  'contentskills_edit_clip',
  'contentskills_create_project',
  'contentskills_duplicate_project',
  'contentskills_create_upload_url',
  'contentskills_complete_upload',
  'contentskills_add_music',
  'contentskills_complete_music',
  'contentskills_get_brand_brief',
  'contentskills_save_brand_brief',
  'contentskills_get_brand_studio',
  'contentskills_open_brand_studio',
  'contentskills_list_brand_files',
  'contentskills_read_brand_file',
  'contentskills_write_brand_file',
  'contentskills_create_brand_upload',
  'contentskills_complete_brand_upload',
  'contentskills_copy_from_brand',
  'contentskills_copy_to_brand',
  'contentskills_render_carousel',
  'contentskills_get_carousel_job',
  // Waits for the person's next note in the chat they are watching. From the web app each note is a request of its
  // own, so a session ends its turn instead of waiting.
  'contentskills_watch_notes',
];

/**
 * The jobs a note can need: pictures to check the look, a section made again or taken back, the graphics of a talking
 * clip, the video itself. Not `clip` or `style`, which open a web address the agent names, nor the jobs that start a
 * project or change what it is made from. (A storyboard can still name a picture or clip by a public address, and drawing
 * the video fetches it, kept off private networks by pipeline/net-guard.mjs: that holds for every agent, watched or not.)
 */
export const UNATTENDED_JOB_KINDS = ['stills', 'frames', 'sketch', 'preview', 'graphics', 'patch', 'make', 'undo'] as const;
const jobKinds = new Set<string>(UNATTENDED_JOB_KINDS);

const allowed = new Set(UNATTENDED_TOOLS);

/** True when `name` is exactly one of the tools an unattended session may use, as the MCP server or Claude Code names it. */
export function isUnattendedTool(name: string): boolean {
  const bare = name.startsWith('mcp__contentskills__') ? name.slice('mcp__contentskills__'.length) : name;
  return allowed.has(bare);
}

/**
 * The tools an unattended session's MCP server offers: the allowed ones, with contentskills_start_job limited to
 * UNATTENDED_JOB_KINDS and without "url". The MCP server checks every call against a tool's input schema before running
 * it, and run() checks again, so neither alone holds the limit.
 */
export function unattendedTools(all: readonly Tool[]): Tool[] {
  return all.filter((tool) => isUnattendedTool(tool.name)).map((tool) => (tool.name === 'contentskills_start_job' ? limitedStartJob(tool) : tool));
}

function limitedStartJob(tool: Tool): Tool {
  const { url: _url, kind: _kind, ...properties } = tool.input.properties as Record<string, TObject>;
  const kinds = UNATTENDED_JOB_KINDS.map((kind) => `"${kind}"`).join(', ');
  return {
    ...tool,
    description: `Here, from a request the web app sent, only these kinds: ${kinds}. ${tool.description}`,
    input: Type.Object({ ...properties, kind: Type.Union(UNATTENDED_JOB_KINDS.map((kind) => Type.Literal(kind))) }, { additionalProperties: false }),
    run: async (input: Record<string, unknown>, context: ToolContext) => {
      if (typeof input.kind !== 'string' || !jobKinds.has(input.kind)) throw new ToolError(`From a request the web app sent, a job may only be one of ${kinds}. Ask the user to start it from their own chat.`);
      if ('url' in input) throw new ToolError('From a request the web app sent, a job may not open a web address.');
      return tool.run(input, context);
    },
  };
}

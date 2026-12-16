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
  'contentskills_save_words',
  'contentskills_update_project',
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
  // Deletes what the person made.
  'contentskills_delete_project',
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
  // New projects and files, music and the brand workspace: not what a note asks for.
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
];

const allowed = new Set(UNATTENDED_TOOLS);

/** True when `name` is exactly one of the tools an unattended session may use, as the MCP server or Claude Code names it. */
export function isUnattendedTool(name: string): boolean {
  const bare = name.startsWith('mcp__contentskills__') ? name.slice('mcp__contentskills__'.length) : name;
  return allowed.has(bare);
}

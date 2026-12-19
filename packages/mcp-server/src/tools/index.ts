import { brandTools } from './brand.tools';
import { libraryTools } from './library.tools';
export { localTools, openInBrowser } from './local.tools';
import { projectTools } from './project.tools';
import { renderTools } from './render.tools';
import { reviewTools } from './review.tools';
import { skillTools } from './skill.tools';
import type { Tool } from './tool';
export { ToolError, type Tool, type ToolContext } from './tool';
import { whoami } from './whoami.tool';

/** Every tool the server offers. Add new tools here. */
export const tools = [whoami, ...libraryTools, ...brandTools, ...projectTools, ...renderTools, ...reviewTools, ...skillTools] as Tool[];

/**
 * What the access page decides, kept apart from the page so it can be tested as it is: where a person goes once
 * the install is unlocked, and what they are told when it is not. The hosted sign-in page goes back the same way.
 */

/** The pages that ask for the token themselves: going "back" to one would only ask again. */
const ASKS_FOR_THE_TOKEN = /^\/(access|login)(\/|$)/;

/**
 * Where to go after unlocking or signing in, as a whole address on this site. `here` is the address the form is shown at.
 *
 * On the access page it is the `next` it was sent with; on any other page (the form stands in for a page that needs
 * the token) it is that page. An address is only ever followed on this site: it is resolved the way the browser
 * will resolve it, and anything that lands on another origin goes to the front page instead. Reading the text of
 * `next` is not enough for that: the browser drops tabs and line breaks from an address before it reads it, so
 * `/<tab>/example.org` looks like a path and is followed as `//example.org`.
 */
export function destinationAfterUnlock(here: string): string {
  const current = new URL(here);
  const home = new URL('/', current.origin).href;
  let wanted = current;
  if (ASKS_FOR_THE_TOKEN.test(current.pathname)) {
    const next = current.searchParams.get('next');
    if (!next) return home;
    try {
      wanted = new URL(next, current.origin);
    } catch {
      return home;
    }
  }
  if (wanted.origin !== current.origin) return home;
  // `blob:` and `filesystem:` addresses carry this site's origin without being pages of it.
  if (wanted.protocol !== current.protocol) return home;
  if (ASKS_FOR_THE_TOKEN.test(wanted.pathname)) return home;
  // The whole address, never its path alone: `/.//example.org` has the path `//example.org`, which followed by
  // itself would leave the site.
  return wanted.href;
}

/** How the server answered a token: who it belongs to, or why there is no answer. */
export type TokenAnswer = 'session' | 'oauth' | 'api_key' | 'refused' | 'limited' | 'unreachable';

/**
 * Reads the answer of `GET /v1/me`. `status` is null when the request never got an answer. Anything that is not
 * a plain "yes, and it is a person's" is a no: an answer this page does not understand must never unlock it.
 */
export function tokenAnswer(status: number | null, body: unknown): TokenAnswer {
  if (status === null) return 'unreachable';
  if (status === 429) return 'limited';
  if (status === 401 || status === 403) return 'refused';
  if (status < 200 || status > 299) return 'unreachable';
  const via = body !== null && typeof body === 'object' ? (body as { via?: unknown }).via : undefined;
  return via === 'session' || via === 'oauth' || via === 'api_key' ? via : 'refused';
}

/** Only the person's own token opens the web app. An agent's token and an API key are for agents. */
export const unlocksAccess = (answer: TokenAnswer): boolean => answer === 'session';

/** What to tell the person when the token did not unlock the page: what happened, and what to do. Null when it did. */
export function accessProblem(answer: TokenAnswer, apiUrl: string): string | null {
  switch (answer) {
    case 'session':
      return null;
    case 'oauth':
      return 'That is the agent\'s token (agentToken in .data/mcp.json). Enter the person\'s token: userToken in .data/local.json on the computer running ContentSkills.';
    case 'api_key':
      return 'That is an API key, which is for agents. Enter the person\'s token: userToken in .data/local.json on the computer running ContentSkills.';
    case 'refused':
      return 'That access token is not valid for this ContentSkills install.';
    case 'limited':
      return 'Too many wrong tokens were tried from this address. Wait a minute, then try again.';
    case 'unreachable':
      return `ContentSkills could not be reached at ${apiUrl}, so the token was not checked. Check that it is running and that this address is the right one, then try again.`;
  }
}

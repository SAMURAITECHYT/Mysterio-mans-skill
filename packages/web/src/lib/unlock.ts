/**
 * What the access page decides, kept apart from the page so it can be tested as it is: where a person goes once
 * the install is unlocked.
 */

/** The pages that ask for the token themselves: going "back" to one would only ask again. */
const ASKS_FOR_THE_TOKEN = /^\/(access|login)(\/|$)/;

/**
 * Where to go after unlocking, as a whole address on this site. `here` is the address the form is shown at.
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

/** Blotato's app. People whose account here is a Blotato account are already customers: they go straight to it. */
const APP = 'https://my.blotato.com';
/** Blotato's own site, for everyone who may not know it yet. */
const SITE = 'https://www.blotato.com';

/**
 * The sidebar's link to Blotato. ContentSkills sends nothing itself: the link carries the same `utm_` tags as the links
 * in the README and the skills, so Blotato can count who came from here, and only when somebody clicks it.
 *
 * `signUpUrl` is where this service's accounts are made (NEXT_PUBLIC_SIGN_UP_URL); `ownInstall` is true for `npm start`.
 */
export function blotatoLink({ signUpUrl, ownInstall }: { signUpUrl: string; ownInstall: boolean }): { label: string; href: string } {
  // `npm start` has no accounts, whatever sign-up address is set around it.
  const customer = !ownInstall && URL.canParse(signUpUrl) && new URL(signUpUrl).origin === APP;
  const tags = new URLSearchParams({
    utm_source: 'contentskills',
    utm_medium: 'app',
    utm_campaign: 'contentskills',
    utm_content: ownInstall ? 'sidebar-local' : 'sidebar-hosted',
  }).toString();
  if (!customer) return { label: 'Post with Blotato', href: `${SITE}/?${tags}` };
  // The app drops the tags when it sends a visitor on, from its front page or to its login page. So the link opens the
  // login page, which keeps them, and sends whoever is signed in on to the app's first page with the tags again.
  return { label: 'Go to Blotato', href: `${APP}/login?${tags}&redirectTo=${encodeURIComponent(`/agent?${tags}`)}` };
}

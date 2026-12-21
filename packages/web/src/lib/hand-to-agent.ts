import { notifications } from '@mantine/notifications';
import { env } from './env';

/** Set once this computer's ContentSkills says it has no agent to send to: then requests are only copied. */
let noAgent = false;

/** The agent requests go straight to on this computer ("Claude Code"), or null when they are copied to paste. */
export function sendingTo(): string | null {
  return env.localToken && env.localAgent && !noAgent ? env.localAgent : null;
}

/**
 * The words on a button that hands one note over. It says "Fix now" only where pressing it starts the fix: an agent
 * that takes requests on this computer, or one that reads the notes itself while it fills in the scenes (`listening`).
 * Otherwise the button only copies a request to paste into the agent's chat, and says that, so nobody waits for an
 * edit that never starts.
 */
export function fixNowLabel(listening = false): string {
  return listening || sendingTo() ? 'Fix now' : 'Copy for my agent';
}

/**
 * Whether notes could go straight to an agent here once one is linked: `npm start` on the user's own computer, reached
 * from it alone, with no agent linked yet. A hosted service, or one reached from other computers, always copies.
 */
export function canLinkAgent(): boolean {
  return env.localMode && !env.remoteAccess && !sendingTo();
}

/**
 * Hands a request to the user's agent. On their own computer, started with an agent (CONTENTSKILLS_AGENT), it goes
 * straight to that agent over ACP. Otherwise (a hosted service, no agent set, or the agent could not take it) the
 * request is copied for them to paste into their agent's chat, and the notice says so.
 */
export async function handToAgent(
  request: string,
  what: string,
  message = 'Paste it into your agent’s chat. Nothing starts until you do.',
  options: { project?: string; /** The request is the start of a sentence the user ends: copy it, never send it. */ copyOnly?: boolean } = {},
): Promise<void> {
  let failure: string | null = null;
  if (sendingTo() && !options.copyOnly) {
    const sent = await sendToLocalAgent(request, options.project);
    if (sent.t === 'sent') {
      notifications.show({ id: 'hand-to-agent', color: 'teal', title: `${what}: sent to your agent`, message: 'It is working on it. Notes turn done as it finishes them.' });
      return;
    }
    if (sent.t === 'no_agent') noAgent = true;
    else failure = sent.message;
  }
  const why = failure ? `Your agent could not take it (${failure}). ` : '';
  try {
    await navigator.clipboard.writeText(request);
    // It stays until it is closed: missing it would leave the request unsent with nothing on screen to say so.
    notifications.show({ id: 'hand-to-agent', color: failure ? 'orange' : undefined, title: `${what}: request copied`, message: `${why}${message}`, autoClose: false });
  } catch {
    // No clipboard access (an insecure origin, or the permission was refused): show it to copy by hand.
    notifications.show({ id: 'hand-to-agent', title: `${what}: send this to your agent`, message: `${why}${request}`, autoClose: false });
  }
}

type Sent = { t: 'sent' } | { t: 'no_agent' } | { t: 'failed'; message: string };

/** The local-only route of `npm start` (packages/local/src/index.ts): not part of the hosted API. */
async function sendToLocalAgent(text: string, project: string | undefined): Promise<Sent> {
  try {
    const response = await fetch(`${env.apiUrl.replace(/\/+$/, '')}/local/agent/requests`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.localToken}`, 'content-type': 'application/json' },
      body: JSON.stringify(project ? { text, project } : { text }),
    });
    if (response.ok) return { t: 'sent' };
    const body = (await response.json().catch(() => ({}))) as { code?: string; message?: string };
    // An older npm start has no such route; one without an agent says so.
    if (response.status === 404 || body.code === 'no_agent') return { t: 'no_agent' };
    return { t: 'failed', message: body.message ?? `it answered ${response.status}` };
  } catch {
    return { t: 'failed', message: 'ContentSkills on this computer did not answer' };
  }
}

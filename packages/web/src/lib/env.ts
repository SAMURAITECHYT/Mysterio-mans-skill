// Next only inlines NEXT_PUBLIC_ variables that are read by their full name.
function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing environment variable ${name}. See env.example.`);
  return value;
}

export const env = {
  get localMode() {
    return process.env.NEXT_PUBLIC_LOCAL_MODE === 'true';
  },
  /** A local install's token is intentionally browser-visible only in explicit local mode. */
  get localToken() {
    return this.localMode ? process.env.NEXT_PUBLIC_LOCAL_TOKEN ?? '' : '';
  },
  get remoteAccess() {
    return process.env.NEXT_PUBLIC_REMOTE_ACCESS === 'true';
  },
  /** On npm start with CONTENTSKILLS_AGENT set: the agent's name ("Claude Code"). Requests are sent to it, not copied. */
  get localAgent() {
    return process.env.NEXT_PUBLIC_LOCAL_AGENT ?? '';
  },
  get apiUrl() {
    return required('NEXT_PUBLIC_API_URL', process.env.NEXT_PUBLIC_API_URL);
  },
  /** The preview origin, which also serves the open-source library's files. Empty when it is not deployed. */
  get previewUrl() {
    return (process.env.NEXT_PUBLIC_PREVIEW_URL ?? '').replace(/\/+$/, '');
  },
  /** Where "Create an account" on the sign-in page sends people instead of our own sign-up form. Empty: they sign up here. */
  get signUpUrl() {
    return process.env.NEXT_PUBLIC_SIGN_UP_URL ?? '';
  },
  /** A video creator this one replaces, linked from the sidebar. Empty: no link. */
  get oldVideoCreatorUrl() {
    return process.env.NEXT_PUBLIC_OLD_VIDEO_CREATOR_URL ?? '';
  },
  /**
   * How people sign in: 'password' (email and password, the default) or 'code' (a one-time code sent by email, for a
   * login project whose accounts have no password). Unset or anything else is 'password', so it can never break a build.
   */
  get signInMethod(): 'code' | 'password' {
    return process.env.NEXT_PUBLIC_SIGN_IN_METHOD === 'code' ? 'code' : 'password';
  },
  get authUrl() {
    return required('NEXT_PUBLIC_SUPABASE_AUTH_URL', process.env.NEXT_PUBLIC_SUPABASE_AUTH_URL);
  },
  get authPublishableKey() {
    return required(
      'NEXT_PUBLIC_SUPABASE_AUTH_PUBLISHABLE_KEY',
      process.env.NEXT_PUBLIC_SUPABASE_AUTH_PUBLISHABLE_KEY,
    );
  },
};

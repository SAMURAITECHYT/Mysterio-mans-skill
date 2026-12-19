# Running ContentSkills as a service

For developers who want to host ContentSkills for other people, or ship it under their own name.

To make videos on your own computer you need none of this: no Supabase, no Redis, no Docker, no account. See
[README.md](../README.md).

## The two ways it runs

Both run the same code. What changes is what sits under it.

| | On your own computer | As a service |
| --- | --- | --- |
| Started with | `npm start` | `npm run dev` on your computer; your own hosting in production |
| Who uses it | One person, no sign-in | Many people, each with an account |
| Sign-in | None: the web app is the user | Supabase Auth, email and password |
| An agent connects with | Nothing: no key on this computer | A sign-in in the browser (OAuth), or an API key |
| Database | Postgres inside the process (PGlite, kept in `.data/`) | Supabase Postgres |
| Files | A folder (`.data/storage`) | Supabase Storage |
| Job queue | In memory | Redis (BullMQ) |
| Making the video | In the same process | Render workers, one job per container |
| You install | Node, FFmpeg, uv | The same, plus Docker and the Supabase CLI |

## Try the service on your computer

You do not create anything at supabase.com for this. Setup starts a Supabase of your own in Docker and fills in every
key.

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it. Install the
   [Supabase CLI](https://supabase.com/docs/guides/cli) (macOS: `brew install supabase/tap/supabase`).
2. Set it up, once:

   ```sh
   npm run setup -- --stack
   ```

   It checks the tools, starts the local Supabase (the first time downloads about 2 GB), writes `.env` from
   [env.example](../env.example) with the keys that Supabase prints and two secrets of its own, sets up the video
   pipeline, and uploads the library's preview clips. It is safe to run again: what you set yourself in `.env` is left
   alone.
3. Start everything:

   ```sh
   npm run dev
   ```

   It starts Supabase if it is down and Redis (your own `redis-server` if you have one, otherwise a small Docker
   container), then the API on 4000, the MCP server on 4100, the preview on 4200, the web app on 3000 and one render
   worker.
4. Open `http://localhost:3000` and create an account. Connect an agent to `http://localhost:4100/mcp`: it opens the
   browser for you to sign in and allow it.
5. Check the whole product end to end, as a new user would use it:

   ```sh
   npm run smoke -- --stack
   ```

`npm run db:stop` stops the local Supabase. `npm run db:reset` empties its database and applies the migrations again.

## What is running

| Service | Package | What it does | Port |
| --- | --- | --- | --- |
| Web app | `packages/web` | Where people review, approve and manage their videos (Next.js) | 3000 |
| API | `packages/api` | Everything the web app and the MCP server ask for goes through it | 4000 |
| MCP server | `packages/mcp-server` | What a person's agent connects to; calls the API as that person | 4100 |
| Preview | `packages/preview` | Plays a storyboard live. On an address of its own, because it runs pieces that users' agents wrote | 4200 |
| Render worker | `packages/worker-render` | Takes jobs from the queue and runs the pipeline that makes the video | none |

Outside them: a Supabase project (accounts, Postgres, file storage) and a Redis (the queue).

## Putting it in production

The repository carries a Dockerfile for the render worker and nothing specific to any host: you choose where the four
Node services run. This is what they need.

### 1. Supabase

One project is enough. Sign-in and data are configured separately (`SUPABASE_AUTH_*` and `SUPABASE_DB_*`), so they can
be two projects: for example one shared sign-in for several products.

- **Tables and buckets.** Apply the migrations in `supabase/migrations/`:

  ```sh
  supabase link --project-ref <your project>
  supabase db push
  ```

  They create the tables and two storage buckets: `media` (private: what users upload and what jobs make) and
  `library` (public: the built-in library's preview clips and sounds). Every table has row level security on with no
  policies, so nothing reaches them through Supabase's public API: only the API, the preview and the workers do, over
  their own database connection.
- **Upload size.** A hosted Supabase project refuses any file over 50 MB until you raise its own limit, whatever the
  bucket allows: in the dashboard, Storage → Settings → "Global file size limit", set it to 2 GB to match the `media`
  bucket (this needs a paid plan; the free plan stops at 50 MB). Until then a longer take cannot be uploaded and a
  job fails when it saves a cut or a finished video over 50 MB.
- **Sign-in.** Turn on email sign-up, and set the site URL to your web app's address.
- **Agents signing in.** Turn on Supabase Auth's OAuth 2.1 server, with dynamic client registration allowed and the
  authorization path `/oauth/consent` (a page of the web app). `[auth.oauth_server]` in `supabase/config.toml` shows
  the three settings as the local stack has them.

### 2. Redis

Any Redis that BullMQ can use. Give its address as `REDIS_URL` to the API and to every worker. If it serves `rediss://`
with a self-signed certificate (Heroku Key-Value Store does), also set `REDIS_TLS_REJECT_UNAUTHORIZED=false` on both:
the connection stays encrypted, but the server's certificate is not verified.

### 3. Addresses and remote access

Give each service an HTTPS address of its own: the web app, the API, the MCP server and the preview. The preview must
not share the web app's address (it shows code written by users' agents, and a separate address keeps that code away
from the signed-in session).

For `npm start`, leave `WEB_PUBLIC_URL`, `API_PUBLIC_URL`, `MCP_PUBLIC_URL`, `PREVIEW_PUBLIC_URL` and
`CONTENTSKILLS_ALLOWED_HOSTS` unset for the stock local mode. If you expose the local launcher, set the public URL
origins and use hostname-only `CONTENTSKILLS_ALLOWED_HOSTS` entries (comma-separated; no scheme, port, path, query or
fragment; bracket IPv6 literals). Empty public URL values fall back to the loopback defaults. A public `WEB_PUBLIC_URL`
requires public API and preview origins too, because the browser must not be handed localhost addresses; the MCP public
origin may remain unset when agents stay on the same computer. Public URL hostnames are included in the allowed-host set
automatically, so omitting `CONTENTSKILLS_ALLOWED_HOSTS` does not disable the configured public URLs.

Every address but this computer's own must use `https:`. The access page sends the install's token to
`API_PUBLIC_URL`, so over plain http it crosses the network in clear text, and anyone on the way can read it or rewrite
the page that asks for it. A home or office network is no exception: `http://192.168.1.20`, `http://nas`,
`http://box.local` and `http://a.internal` are refused like a public name, with a message that says why. Plain `http:`
needs no opt-in only for loopback addresses (`localhost`, `127.0.0.0/8`, `[::1]`) and names under `.localhost`. If
another layer already encrypts the traffic (a tailnet, a VPN, a TLS proxy you run in front), set
`CONTENTSKILLS_ALLOW_INSECURE_HTTP=true` and the launcher accepts an `http:` address for any name.

`PREVIEW_PUBLIC_URL` must be a different origin from `WEB_PUBLIC_URL`. The preview runs the video's own JavaScript,
and the web app keeps the installation bearer in this browser's session storage; on one origin the first could read
the second. The launcher refuses that pairing rather than documenting it.

When remote access is enabled, protected application mode applies to loopback and non-loopback requests:

- API and MCP requests require a valid bearer in the `Authorization` header even when the request uses a loopback host. The
  API checks it before it answers anything, `/health` and `/openapi.json` included. The intentional unauthenticated
  exceptions are CORS preflight, the agent server's `/health`, and signed storage links. A public request cannot regain
  tokenless access by forging a loopback `Host` through a proxy;
- after 300 wrong tokens in a minute from one address, the API and the agent server answer `429` to that address until
  the minute is over, and look no more API keys up for it. Right tokens are never counted, and this install's own two
  tokens are still let in over the limit: behind a proxy every caller has the proxy's address, so a stranger's guessing
  must not lock the owner out. An API key sent through that address waits out the minute;
- the agent server names no sign-in service: there is none. A request without a right token gets a `401` that says a
  token is needed, and the OAuth pages (`/.well-known/oauth-protected-resource`) are not served;
- `CONTENTSKILLS_AGENT` (notes sent straight to your own agent, `docs/GUIDE.md`) starts nothing: it is for a person at
  their own computer. The start-up lines say so, the buttons copy the request to paste as on the hosted service, and
  `POST /local/agent/requests` answers `409`;
- the web app does not receive the local install token in remote mode. It shows `/access`, validates the operator-provided
  bearer against `/v1/me`, and keeps it in tab-scoped `sessionStorage` only. It is never in a cookie, query string or
  `NEXT_PUBLIC_*` remote build variable. The bearer is the person's `userToken` from `.data/local.json`; `/access`
  refuses the agent token in `.data/mcp.json` (it cannot approve a storyboard or make API keys). Agents connect to a
  protected remote install with an API key made on the Connect and settings page:
  `claude mcp add --transport http contentskills <MCP_PUBLIC_URL>/mcp --header "Authorization: Bearer <API key>"`.
  This mode has no browser OAuth sign-in for agents;
- signed project preview links are a separate credential: preview verifies HMAC and expiry, while signed storage links also
  bind the requested method. Tampering or expiry is rejected. The preview is still a separate origin and its public static
  files do not grant project access;
- the preview's public static files are the open-source library and player, and nothing of the person's. While a job
  runs, the worker writes their own theme's folder and their own music into those same folders; on a public address the
  preview serves those only to a browser holding a preview cookie it signed, never as public or cacheable files. A
  stranger gets `404`, however the address is spelled;
- over `https:` the web app and the preview may be any two names. Over plain `http:` (loopback, `.localhost`, or
  `CONTENTSKILLS_ALLOW_INSECURE_HTTP=true`) give them the same host name on two ports: the preview plays in a frame of
  the web app, and a browser keeps its cookie from a frame of another site unless the address is `https:`. With two
  names over `http:` the editor says "The preview could not be opened";
- API CORS allows the configured public web origin and both loopback web origins (`localhost` and `127.0.0.1`) so local
  diagnostics remain usable. CORS is not authentication; opening the local web URL does not bypass remote authentication;

This is application-level bearer/signed-link protection, not a substitute for an authenticated reverse proxy. Put HTTPS
and an authenticated reverse proxy in front of any internet- or network-facing deployment, restrict network reachability,
and never treat `Host`, `Origin` or an `X-Forwarded-*` value as identity. `TRUST_PROXY=true` is only for a proxy that
sets `X-Forwarded-For` itself.

With a public address set, `npm start` builds the web app at every start (a few seconds) and serves the built app. It
never puts Next's development server there: asked by a name it answers to, that server restarts, traces source files and
opens files in an editor on the computer it runs on, for anyone, token or no token. If the build fails, the start stops
and nothing is put on the address. The start also stops when `userToken` or `agentToken` in `.data/local.json` is
shorter than 32 characters, or when the two are the same.

The local API has no limit on requests with a right token (the page asks for updates twice a second while a job runs).
If more than one person uses the install, put a limit per person or address in the proxy in front.

### 4. Settings

[env.example](../env.example) explains every setting. Locally one `.env` at the repository root feeds every service.
In production set them in each service's environment: `npm run start` for the API, the MCP server and the preview does
not read `.env` (the web app does, when the file is there).

| Service | Must have | Also reads |
| --- | --- | --- |
| Local launcher (`npm start`) | none; generated local identity and `.data/` are defaults | `WEB_PORT`, `API_PORT`, `MCP_PORT`, `PREVIEW_PORT`, `WEB_PUBLIC_URL`, `API_PUBLIC_URL`, `MCP_PUBLIC_URL`, `PREVIEW_PUBLIC_URL`, `CONTENTSKILLS_ALLOWED_HOSTS`, `CONTENTSKILLS_ALLOW_INSECURE_HTTP`, `CONTENTSKILLS_DATA`, `PIPELINE_DIR`, `LOG_LEVEL`, `JOB_TIMEOUT_MINUTES`, `JOB_TIMINGS` |
| API | `SUPABASE_AUTH_URL`, `SUPABASE_DB_POSTGRES_URL`, `SUPABASE_DB_URL`, `SUPABASE_DB_SECRET_KEY` | `SUPABASE_AUTH_JWT_SECRET`, `REDIS_URL`, `REDIS_TLS_REJECT_UNAUTHORIZED`, `WEB_URL`, `PREVIEW_URL`, `PREVIEW_SECRET`, `SECRETS_KEY`, `LIBRARY_ASSETS_URL`, `ALLOW_CUSTOM_CODE`, `ALLOW_THEME_PYTHON`, `API_PORT`, `API_HOST`, `TRUST_PROXY`, `LOG_LEVEL`, `NODE_ENV` |
| MCP server | `SUPABASE_AUTH_URL` | `SUPABASE_AUTH_JWT_SECRET`, `API_URL`, `MCP_URL`, `WEB_URL`, `MCP_PORT`, `MCP_HOST`, `LOG_LEVEL`, `NODE_ENV` |
| Preview | `SUPABASE_DB_POSTGRES_URL`, `SUPABASE_DB_URL`, `SUPABASE_DB_SECRET_KEY`, `PREVIEW_SECRET` | `PIPELINE_DIR`, `WEB_URL`, `PREVIEW_PORT`, `PREVIEW_HOST`, `LOG_LEVEL`, `NODE_ENV` |
| Render worker | `SUPABASE_DB_POSTGRES_URL`, `SUPABASE_DB_URL`, `SUPABASE_DB_SECRET_KEY` | `REDIS_URL`, `REDIS_TLS_REJECT_UNAUTHORIZED`, `SECRETS_KEY`, `JOB_TIMEOUT_MINUTES`, `PIPELINE_DIR`, `WORKER_CACHE_DIR`, `ALLOW_THEME_PYTHON`, `JOB_TIMINGS`, `POSTHOG_KEY`, `POSTHOG_HOST`, `LOG_LEVEL`, `NODE_ENV` |
| Web app, when it is built | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_PREVIEW_URL`, `NEXT_PUBLIC_SUPABASE_AUTH_URL`, `NEXT_PUBLIC_SUPABASE_AUTH_PUBLISHABLE_KEY` | `MCP_URL`, `MCP_CONNECTION_NAME`, `WEB_URL`, `WEB_PUBLIC_URL`, `NEXT_PUBLIC_SIGN_UP_URL`, `NEXT_PUBLIC_OLD_VIDEO_CREATOR_URL`, `NEXT_PUBLIC_SIGN_IN_METHOD`, `NEXT_PUBLIC_LOCAL_MODE`, `NEXT_PUBLIC_REMOTE_ACCESS` |

`env.example` is the complete setting reference, including defaults, local-only overrides and secret-handling notes. Values
with a `NEXT_PUBLIC_` prefix are browser-visible at build time: use only public origins and publishable keys there. Never
copy `SUPABASE_DB_SECRET_KEY`, `SUPABASE_DB_POSTGRES_URL`, `SECRETS_KEY`, `PREVIEW_SECRET`, or a local bearer into the web
service environment or a checked-in file.

- `WEB_URL`, `API_URL`, `MCP_URL` and `PREVIEW_URL` are the public addresses from step 3. The defaults are the
  localhost ones.
- `PREVIEW_SECRET` (any long random string) is shared by the API and the preview. `SECRETS_KEY` (32 random bytes,
  base64) is shared by the API and the workers: it seals the keys users store, such as their ElevenLabs key. Losing it
  loses those keys.
- `POSTHOG_KEY` is for a service that wants to know whether its users get to a video. Set it on the workers to the
  project key of your own PostHog project, and they send `video/created` when a project's first video is made and
  `video/failed` when making it did not work. Each carries the user's id, the project's id and whether it was a draft,
  and nothing the user wrote or made. `POSTHOG_HOST` is only for a project outside PostHog's US cloud. Left empty, which
  is the default, nothing is sent anywhere; `npm start` never sends anything. If you set it, say so in your privacy policy.
- `TRUST_PROXY=true` only when the API sits behind a proxy that sets `X-Forwarded-For`.
- Set `NEXT_PUBLIC_SIGN_UP_URL` only when sign-in uses a login project that belongs to another product, where accounts
  have to be created through that product's own sign-up: "Create an account" on the sign-in page then links to that
  address. Left empty, people create their account on the sign-in page. When it is on `my.blotato.com`, the accounts are
  Blotato's, so the sidebar's link to Blotato opens its app; everywhere else it opens www.blotato.com.
- Set `NEXT_PUBLIC_OLD_VIDEO_CREATOR_URL` only when this service replaces an older video creator people still need: the
  sidebar then links to it as "Old Video Creator". Left empty, there is no link.
- Set `NEXT_PUBLIC_SIGN_IN_METHOD=code` only when that login project signs people in with a code sent by email, so its
  accounts have no password: the sign-in page then asks for the email, emails a 6-digit code and never creates an
  account. The login project's email template for sign-in ("Magic link or OTP" in Supabase) must send the code,
  `{{ .Token }}`, and its code length must be 6 (Supabase's default). Left unset, people sign in with email and password.
- Set `MCP_CONNECTION_NAME` to a name of your site's own, such as `videos-example` (letters, digits, `-` and `_`). It is
  the name the connect command on the settings page gives the connection. Left empty it is `contentskills`, which is
  also what this repository's agent files call the service on a person's own computer: an agent keeps one connection
  per name, so anyone who runs your command inside a checkout would lose the local one there.
- The web app reads `MCP_URL` and `MCP_CONNECTION_NAME` when the settings page is opened, not when it is built, so set
  them where the web app runs (on Vercel, the project's environment variables, which may be Secrets). If `MCP_URL` is
  not an `http(s)` address, the settings page says so instead of showing a connect command; a value that could not
  name a connection stops the page with a message saying why.
- Never set `NEXT_PUBLIC_LOCAL_TOKEN`. It belongs to the one-computer mode, where there are no accounts, and `npm start`
  sets it there itself together with `NEXT_PUBLIC_LOCAL_MODE=true`. A web app built or started with the token and
  without `NEXT_PUBLIC_LOCAL_MODE=true` stops with `NEXT_PUBLIC_LOCAL_TOKEN is only allowed with
  NEXT_PUBLIC_LOCAL_MODE=true; remove it from this build.`: remove the variable from that environment (a hosting
  dashboard, a CI secret, the root `.env`). It used to switch the one-computer mode on by itself; now the mode is its own
  setting, so a token left over in an environment cannot end up in a site that guards nothing. A one-computer build also
  stops when `WEB_PUBLIC_URL` names anything but this computer.
- Keep `SUPABASE_DB_SECRET_KEY` and `SUPABASE_DB_POSTGRES_URL` out of the web app and out of anything a browser loads.

### 5. Build and start the four Node services

```sh
npm ci
npm run build
npm run start -w @contentskills/api
npm run start -w @contentskills/mcp-server
npm run start -w @contentskills/preview
npm run start -w @contentskills/web
```

The web app reads its `NEXT_PUBLIC_…` settings while it is built, so set them before `npm run build`. `MCP_URL` and
`MCP_CONNECTION_NAME` are read while it runs.

The preview serves the draft player and the library from a copy of this repository's `library/`, `pipeline/` and
`gallery/` folders. Make that copy where the preview runs with `npm run pipeline:sync` (it writes `.pipeline/`), or
point `PIPELINE_DIR` at one.

### 6. The render workers

```sh
docker buildx build -f packages/worker-render/Dockerfile -t contentskills-worker-render .
docker run --env-file worker.env \
  --security-opt seccomp=packages/worker-render/seccomp/chrome.json -e CHROME_SANDBOX=1 \
  contentskills-worker-render
```

The image holds the worker and a set-up copy of the pipeline: FFmpeg, its Python environments, the voice and a headless
Chrome. A worker takes one job at a time; add containers to make more videos at once.
To offer offline multilingual Kokoro voices (`en-GB`, `pt-BR`, `es-ES`, `es-MX`, `fr-FR`, `it-IT`) on a hosted service,
build the worker image with the two `kokoro-v1.0` voice files installed (`kokoro-v1.0.onnx` and `voices-v1.0.bin`, e.g.
via `npm run setup -- --multilingual`), since hosted users cannot run setup commands themselves.

The workers run code that users' agents wrote (a piece is JavaScript, a transition is GLSL) and open web pages. Three
things keep that contained:

- **Chrome's own sandbox**, which needs both the seccomp profile and `CHROME_SANDBOX=1` shown above. Without both, the
  image runs Chrome without its sandbox.
- **A filtering proxy inside the worker.** The browser's traffic goes through it and reaches public addresses on ports
  80 and 443 only.
- **Your network.** Give the workers no route to private addresses all the same: the proxy covers the browser, not a
  process that has escaped it.

Two switches decide what users' agents may send:

- `ALLOW_CUSTOM_CODE=false` turns off pieces and shaders written by users' agents.
- `ALLOW_THEME_PYTHON=true` lets a user's own theme carry Python effects and caption styles. These run inside the
  pipeline's own process, not in the browser: turn it on only when every job runs in a container of its own.

### 7. The library's previews

```sh
npm run library:upload
```

It fills the public `library` bucket with the preview clips and sounds the Library page plays. Set
`LIBRARY_ASSETS_URL` to that bucket's public address (`<your Supabase URL>/storage/v1/object/public/library`). Run it
again after the library changes.

### 8. Check it

Create an account in the web app, connect an agent to your MCP address, and make one video from start to finish.
`npm run smoke -- --stack` does this by itself against the stack on your own computer; it creates a new account, so
keep it for a stack you can throw away.

## Making it your own

There is no single "brand" setting. The name and the look live in a few files:

| To change | Edit |
| --- | --- |
| The name in the sidebar and on the sign-in page | `packages/web/src/components/shell.tsx`, `packages/web/src/app/login/login-form.tsx` |
| The browser tab's title | `packages/web/src/app/layout.tsx` |
| Colours, the gradient, corner sizes | The `--cs-…` values in `packages/web/src/app/globals.css` and the Mantine theme in `packages/web/src/app/theme.ts` |
| Fonts | The files in `packages/web/public/fonts/`, declared at the top of `globals.css` and named in `theme.ts` |
| What an agent is told this product is | `INSTRUCTIONS` in `packages/mcp-server/src/mcp.ts`, `resource_name` in `packages/mcp-server/src/server.ts` |
| The requests the web app copies for an agent to paste | `packages/web/src/app/(app)/projects/[name]/agent-request.ts` |
| The themes every user gets | `library/themes/`: add one with `npm run theme:new`, or remove a folder, then `npm run library:build` |
| The playbooks agents follow | `skills/` |

- The tools an agent calls are named `contentskills_…`, and the playbooks in `skills/` call them by those names. Leave
  the names as they are unless you change both.
- The `post-scheduler` and `personal-brand-os` skills post through [Blotato](https://www.blotato.com), a separate
  service. Keep them, or remove their folders from `skills/`.
- Each user can also have themes of their own (colours, fonts, pieces) without touching this repository: the
  **Library** page, or their agent.

## What is not here

- **Billing, plans and usage limits by plan.** Every user gets the same fixed limits (for example 500 videos, 50 themes
  of their own). Charging for it is yours to add.
- **An admin screen.** Users and data are managed in Supabase.
- **Sending email.** Sign-up and password emails are Supabase Auth's: set its mail server and templates there.
- **Files for a particular host.** Only the render worker has a Dockerfile.

## Licence

MIT, see [LICENSE](../LICENSE): you may run it, change it and sell it. Fonts, models and other third-party files keep
their own licences, listed in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

How the code is organised, the rules it follows and how to test it: [CONTRIBUTING.md](../CONTRIBUTING.md) and
[AGENTS.md](../AGENTS.md).

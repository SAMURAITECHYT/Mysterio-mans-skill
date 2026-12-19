import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC_PATHS = ['/login'];

const isPublicPath = (pathname: string, paths: string[]) => paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));

const LOCAL_MODE = process.env.NEXT_PUBLIC_LOCAL_MODE === 'true';
const REMOTE_ACCESS = process.env.NEXT_PUBLIC_REMOTE_ACCESS === 'true';

/** Keeps the auth cookie fresh and sends signed-out visitors to /login. */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // The access page is where a remotely reached install asks for its token. Anywhere else there is no token to ask
  // for (this computer needs none, the hosted service signs in), so the page is not shown: the front page is.
  if (!REMOTE_ACCESS && isPublicPath(pathname, ['/access'])) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    url.search = '';
    return NextResponse.redirect(url);
  }
  // On the user's own computer there is nobody to sign in: every page is theirs, and there is no login page.
  if (LOCAL_MODE) {
    if (isPublicPath(pathname, PUBLIC_PATHS)) {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      url.search = '';
      return NextResponse.redirect(url);
    }
    return NextResponse.next({ request });
  }
  // A remotely exposed local install uses its explicit access page and sessionStorage bearer, not hosted Supabase.
  // sessionStorage is intentionally invisible to this server-side proxy; Providers enforces it in the browser.
  if (REMOTE_ACCESS) {
    if (pathname === '/login' || pathname.startsWith('/login/')) {
      const url = request.nextUrl.clone();
      url.pathname = '/access';
      return NextResponse.redirect(url);
    }
    return NextResponse.next({ request });
  }
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_AUTH_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_AUTH_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookies) => {
          for (const { name, value } of cookies) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookies) response.cookies.set(name, value, options);
        },
      },
    },
  );

  // getClaims verifies the token (locally when the project uses asymmetric keys).
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const isPublic = isPublicPath(pathname, PUBLIC_PATHS);

  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    // Keep the query too: the OAuth consent page needs its authorization_id back.
    const back = `${pathname}${request.nextUrl.search}`;
    url.pathname = '/login';
    url.search = back === '/' ? '' : `?next=${encodeURIComponent(back)}`;
    return NextResponse.redirect(url);
  }
  if (signedIn && isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};

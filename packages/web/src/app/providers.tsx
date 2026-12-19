'use client';

import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { AccessForm } from '@/app/access/access-form';
import { ApiError, readRemoteAccessToken } from '@/lib/api';
import { env } from '@/lib/env';
import { theme } from './theme';

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // A 4xx will not fix itself; only retry what might.
            retry: (count, error) =>
              count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
          },
        },
      }),
  );
  const [remoteUnlocked, setRemoteUnlocked] = useState(!env.remoteAccess);

  useEffect(() => {
    if (!env.remoteAccess) return;
    const sync = () => setRemoteUnlocked(Boolean(readRemoteAccessToken()));
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', sync);
    };
  }, []);

  const content = env.remoteAccess && !remoteUnlocked ? (
    <Suspense fallback={<div>Unlocking ContentSkills…</div>}>
      <AccessForm onUnlocked={() => setRemoteUnlocked(true)} />
    </Suspense>
  ) : children;
  return (
    <MantineProvider theme={theme} forceColorScheme="light">
      <Notifications position="top-right" />
      <QueryClientProvider client={queryClient}>{content}</QueryClientProvider>
    </MantineProvider>
  );
}

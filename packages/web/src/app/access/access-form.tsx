'use client';

import { Alert, Button, Center, Paper, PasswordInput, Stack, Text, Title } from '@mantine/core';
import { remoteTokenKind, unlocksAccess } from '@/lib/api';
import { destinationAfterUnlock } from '@/lib/unlock';
import { useState, type FormEvent } from 'react';

/** Unlocks the operator's local public exposure without putting its token in a URL, cookie, or JavaScript bundle. */
export function AccessForm({ onUnlocked }: { onUnlocked?: () => void }) {
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token) {
      setError('Enter the access token for this ContentSkills install.');
      return;
    }
    setChecking(true);
    setError(null);
    const kind = await remoteTokenKind(token);
    if (!unlocksAccess(kind)) {
      setChecking(false);
      setError(
        kind === 'oauth' || kind === 'api_key'
          ? 'That is the agent\'s token (agentToken in .data/mcp.json). Enter the person\'s token: userToken in .data/local.json on the computer running ContentSkills.'
          : 'That access token is not valid for this ContentSkills install.',
      );
      return;
    }
    try {
      window.sessionStorage.setItem('contentskills_access_token', token);
    } catch {
      setChecking(false);
      setError('This browser could not keep the access token in session storage.');
      return;
    }
    // Back to where the person was: the page this form stood in for, or the one /access was sent with. When that is
    // the page already open, showing it is all there is to do.
    const destination = destinationAfterUnlock(window.location.href);
    onUnlocked?.();
    if (destination !== window.location.href) window.location.assign(destination);
  }

  return (
    <Center mih="100dvh" p="md">
      <Paper p="xl" w="100%" maw={440}>
        <form onSubmit={submit}>
          <Stack>
            <div>
              <Title order={2}>Unlock ContentSkills</Title>
              <Text c="dimmed" size="sm">
                This public address needs the person's install token: userToken in .data/local.json on the computer
                running ContentSkills. The agent token in .data/mcp.json is a different one and will not unlock this
                page.
              </Text>
            </div>
            {error && <Alert color="red">{error}</Alert>}
            <PasswordInput
              label="Access token"
              autoComplete="current-password"
              required
              value={token}
              onChange={(event) => setToken(event.currentTarget.value)}
            />
            <Button type="submit" fullWidth loading={checking}>Unlock</Button>
          </Stack>
        </form>
      </Paper>
    </Center>
  );
}

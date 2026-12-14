import { useEffect, useState } from 'react';
import { usePlayer } from './player-context.js';

export type UsernameCheckStatus =
  | 'idle'
  | 'invalid'
  | 'unchanged'
  | 'checking'
  | 'available'
  | 'taken';

export interface UsernameCheckState {
  status: UsernameCheckStatus;
  normalized: string;
  message: string;
}

/**
 * Debounced live @username availability check that ignores stale async responses.
 */
export function useUsernameAvailability(
  rawUsername: string,
  currentSavedUsername?: string
): UsernameCheckState {
  const { checkUsernameAvailability } = usePlayer();
  const [state, setState] = useState<UsernameCheckState>({
    status: 'idle',
    normalized: '',
    message: '',
  });

  useEffect(() => {
    const normalized = rawUsername
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 24);
    const savedNorm = currentSavedUsername?.trim().toLowerCase() ?? '';

    if (!normalized) {
      setState({ status: 'idle', normalized: '', message: '' });
      return;
    }

    if (normalized.length < 3) {
      setState({
        status: 'invalid',
        normalized,
        message: 'Must be at least 3 characters (letters, numbers, underscores).',
      });
      return;
    }

    if (savedNorm && normalized === savedNorm) {
      setState({
        status: 'unchanged',
        normalized,
        message: `@${normalized} is your current handle.`,
      });
      return;
    }

    let cancelled = false;
    setState({
      status: 'checking',
      normalized,
      message: `Checking @${normalized}...`,
    });

    const timer = window.setTimeout(() => {
      void checkUsernameAvailability(normalized)
        .then((res) => {
          if (cancelled) return;
          if (res.available) {
            setState({
              status: 'available',
              normalized: res.normalized,
              message: `@${res.normalized} is available`,
            });
          } else {
            setState({
              status: 'taken',
              normalized: res.normalized,
              message: res.reason || `@${res.normalized} is already taken.`,
            });
          }
        })
        .catch(() => {
          if (cancelled) return;
          setState({
            status: 'idle',
            normalized,
            message: 'Could not verify availability right now.',
          });
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [checkUsernameAvailability, currentSavedUsername, rawUsername]);

  return state;
}

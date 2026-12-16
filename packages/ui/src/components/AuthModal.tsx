import React, { useState } from 'react';
import { APP_CONFIG } from '@player/core';
import { AlertCircle, AtSign, CheckCircle2, Loader2, LogIn, UserPlus, X } from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { useUsernameAvailability } from '../use-username-check.js';
import sonexLogoUrl from '../assets/sonex-logo.png';

function GoogleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#34A853"
        d="M3.5 7.4l3.2 2.3C7.6 7.8 9.6 6.4 12 6.4c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.4z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.6c2.5 0 4.6-.8 6.1-2.3l-2.8-2.3c-.8.6-1.9 1-3.3 1-2.5 0-4.6-1.7-5.4-4l-3.2 2.5c1.6 3 4.8 5.1 8.6 5.1z"
      />
      <path
        fill="#4285F4"
        d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.1 2.4-2.2 3.1l2.8 2.3c1.6-1.5 3.1-3.9 3.1-7.7z"
      />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

export function AuthModal({
  allowDismiss = true,
  onClose,
}: {
  allowDismiss?: boolean;
  onClose: () => void;
}) {
  const {
    registerAccount,
    loginAccount,
    loginWithProvider,
    authLoading,
    authError,
  } = usePlayer();
  const [mode, setMode] = useState<'login' | 'register'>('register');

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const usernameCheck = useUsernameAvailability(mode === 'register' ? username : '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (
      mode === 'register' &&
      (usernameCheck.status === 'taken' ||
        usernameCheck.status === 'invalid' ||
        usernameCheck.status === 'checking')
    ) {
      setLocalError(usernameCheck.message || 'Please choose an available username.');
      return;
    }
    try {
      if (mode === 'register') {
        await registerAccount({ username, displayName, email, password });
      } else {
        await loginAccount({ identifier, password });
      }
      onClose();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Authentication failed.');
    }
  };

  const handleOAuth = async (provider: 'google' | 'apple') => {
    setLocalError(null);
    try {
      await loginWithProvider(provider);
      onClose();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Social login failed.');
    }
  };

  const errMsg = localError ?? authError;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        display: 'grid',
        placeItems: 'center',
        padding: 18,
        overflowY: 'auto',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          padding: 28,
          borderRadius: 22,
          background: 'rgba(11, 16, 29, 0.96)',
          backdropFilter: 'blur(36px)',
          WebkitBackdropFilter: 'blur(36px)',
          border: '1px solid rgba(255,255,255,0.12)',
          boxShadow: '0 32px 80px rgba(0,0,0,0.75)',
          position: 'relative',
        }}
      >
        {allowDismiss && (
          <button
            className="icon-btn"
            onClick={onClose}
            style={{ position: 'absolute', right: 14, top: 14 }}
            title="Close"
          >
            <X size={18} />
          </button>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 20 }}>
          <img
            src={sonexLogoUrl}
            alt={APP_CONFIG.name}
            style={{
              height: 36,
              width: 'auto',
              maxWidth: 190,
              objectFit: 'contain',
              objectPosition: 'left center',
              display: 'block',
            }}
            draggable={false}
          />
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Your music, playlists &amp; Jams synced everywhere
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
          <button
            type="button"
            disabled={authLoading}
            onClick={() => void handleOAuth('google')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              height: 42,
              borderRadius: 11,
              background: '#ffffff',
              color: '#111827',
              fontWeight: 600,
              fontSize: 14,
            }}
          >
            <GoogleIcon />
            Continue with Google
          </button>

          <button
            type="button"
            disabled={authLoading}
            onClick={() => void handleOAuth('apple')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              height: 42,
              borderRadius: 11,
              background: '#000000',
              color: '#ffffff',
              border: '1px solid rgba(255,255,255,0.2)',
              fontWeight: 600,
              fontSize: 14,
            }}
          >
            <AppleIcon />
            Continue with Apple
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            marginBottom: 16,
            color: 'var(--text-muted)',
            fontSize: 12,
          }}
        >
          <span style={{ flex: 1, height: 1, background: 'var(--border-hairline)' }} />
          <span>or use email</span>
          <span style={{ flex: 1, height: 1, background: 'var(--border-hairline)' }} />
        </div>

        <div className="segmented-control" style={{ width: '100%', marginBottom: 16 }}>
          <button
            type="button"
            className={`segmented-btn ${mode === 'register' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => {
              setLocalError(null);
              setMode('register');
            }}
          >
            <UserPlus size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Create Account
          </button>
          <button
            type="button"
            className={`segmented-btn ${mode === 'login' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => {
              setLocalError(null);
              setMode('login');
            }}
          >
            <LogIn size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Sign In
          </button>
        </div>

        {errMsg && <div className="error-banner">{errMsg}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {mode === 'register' ? (
            <>
              <input
                className="apple-input"
                placeholder="Display Name (e.g. Nimal Perera)"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
              <div>
                <div
                  className={`settings-input-wrap ${
                    usernameCheck.status === 'available'
                      ? 'is-available'
                      : usernameCheck.status === 'taken' || usernameCheck.status === 'invalid'
                        ? 'is-taken'
                        : ''
                  }`}
                  style={{ height: 42, borderRadius: 11 }}
                >
                  <AtSign size={15} color="var(--text-muted)" />
                  <input
                    placeholder="Username (e.g. nimal)"
                    value={username}
                    maxLength={24}
                    onChange={(e) =>
                      setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                    }
                    required
                  />
                  {usernameCheck.status === 'checking' && (
                    <Loader2 size={14} className="spin-icon" color="var(--text-muted)" />
                  )}
                  {usernameCheck.status === 'available' && (
                    <CheckCircle2 size={15} color="#34d399" />
                  )}
                  {(usernameCheck.status === 'taken' || usernameCheck.status === 'invalid') && (
                    <AlertCircle size={15} color="#f87171" />
                  )}
                </div>
                {usernameCheck.message && (
                  <div className={`username-check-msg ${usernameCheck.status}`}>
                    {usernameCheck.message}
                  </div>
                )}
              </div>
              <input
                className="apple-input"
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </>
          ) : (
            <input
              className="apple-input"
              placeholder="Username or Email"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
            />
          )}

          <input
            className="apple-input"
            type="password"
            placeholder="Password (min 6 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
          />

          <button
            className="primary-btn"
            type="submit"
            disabled={
              authLoading ||
              (mode === 'register' &&
                (usernameCheck.status === 'taken' ||
                  usernameCheck.status === 'invalid' ||
                  usernameCheck.status === 'checking'))
            }
            style={{ justifyContent: 'center', height: 42, marginTop: 6, borderRadius: 11 }}
          >
            {authLoading ? (
              <Loader2 size={17} />
            ) : mode === 'register' ? (
              'Create Account'
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        {allowDismiss && (
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '100%',
              marginTop: 12,
              padding: '8px 0',
              fontSize: 13,
              color: 'var(--text-secondary)',
            }}
          >
            Continue as Guest (Featured Music Only)
          </button>
        )}
      </div>
    </div>
  );
}

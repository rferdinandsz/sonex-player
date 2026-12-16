import { useCallback, useEffect, useState } from 'react';
import { APP_CONFIG } from '@player/core';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Disc3,
  Download,
  HardDrive,
  Headphones,
  Link2,
  LogIn,
  Mic2,
  Search,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import sonexLogoUrl from '../assets/sonex-logo.png';
import { WindowControls } from './WindowControls.js';

interface WelcomeGuideProps {
  isAuthenticated: boolean;
  onFinishAsGuest: () => void;
  onFinishWithAuth: () => void;
}

const STAGE_MOODS = [
  {
    id: 'midnight',
    label: 'Midnight',
    glow: 'radial-gradient(circle at 72% 38%, rgba(56, 189, 248, 0.22), transparent 56%), radial-gradient(circle at 24% 78%, rgba(99, 102, 241, 0.16), transparent 55%)',
    swatch: '#38bdf8',
  },
  {
    id: 'cosmos',
    label: 'Cosmos',
    glow: 'radial-gradient(circle at 70% 35%, rgba(168, 85, 247, 0.25), transparent 56%), radial-gradient(circle at 25% 75%, rgba(56, 189, 248, 0.16), transparent 55%)',
    swatch: '#a855f7',
  },
  {
    id: 'afterhours',
    label: 'Afterhours',
    glow: 'radial-gradient(circle at 72% 36%, rgba(236, 72, 153, 0.24), transparent 56%), radial-gradient(circle at 24% 76%, rgba(99, 102, 241, 0.18), transparent 55%)',
    swatch: '#ec4899',
  },
  {
    id: 'velvet',
    label: 'Velvet',
    glow: 'radial-gradient(circle at 72% 38%, rgba(232, 154, 103, 0.24), transparent 56%), radial-gradient(circle at 24% 76%, rgba(220, 38, 38, 0.16), transparent 55%)',
    swatch: '#e89a67',
  },
] as const;

const SOURCE_ROWS = [
  {
    id: 'ytmusic',
    name: 'YouTube Music',
    tag: 'Catalog & Sync',
    detail: 'Connect your account to mirror Liked Songs, playlists, and personalized home mixes.',
    color: '#ef4444',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    tag: 'URLs & Library',
    detail: 'Search Spotify directly or paste any track, album, or playlist URL for instant playback.',
    color: '#22c55e',
  },
  {
    id: 'soundcloud',
    name: 'SoundCloud',
    tag: 'Tracks & Remixes',
    detail: 'Stream independent releases, DJ sets, and SoundCloud playlists natively.',
    color: '#f97316',
  },
  {
    id: 'local',
    name: 'Offline MP3 & Local',
    tag: 'Zero Auto-Cache',
    detail: 'Only downloads when you click Download — plus full FLAC/MP3 folder scan & tag editor.',
    color: '#38bdf8',
  },
] as const;

const FX_MODES = ['Normal', 'Slowed + Reverb', '8D Audio', 'Bass Boost'] as const;

const EQ_PREVIEW_BARS = [42, 64, 54, 38, 48, 72, 82, 66, 76, 58];

const STEP_COPY = [
  {
    index: '01 / 04',
    kicker: 'Introducing SoneX',
    title: 'Precision-crafted music streaming.',
    body: 'All of YouTube Music, Spotify, SoundCloud, and your offline files unified into a calm, responsive desktop studio.',
    cta: 'Explore Features',
  },
  {
    index: '02 / 04',
    kicker: 'Unified Discovery',
    title: 'Every catalog. One search bar.',
    body: 'Press Ctrl+K to jump straight to any song, paste playlist links from other platforms, or save tagged MP3 files strictly on demand.',
    cta: 'Continue',
  },
  {
    index: '03 / 04',
    kicker: 'Audio & Atmosphere',
    title: 'Studio sound. Living backdrop.',
    body: 'Fine-tune with a 10-band graphic EQ and spatial FX while album artwork dynamically shifts SoneX’s lighting around every track.',
    cta: 'Continue',
  },
  {
    index: '04 / 04',
    kicker: 'Identity & Social',
    title: 'Your private space, ready to play.',
    body: 'Reserve your unique @handle, join live synchronized Jams, and climb weekly leaderboards with your library secured to your account.',
    cta: 'Get Started',
  },
] as const;

export function WelcomeGuide({
  isAuthenticated,
  onFinishAsGuest,
  onFinishWithAuth,
}: WelcomeGuideProps) {
  const [step, setStep] = useState(0);
  const [closing, setClosing] = useState(false);
  const [selectedSource, setSelectedSource] = useState<string>('ytmusic');
  const [previewFx, setPreviewFx] = useState<string>('Slowed + Reverb');
  const [previewMoodIdx, setPreviewMoodIdx] = useState<number>(0);

  const activeMood = STAGE_MOODS[previewMoodIdx] ?? STAGE_MOODS[0];
  const activeCopy = STEP_COPY[step];
  const activeSourceObj =
    SOURCE_ROWS.find((s) => s.id === selectedSource) ?? SOURCE_ROWS[0];

  const finishWith = useCallback(
    (action: 'guest' | 'auth') => {
      if (closing) return;
      setClosing(true);
      window.setTimeout(() => {
        if (action === 'auth') onFinishWithAuth();
        else onFinishAsGuest();
      }, 280);
    },
    [closing, onFinishAsGuest, onFinishWithAuth]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setStep((s) => Math.min(STEP_COPY.length - 1, s + 1));
      } else if (e.key === 'ArrowLeft') {
        setStep((s) => Math.max(0, s - 1));
      } else if (e.key === 'Escape') {
        finishWith('guest');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finishWith]);

  return (
    <div
      className={`welcome-overlay ${closing ? 'closing' : ''}`}
      style={{ backgroundImage: activeMood.glow }}
      role="dialog"
      aria-modal="true"
      aria-label={`Welcome to ${APP_CONFIG.name}`}
    >
      {/* Clean Frameless Header */}
      <header className="welcome-topbar">
        <div className="welcome-brand-line">
          {step > 0 && (
            <img src={sonexLogoUrl} alt={APP_CONFIG.name} className="welcome-nav-logo" />
          )}
          <span className={`welcome-netchx-tag ${step === 0 ? 'standalone' : ''}`}>
            Powered by NetchX
          </span>
        </div>

        <div className="welcome-topbar-right">
          {step < STEP_COPY.length - 1 && (
            <button
              type="button"
              className="welcome-skip-link"
              onClick={() => finishWith('guest')}
            >
              Skip
            </button>
          )}
          <WindowControls />
        </div>
      </header>

      {step === 0 ? (
        /* Step 1: Clean, Sleek Flagship Hero Page with Large SoneX Logo */
        <section key="welcome-hero-page" className="welcome-landing">
          <div className="welcome-landing-glow" aria-hidden="true" />

          <img
            src={sonexLogoUrl}
            alt={APP_CONFIG.name}
            className="welcome-hero-logo"
          />

          <h1 className="welcome-landing-title">
            Music streaming, refined to perfection.
          </h1>

          <p className="welcome-landing-subtitle">
            YouTube Music, Spotify, SoundCloud, and your offline collection — unified inside one
            calm, high-craft studio.
          </p>

          <div className="welcome-landing-actions">
            <button
              type="button"
              className="welcome-btn-primary welcome-landing-cta"
              onClick={() => setStep(1)}
            >
              <span>Get Started</span>
              <ArrowRight size={16} />
            </button>

            <button
              type="button"
              className="welcome-btn-ghost"
              onClick={() => finishWith(isAuthenticated ? 'guest' : 'auth')}
            >
              <span>{isAuthenticated ? 'Enter App' : 'Sign In'}</span>
            </button>
          </div>

          <div className="welcome-progress-track centered" role="tablist" aria-label="Onboarding steps">
            {STEP_COPY.map((s, idx) => (
              <button
                key={s.index}
                type="button"
                role="tab"
                aria-selected={idx === step}
                aria-label={s.kicker}
                className={`welcome-progress-seg ${idx === step ? 'active' : idx < step ? 'done' : ''}`}
                onClick={() => setStep(idx)}
              />
            ))}
          </div>
        </section>
      ) : (
        /* Steps 2–4: Two-Column Editorial Guide */
        <div className="welcome-editorial-stage">
        {/* Left: Editorial Copy & Navigation */}
        <section className="welcome-copy-col">
          <div key={`copy-${step}`} className="welcome-copy-anim">
            <div className="welcome-index-line">
              <span className="welcome-index-num">{activeCopy.index}</span>
              <span className="welcome-index-sep" />
              <span className="welcome-index-kicker">{activeCopy.kicker}</span>
            </div>

            <h1 className="welcome-display-title">{activeCopy.title}</h1>
            <p className="welcome-body-copy">{activeCopy.body}</p>

            {step === 1 && (
              <div className="welcome-spec-list">
                <div className="welcome-spec-row">
                  <Search size={15} color="#38bdf8" />
                  <span>Instant global search via <kbd>Ctrl</kbd> <kbd>K</kbd></span>
                </div>
                <div className="welcome-spec-row">
                  <Link2 size={15} color="#a78bfa" />
                  <span>Paste external playlist or album links directly</span>
                </div>
                <div className="welcome-spec-row">
                  <Download size={15} color="#34d399" />
                  <span>Zero background auto-caching — download only what you pick</span>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="welcome-spec-list">
                <div className="welcome-spec-row">
                  <Mic2 size={15} color="#38bdf8" />
                  <span>Time-synced lyrics with live translation &amp; Romanization</span>
                </div>
                <div className="welcome-spec-row">
                  <Disc3 size={15} color="#a78bfa" />
                  <span>Adaptive backgrounds tinted dynamically to each album cover</span>
                </div>
                <div className="welcome-spec-row">
                  <HardDrive size={15} color="#34d399" />
                  <span>Mini-player mode &amp; Wi-Fi Phone Remote built in</span>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="welcome-spec-list">
                <div className="welcome-spec-row">
                  <Headphones size={15} color="#38bdf8" />
                  <span>Host synchronized listening rooms with friends via room code</span>
                </div>
                <div className="welcome-spec-row">
                  <Trophy size={15} color="#f59e0b" />
                  <span>Compete on Weekly Leaderboards &amp; view SoneX Wrapped</span>
                </div>
                <div className="welcome-spec-row">
                  <ShieldCheck size={15} color="#34d399" />
                  <span>
                    {isAuthenticated
                      ? 'Signed in — cloud sync & preferences active'
                      : 'Sign in with Google, Apple, or Email — or preview Guest Mode'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Primary Action Controls */}
          <div className="welcome-actions-block">
            {step < STEP_COPY.length - 1 ? (
              <div className="welcome-action-row">
                <button
                  type="button"
                  className="welcome-btn-primary"
                  onClick={() => setStep((s) => Math.min(STEP_COPY.length - 1, s + 1))}
                >
                  <span>{activeCopy.cta}</span>
                  <ArrowRight size={15} />
                </button>
                {step > 0 && (
                  <button
                    type="button"
                    className="welcome-btn-ghost"
                    onClick={() => setStep((s) => Math.max(0, s - 1))}
                  >
                    <ArrowLeft size={14} />
                    <span>Back</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="welcome-action-row">
                {isAuthenticated ? (
                  <button
                    type="button"
                    className="welcome-btn-primary"
                    onClick={() => finishWith('guest')}
                  >
                    <span>Launch SoneX</span>
                    <ArrowRight size={15} />
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="welcome-btn-primary"
                      onClick={() => finishWith('auth')}
                    >
                      <LogIn size={15} />
                      <span>Sign In or Create Account</span>
                    </button>
                    <button
                      type="button"
                      className="welcome-btn-ghost"
                      onClick={() => finishWith('guest')}
                    >
                      <span>Explore as Guest</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="welcome-btn-icon"
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                  title="Back"
                  aria-label="Previous step"
                >
                  <ArrowLeft size={15} />
                </button>
              </div>
            )}

            {/* Slim Hairline Step Segments */}
            <div className="welcome-progress-track" role="tablist" aria-label="Onboarding steps">
              {STEP_COPY.map((s, idx) => (
                <button
                  key={s.index}
                  type="button"
                  role="tab"
                  aria-selected={idx === step}
                  aria-label={s.kicker}
                  className={`welcome-progress-seg ${idx === step ? 'active' : idx < step ? 'done' : ''}`}
                  onClick={() => setStep(idx)}
                />
              ))}
            </div>
          </div>
        </section>

        {/* Right: Authentic Product UI Showcase */}
        <section className="welcome-showcase-col" aria-hidden="false">
          <div key={`stage-${step}`} className="welcome-showcase-canvas">
            {step === 1 && (
              <div className="welcome-mock-sources">
                <div className="welcome-mock-searchbar">
                  <Search size={14} color="rgba(255,255,255,0.45)" />
                  <span>Search songs, artists, or paste URL…</span>
                  <kbd>Ctrl+K</kbd>
                </div>

                <div className="welcome-source-list">
                  {SOURCE_ROWS.map((src) => {
                    const active = src.id === selectedSource;
                    return (
                      <button
                        key={src.id}
                        type="button"
                        className={`welcome-source-row ${active ? 'active' : ''}`}
                        onClick={() => setSelectedSource(src.id)}
                      >
                        <span
                          className="welcome-source-dot"
                          style={{ background: src.color }}
                        />
                        <div className="welcome-source-main">
                          <div className="welcome-source-name">{src.name}</div>
                          <div className="welcome-source-tag">{src.tag}</div>
                        </div>
                        <ArrowRight size={13} className="welcome-source-arrow" />
                      </button>
                    );
                  })}
                </div>

                <div className="welcome-source-caption">
                  <strong>{activeSourceObj.name}:</strong> {activeSourceObj.detail}
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="welcome-mock-studio">
                <div className="welcome-studio-section">
                  <div className="welcome-studio-label">Try Stage Atmosphere</div>
                  <div className="welcome-mood-row">
                    {STAGE_MOODS.map((m, idx) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`welcome-mood-btn ${idx === previewMoodIdx ? 'active' : ''}`}
                        onClick={() => setPreviewMoodIdx(idx)}
                      >
                        <span
                          className="welcome-mood-swatch"
                          style={{ background: m.swatch }}
                        />
                        <span>{m.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="welcome-studio-section">
                  <div className="welcome-studio-label">10-Band EQ &amp; Real-Time FX</div>
                  <div className="welcome-eq-visual">
                    {EQ_PREVIEW_BARS.map((val, i) => {
                      const heightPct =
                        previewFx === 'Bass Boost' && i < 3
                          ? 90 - i * 8
                          : previewFx === '8D Audio'
                            ? 52 + ((i * 17) % 36)
                            : previewFx === 'Slowed + Reverb'
                              ? 72 - i * 4
                              : val;
                      return (
                        <div key={i} className="welcome-eq-col">
                          <div className="welcome-eq-rail">
                            <span
                              className="welcome-eq-fill"
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="welcome-fx-chips">
                    {FX_MODES.map((fx) => (
                      <button
                        key={fx}
                        type="button"
                        className={`welcome-fx-btn ${previewFx === fx ? 'active' : ''}`}
                        onClick={() => setPreviewFx(fx)}
                      >
                        {fx}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="welcome-mock-social">
                <div className="welcome-social-card">
                  <div className="welcome-social-card-top">
                    <span className="welcome-social-label">Public Handle</span>
                    <span className="welcome-status-live">
                      <Check size={11} strokeWidth={3} />
                      Available
                    </span>
                  </div>
                  <div className="welcome-handle-preview">
                    <span className="welcome-handle-at">@</span>
                    <span className="welcome-handle-text">yourname</span>
                  </div>
                  <div className="welcome-social-hint">
                    Unique across SoneX • Used for Friends, Leaderboard &amp; Jams
                  </div>
                </div>

                <div className="welcome-social-card">
                  <div className="welcome-social-card-top">
                    <span className="welcome-social-label">Live Jam Room</span>
                    <span className="welcome-status-sync">In Sync • 4 listeners</span>
                  </div>
                  <div className="welcome-jam-preview">
                    <div className="welcome-jam-code">#SNX-408</div>
                    <div className="welcome-jam-meta">Shared Queue &amp; Real-Time Playback</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  APP_CONFIG,
  formatBytes,
  formatTime,
  type AccentThemeId,
  type AudioQualityPref,
  type DownloadFormat,
  type DownloadQuality,
  type NowPlayingStyleId,
  type PhoneRemoteStatus,
} from '@player/core';
import {
  AlertCircle,
  AtSign,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileUp,
  FolderOpen,
  HardDrive,
  Headphones,
  KeyRound,
  Keyboard,
  LayoutGrid,
  Loader2,
  Lock,
  LogIn,
  Moon,
  Music,
  Palette,
  RefreshCw,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Unlink,
  User,
  Volume2,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { useUsernameAvailability } from '../use-username-check.js';

const ACCENT_THEMES: Array<{ id: AccentThemeId; label: string; color: string }> = [
  { id: 'amber', label: 'Warm Amber', color: '#e89a67' },
  { id: 'crimson', label: 'Crimson', color: '#fa243c' },
  { id: 'emerald', label: 'Emerald', color: '#10b981' },
  { id: 'cobalt', label: 'Cobalt', color: '#3b82f6' },
  { id: 'violet', label: 'Violet', color: '#a78bfa' },
];

const NOW_PLAYING_STYLES: Array<{
  id: NowPlayingStyleId;
  label: string;
  desc: string;
  previewBg: string;
  accent: string;
}> = [
  {
    id: 'midnight',
    label: 'Midnight',
    desc: 'Warm navy stage',
    previewBg: 'radial-gradient(circle at 25% 20%, rgba(232, 154, 103, 0.35), transparent 65%), #070a12',
    accent: '#e89a67',
  },
  {
    id: 'afterhours',
    label: 'Afterhours',
    desc: 'Neon dusk violet',
    previewBg: 'radial-gradient(circle at 25% 20%, rgba(236, 72, 153, 0.36), transparent 60%), radial-gradient(circle at 80% 80%, rgba(99, 102, 241, 0.36), transparent 60%), #080612',
    accent: '#f472b6',
  },
  {
    id: 'cinema',
    label: 'Cinema',
    desc: 'Deep OLED contrast',
    previewBg: 'linear-gradient(180deg, #000000 0%, #10131c 100%)',
    accent: '#e2e8f0',
  },
  {
    id: 'velvet',
    label: 'Velvet',
    desc: 'Rich crimson ember',
    previewBg: 'radial-gradient(circle at 30% 20%, rgba(220, 38, 38, 0.38), transparent 62%), #110609',
    accent: '#f87171',
  },
  {
    id: 'cosmos',
    label: 'Cosmos',
    desc: 'Deep aurora blue',
    previewBg: 'radial-gradient(circle at 30% 20%, rgba(56, 189, 248, 0.34), transparent 60%), radial-gradient(circle at 80% 80%, rgba(168, 85, 247, 0.32), transparent 60%), #040b16',
    accent: '#38bdf8',
  },
  {
    id: 'frost',
    label: 'Frost',
    desc: 'Soft frosted slate',
    previewBg: 'radial-gradient(circle at 30% 20%, rgba(226, 232, 240, 0.25), transparent 60%), linear-gradient(145deg, #101827 0%, #24344d 100%)',
    accent: '#93c5fd',
  },
];

const DOWNLOAD_FORMATS: Array<{ id: DownloadFormat; label: string }> = [
  { id: 'mp3', label: 'MP3' },
  { id: 'm4a', label: 'M4A' },
  { id: 'opus', label: 'Opus' },
  { id: 'flac', label: 'FLAC' },
  { id: 'wav', label: 'WAV' },
  { id: 'mp4', label: 'MP4 Video' },
];

const DOWNLOAD_QUALITIES: Array<{ id: DownloadQuality; label: string }> = [
  { id: 'best', label: 'Best' },
  { id: '320', label: '320k' },
  { id: '256', label: '256k' },
  { id: '192', label: '192k' },
  { id: '128', label: '128k' },
];

const QUALITY_OPTIONS: Array<{ id: AudioQualityPref; label: string; sub: string }> = [
  { id: 'auto', label: 'Auto', sub: 'Adaptive bitrate' },
  { id: 'high', label: 'High', sub: 'Best clarity' },
  { id: 'saver', label: 'Data Saver', sub: 'Low bandwidth' },
];

const SHORTCUTS = [
  { key: 'Space', desc: 'Play / Pause' },
  { key: 'Shift + →', desc: 'Next track' },
  { key: 'Shift + ←', desc: 'Previous track' },
  { key: '→ / ←', desc: 'Seek +5s / -5s' },
  { key: '↑ / ↓', desc: 'Volume up / down' },
  { key: 'M', desc: 'Mute / Unmute' },
  { key: 'L', desc: 'Like current song' },
  { key: 'S', desc: 'Toggle Shuffle' },
  { key: 'R', desc: 'Cycle Repeat' },
  { key: 'Ctrl + K', desc: 'Focus Search' },
];

function formatMemberSince(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return 'Today';
  }
}

function formatSyncedTime(timestamp: number | null): string {
  if (!timestamp) return 'Ready to sync';
  try {
    const time = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestamp));
    return `Synced Today at ${time}`;
  } catch {
    return 'Synced recently';
  }
}

async function resizeAvatarDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load selected image.'));
      el.src = objectUrl;
    });
    const size = 192;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    const minDim = Math.min(img.width, img.height);
    const sx = (img.width - minDim) / 2;
    const sy = (img.height - minDim) / 2;
    ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'SX';
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="settings-row">
      <div style={{ minWidth: 0, paddingRight: 16 }}>
        <div className="settings-row-title">{title}</div>
        <div className="settings-row-desc">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={`toggle-switch ${checked ? 'on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="toggle-knob" />
      </button>
    </div>
  );
}

export type SettingsSectionId =
  | 'all'
  | 'account'
  | 'playback'
  | 'appearance'
  | 'downloads'
  | 'phone'
  | 'ytmusic'
  | 'spotify'
  | 'shortcuts'
  | 'updates';

const SECTION_META: Record<SettingsSectionId, { title: string; subtitle: string }> = {
  all: {
    title: 'Settings',
    subtitle: 'Customize playback, spatial audio, appearance, storage, and connected accounts',
  },
  account: {
    title: 'Account & Cloud Sync',
    subtitle: 'Manage your SoneX profile, cross-device playlists, Likes, and Jams identity',
  },
  playback: {
    title: 'Playback & Sound',
    subtitle: 'Fine-tune audio quality, crossfade transitions, EQ routing, and sleep timers',
  },
  appearance: {
    title: 'Appearance & Stage Themes',
    subtitle: 'Personalize accent colors, ambient artwork glow, and fullscreen Now Playing moods',
  },
  downloads: {
    title: 'Downloads & Local Music',
    subtitle: 'Configure offline audio formats, bitrates, saved files, and scanned folders',
  },
  phone: {
    title: 'Phone Remote & Social',
    subtitle: 'Control playback from your phone over Wi-Fi and configure live Friends activity',
  },
  ytmusic: {
    title: 'YouTube Music',
    subtitle: 'Your own playlists, likes and listening history, kept in step.',
  },
  spotify: {
    title: 'Spotify',
    subtitle: 'Connect your Spotify library, sync playlists, and search Spotify’s catalog.',
  },
  shortcuts: {
    title: 'Keyboard Shortcuts',
    subtitle: 'Fast desktop controls for effortless listening without leaving your keyboard',
  },
  updates: {
    title: 'Updates & Release Channel',
    subtitle: 'Check for SoneX desktop updates, beta builds, and mandatory security patches',
  },
};

export function SettingsView({
  onOpenAuth,
  onOpenSound,
  onOpenLocalFiles,
  onOpenWelcomeGuide,
  initialSection = 'all',
  onSectionChange,
}: {
  onOpenAuth: () => void;
  onOpenSound: () => void;
  onOpenLocalFiles: () => void;
  onOpenWelcomeGuide?: () => void;
  initialSection?: SettingsSectionId;
  onSectionChange?: (sec: SettingsSectionId) => void;
}) {
  const {
    backend,
    currentUser,
    logoutAccount,
    firebaseEnabled,
    appPrefs,
    updateAppPrefs,
    resetAppPrefs,
    sleepTimer,
    setSleepTimerMinutes,
    setSleepTimerEndOfTrack,
    clearSleepTimer,
    downloads,
    localTracks,
    localFolders,
    openDownloadsFolder,
    ytmStatus,
    ytmConnecting,
    connectYouTubeMusicWindow,
    importYouTubeMusicCookies,
    syncYouTubeMusic,
    disconnectYouTubeMusic,
    importGoogleTakeout,
    spotifyStatus,
    spotifyConnecting,
    connectSpotifyWindow,
    syncSpotify,
    disconnectSpotify,
    lastSyncedAt,
    isSyncingCloud,
    hasPasswordAuth,
    syncAccountNow,
    updateAccountProfile,
    changeAccountPassword,
    deleteAccount,
    exportAccountData,
    appVersion,
    releaseUpdate,
    isCheckingUpdate,
    isInstallingUpdate,
    checkForUpdates,
    installAvailableUpdate,
  } = usePlayer();

  const [section, setSection] = useState<SettingsSectionId>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const selectSection = (next: SettingsSectionId) => {
    setSection(next);
    onSectionChange?.(next);
  };

  const showSection = (id: Exclude<SettingsSectionId, 'all'>) =>
    section === 'all' || section === id;

  const totalOfflineBytes = downloads.reduce((sum, item) => sum + item.fileSizeBytes, 0);
  const [outputDevices, setOutputDevices] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [remoteStatus, setRemoteStatus] = useState<PhoneRemoteStatus | null>(null);
  const [remoteCopied, setRemoteCopied] = useState(false);

  // Account Form States
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [profileName, setProfileName] = useState(currentUser?.displayName ?? '');
  const [profileUsername, setProfileUsername] = useState(currentUser?.username ?? '');
  const [profileBio, setProfileBio] = useState(currentUser?.bio ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const usernameCheck = useUsernameAvailability(profileUsername, currentUser?.username);

  const [curPassword, setCurPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurPw, setShowCurPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePw, setShowDeletePw] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setProfileName(currentUser?.displayName ?? '');
    setProfileUsername(currentUser?.username ?? '');
    setProfileBio(currentUser?.bio ?? '');
  }, [currentUser?.bio, currentUser?.displayName, currentUser?.id, currentUser?.username]);

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSavingProfile(true);
    setProfileError(null);
    try {
      const dataUrl = await resizeAvatarDataUrl(file);
      await updateAccountProfile({ avatarUrl: dataUrl });
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update profile photo.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError(null);
    try {
      await updateAccountProfile({
        username: profileUsername.trim(),
        displayName: profileName.trim(),
        bio: profileBio.trim(),
      });
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPw(true);
    setPwError(null);
    try {
      await changeAccountPassword(curPassword, newPassword);
      setCurPassword('');
      setNewPassword('');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Password change failed.');
    } finally {
      setChangingPw(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      await deleteAccount(deletePassword);
      setDeletePassword('');
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Could not delete account.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const loadAudioDevices = () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    void navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        const outputs = devices
          .filter((d) => d.kind === 'audiooutput' && d.deviceId)
          .map((d, idx) => ({
            deviceId: d.deviceId,
            label: d.label || `Audio Output ${idx + 1}`,
          }));
        setOutputDevices(outputs);
      })
      .catch(() => {
        // Ignore browser permission constraints
      });
  };

  useEffect(() => {
    loadAudioDevices();
    if (backend.getPhoneRemoteStatus) {
      void backend.getPhoneRemoteStatus().then(setRemoteStatus).catch(() => {});
    }
  }, [backend]);

  const handleTogglePhoneRemote = async () => {
    if (!backend.setPhoneRemoteEnabled) return;
    try {
      const next = await backend.setPhoneRemoteEnabled(!(remoteStatus?.enabled ?? false));
      setRemoteStatus(next);
    } catch {
      // Ignore error
    }
  };

  const handleCopyRemoteUrl = () => {
    if (!remoteStatus?.url) return;
    void navigator.clipboard.writeText(remoteStatus.url);
    setRemoteCopied(true);
    window.setTimeout(() => setRemoteCopied(false), 1800);
  };

  const navItems: Array<{
    id: SettingsSectionId;
    label: string;
    icon: React.ReactNode;
    dot?: boolean;
  }> = [
    { id: 'all', label: 'Overview', icon: <LayoutGrid size={15} /> },
    { id: 'account', label: 'Account', icon: <User size={15} />, dot: Boolean(currentUser) },
    { id: 'playback', label: 'Playback & Sound', icon: <Volume2 size={15} /> },
    { id: 'appearance', label: 'Appearance', icon: <Palette size={15} /> },
    { id: 'downloads', label: 'Downloads & Files', icon: <HardDrive size={15} /> },
    {
      id: 'phone',
      label: 'Phone & Social',
      icon: <Smartphone size={15} />,
      dot: Boolean(remoteStatus?.enabled),
    },
    {
      id: 'ytmusic',
      label: 'YouTube Music',
      icon: <Music size={15} />,
      dot: ytmStatus.connected,
    },
    {
      id: 'spotify',
      label: 'Spotify',
      icon: <Sparkles size={15} />,
      dot: spotifyStatus.connected,
    },
    { id: 'shortcuts', label: 'Shortcuts', icon: <Keyboard size={15} /> },
    {
      id: 'updates',
      label: 'Updates',
      icon: <RefreshCw size={15} />,
      dot: Boolean(releaseUpdate?.updateAvailable),
    },
  ];

  const meta = SECTION_META[section] ?? SECTION_META.all;

  return (
    <div className="settings-shell">
      {/* Left Settings Category Navigation */}
      <aside className="settings-sidebar">
        <div className="settings-sidebar-heading">Settings</div>
        <nav className="settings-nav" aria-label="Settings Categories">
          {navItems.map((item) => (
            <button
              type="button"
              key={item.id}
              className={`settings-nav-item ${section === item.id ? 'active' : ''}`}
              onClick={() => selectSection(item.id)}
            >
              <span className="settings-nav-icon">{item.icon}</span>
              <span className="settings-nav-label">{item.label}</span>
              {item.dot && <span className="settings-nav-dot" title="Active" />}
            </button>
          ))}
        </nav>
      </aside>

      {/* Main Content Stage */}
      <div className="settings-main">
        <div className="settings-stage-header">
          <div>
            <h1 className="page-title" style={{ margin: 0 }}>
              {meta.title}
            </h1>
            <div className="page-subtitle" style={{ marginTop: 4 }}>
              {meta.subtitle}
            </div>
          </div>
          {section !== 'ytmusic' && section !== 'spotify' && section !== 'shortcuts' && (
            <button className="secondary-btn" onClick={resetAppPrefs}>
              <RotateCcw size={13} />
              Reset Defaults
            </button>
          )}
        </div>

        {/* Account & Cloud Sync */}
        {showSection('account') && (
          currentUser ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* 1. Profile Header Card */}
              <section className="settings-card settings-hero-card">
                <div className="settings-account-header">
                  <div className="settings-avatar-upload-wrap">
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => void handleAvatarSelected(e)}
                    />
                    <button
                      type="button"
                      className="settings-avatar-lg-btn"
                      onClick={() => avatarInputRef.current?.click()}
                      title="Upload profile picture"
                      disabled={savingProfile}
                    >
                      {currentUser.avatarUrl ? (
                        <img
                          src={currentUser.avatarUrl}
                          alt={currentUser.displayName}
                          className="settings-avatar-img"
                        />
                      ) : (
                        <span className="settings-avatar-initials">
                          {getInitials(currentUser.displayName)}
                        </span>
                      )}
                      <span className="settings-avatar-cam">
                        <Camera size={15} />
                      </span>
                    </button>
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>
                      {currentUser.displayName}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                      @{currentUser.username} · {currentUser.email}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      Member since {formatMemberSince(currentUser.createdAt)}
                      {' · '}
                      <span style={{ color: 'var(--mint)' }}>
                        {firebaseEnabled ? 'Firebase Cloud Sync' : 'Local Platform Sync'}
                      </span>
                      {currentUser.avatarUrl && (
                        <>
                          {' · '}
                          <button
                            type="button"
                            className="inline-link"
                            style={{ fontSize: 12, color: 'var(--text-muted)' }}
                            onClick={() => void updateAccountProfile({ avatarUrl: null })}
                          >
                            Remove photo
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              {/* 2. Name, @username and Bio */}
              <section className="settings-card">
                <form className="settings-split-form" onSubmit={(e) => void handleSaveProfile(e)}>
                  <div className="settings-split-left">
                    <div className="settings-row-title" style={{ fontSize: 14.5 }}>
                      Profile identity
                    </div>
                    <div className="settings-row-desc">
                      Your public @handle, name, bio &amp; photo synced everywhere on SoneX.
                    </div>
                  </div>

                  <div className="settings-split-right">
                    {profileError && <div className="error-banner">{profileError}</div>}
                    <label className="settings-field-label">
                      <span>Name</span>
                      <div className="settings-input-wrap">
                        <User size={15} color="var(--text-muted)" />
                        <input
                          type="text"
                          value={profileName}
                          maxLength={40}
                          onChange={(e) => setProfileName(e.target.value)}
                          placeholder="Your display name"
                          required
                        />
                      </div>
                    </label>

                    <label className="settings-field-label">
                      <span>Public Username (@handle)</span>
                      <div
                        className={`settings-input-wrap ${
                          usernameCheck.status === 'available'
                            ? 'is-available'
                            : usernameCheck.status === 'taken' || usernameCheck.status === 'invalid'
                              ? 'is-taken'
                              : ''
                        }`}
                      >
                        <AtSign size={15} color="var(--text-muted)" />
                        <input
                          type="text"
                          value={profileUsername}
                          maxLength={24}
                          onChange={(e) =>
                            setProfileUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                          }
                          placeholder="username"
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
                      {usernameCheck.message ? (
                        <span className={`username-check-msg ${usernameCheck.status}`}>
                          {usernameCheck.message}
                        </span>
                      ) : (
                        <span className="settings-field-hint">
                          3–24 lowercase letters, numbers, or underscores. Friends use @{profileUsername || 'username'} to find you.
                        </span>
                      )}
                    </label>

                    <label className="settings-field-label">
                      <span>Bio</span>
                      <div className="settings-input-wrap">
                        <Sparkles size={15} color="var(--text-muted)" />
                        <input
                          type="text"
                          value={profileBio}
                          maxLength={160}
                          onChange={(e) => setProfileBio(e.target.value)}
                          placeholder="A line about you"
                        />
                      </div>
                    </label>

                    <button
                      type="submit"
                      className="primary-btn"
                      style={{ width: '100%', justifyContent: 'center' }}
                      disabled={
                        savingProfile ||
                        usernameCheck.status === 'taken' ||
                        usernameCheck.status === 'invalid' ||
                        usernameCheck.status === 'checking'
                      }
                    >
                      {savingProfile ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </form>
              </section>

              {/* 3. YouTube Music Linked Status Row */}
              <section className="settings-card">
                <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <div className="settings-row-title">YouTube Music</div>
                    <div className="settings-row-desc">
                      Linking YouTube Music brings your own history and library in on any device. It stays on that device; only the name shows here.
                    </div>
                  </div>
                  <button
                    type="button"
                    className={ytmStatus.connected ? 'settings-status-badge connected' : 'secondary-btn'}
                    onClick={() => selectSection('ytmusic')}
                  >
                    {ytmStatus.connected
                      ? `Linked (${ytmStatus.accountName || 'YouTube Music'})`
                      : 'Not linked'}
                  </button>
                </div>
              </section>

              {/* 4. Cloud Sync */}
              <section className="settings-card">
                <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <div className="settings-row-title">Sync</div>
                    <div className="settings-row-desc">
                      Plays, likes and playlists are kept on your account. Wrapped is built from all of it.
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {formatSyncedTime(lastSyncedAt)}
                    </span>
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={isSyncingCloud}
                      onClick={() => void syncAccountNow()}
                    >
                      <RefreshCw size={13} />
                      {isSyncingCloud ? 'Syncing...' : 'Sync now'}
                    </button>
                  </div>
                </div>
              </section>

              {/* 5. Change Password */}
              <section className="settings-card">
                <form className="settings-split-form" onSubmit={(e) => void handleChangePassword(e)}>
                  <div className="settings-split-left">
                    <div className="settings-row-title" style={{ fontSize: 14.5 }}>
                      Change password
                    </div>
                    <div className="settings-row-desc">
                      {hasPasswordAuth
                        ? 'Your other devices will sign in again.'
                        : 'Managed by your Google or Apple account.'}
                    </div>
                  </div>

                  <div className="settings-split-right">
                    {pwError && <div className="error-banner">{pwError}</div>}
                    {hasPasswordAuth ? (
                      <>
                        <label className="settings-field-label">
                          <span>Current password</span>
                          <div className="settings-input-wrap">
                            <Lock size={15} color="var(--text-muted)" />
                            <input
                              type={showCurPw ? 'text' : 'password'}
                              value={curPassword}
                              onChange={(e) => setCurPassword(e.target.value)}
                              placeholder="Enter current password"
                              required
                            />
                            <button
                              type="button"
                              className="settings-eye-btn"
                              onClick={() => setShowCurPw((v) => !v)}
                              aria-label="Toggle current password visibility"
                            >
                              {showCurPw ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>
                        </label>

                        <label className="settings-field-label">
                          <span>New password</span>
                          <div className="settings-input-wrap">
                            <KeyRound size={15} color="var(--text-muted)" />
                            <input
                              type={showNewPw ? 'text' : 'password'}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="At least 8 characters"
                              minLength={8}
                              required
                            />
                            <button
                              type="button"
                              className="settings-eye-btn"
                              onClick={() => setShowNewPw((v) => !v)}
                              aria-label="Toggle new password visibility"
                            >
                              {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>
                        </label>

                        <div>
                          <button
                            type="submit"
                            className="secondary-btn"
                            disabled={changingPw || newPassword.length < 8}
                          >
                            {changingPw ? 'Updating...' : 'Change password'}
                          </button>
                        </div>
                      </>
                    ) : (
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        You signed in with an external provider (Google or Apple), so your password isn&apos;t stored on SoneX.
                      </div>
                    )}
                  </div>
                </form>
              </section>

              {/* 6. Export My Data */}
              <section className="settings-card">
                <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div className="settings-row-title">Export my data</div>
                    <div className="settings-row-desc">
                      Everything the account holds — profile, Likes, playlists, Wrapped stats &amp; preferences — as a JSON file.
                    </div>
                  </div>
                  <button type="button" className="secondary-btn" onClick={exportAccountData}>
                    <Download size={14} />
                    Export
                  </button>
                </div>
              </section>

              {/* 7. Sign Out */}
              <section className="settings-card">
                <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div className="settings-row-title">Sign out</div>
                    <div className="settings-row-desc">
                      Your music stays on this computer. Sign in again any time to sync.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => void logoutAccount()}
                  >
                    Sign out
                  </button>
                </div>
              </section>

              {/* 8. Delete Account */}
              <section className="settings-card settings-danger-card">
                <form onSubmit={(e) => void handleDeleteAccount(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <div className="settings-row-title" style={{ color: '#fca5a5' }}>
                      Delete account
                    </div>
                    <div className="settings-row-desc">
                      Removes your account and everything synced to it from {APP_CONFIG.name}&apos;s server. What&apos;s on your devices stays.
                    </div>
                  </div>

                  {deleteError && <div className="error-banner">{deleteError}</div>}

                  <label className="settings-field-label" style={{ maxWidth: 420 }}>
                    <span>{hasPasswordAuth ? 'Your password' : 'Type DELETE to confirm'}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <div className="settings-input-wrap" style={{ flex: 1, minWidth: 220 }}>
                        <Lock size={15} color="var(--text-muted)" />
                        <input
                          type={hasPasswordAuth && !showDeletePw ? 'password' : 'text'}
                          value={deletePassword}
                          onChange={(e) => setDeletePassword(e.target.value)}
                          placeholder={hasPasswordAuth ? 'Enter your password' : 'Type DELETE'}
                          required
                        />
                        {hasPasswordAuth && (
                          <button
                            type="button"
                            className="settings-eye-btn"
                            onClick={() => setShowDeletePw((v) => !v)}
                            aria-label="Toggle delete password visibility"
                          >
                            {showDeletePw ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        )}
                      </div>
                      <button
                        type="submit"
                        className="settings-danger-btn"
                        disabled={deletingAccount || !deletePassword.trim()}
                      >
                        <Trash2 size={14} />
                        {deletingAccount ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </label>
                </form>
              </section>
            </div>
          ) : (
            <section className="settings-card settings-hero-card">
              <div className="settings-card-header">
                <User size={16} color="var(--accent)" />
                Account &amp; Cloud Sync
              </div>
              <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div className="settings-row-title">Sign in to {APP_CONFIG.name}</div>
                  <div className="settings-row-desc">
                    Sync playlists, liked songs, Friends, and Leaderboard across all your devices with Google, Apple, or email.
                  </div>
                </div>
                <button className="primary-btn" onClick={onOpenAuth}>
                  <LogIn size={14} />
                  Sign In / Register
                </button>
              </div>
            </section>
          )
        )}

        {/* YouTube Music Connect & Takeout */}
        {showSection('ytmusic') && (
          <>
            <section className="settings-card settings-hero-card">
              <div className="settings-card-header">
                <Music size={16} color="var(--accent)" />
                Bring your YouTube Music into {APP_CONFIG.name}
                {ytmStatus.connected && (
                  <span className="settings-status-badge connected" style={{ marginLeft: 'auto' }}>
                    <CheckCircle2 size={12} />
                    Connected
                  </span>
                )}
              </div>

              <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Keep your playlists, Liked Music, and personalized YouTube Music Home in sync. {APP_CONFIG.name} updates watch history cleanly so your recommendations stay fresh.
              </div>

              {ytmStatus.connected && (
                <div className="settings-ytm-profile">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    {ytmStatus.avatarUrl && (
                      <img
                        src={ytmStatus.avatarUrl}
                        alt={ytmStatus.accountName || 'YouTube Music'}
                        style={{ width: 42, height: 42, borderRadius: '50%', objectFit: 'cover' }}
                      />
                    )}
                    <div>
                      <div className="settings-row-title">
                        {ytmStatus.accountName || 'Connected YouTube Music Account'}
                      </div>
                      <div className="settings-row-desc">
                        {ytmStatus.likedCount ?? 0} Liked songs • {ytmStatus.playlistCount ?? 0} Playlists synced
                        {ytmStatus.method === 'cookies_txt' ? ' • via cookies.txt' : ' • via Browser Sign-In'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {backend.connectYouTubeMusicWindow ? (
                  !ytmStatus.connected ? (
                    <button
                      className="primary-btn"
                      disabled={ytmConnecting}
                      onClick={() => void connectYouTubeMusicWindow()}
                    >
                      {ytmConnecting ? <Loader2 size={14} /> : <LogIn size={14} />}
                      {ytmConnecting ? 'Connecting...' : 'Connect YouTube Music'}
                    </button>
                  ) : (
                    <button
                      className="primary-btn"
                      disabled={ytmConnecting}
                      onClick={() => void syncYouTubeMusic()}
                    >
                      {ytmConnecting ? <Loader2 size={14} /> : <RefreshCw size={14} />}
                      {ytmConnecting ? 'Syncing...' : 'Sync Likes & Playlists'}
                    </button>
                  )
                ) : (
                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    Desktop browser sign-in requires SoneX Desktop.
                  </span>
                )}

                {backend.importYouTubeMusicCookies && (
                  <button
                    className="secondary-btn"
                    disabled={ytmConnecting}
                    onClick={() => void importYouTubeMusicCookies()}
                  >
                    <FileUp size={14} />
                    Use a cookies.txt
                  </button>
                )}

                {ytmStatus.connected && backend.disconnectYouTubeMusic && (
                  <button
                    className="secondary-btn"
                    disabled={ytmConnecting}
                    onClick={() => void disconnectYouTubeMusic()}
                  >
                    <Unlink size={14} />
                    Disconnect
                  </button>
                )}
              </div>
            </section>

            <section className="settings-card">
              <div className="settings-card-header">
                <Sparkles size={16} color="var(--accent)" />
                Add your listening from before (Google Takeout)
              </div>
              <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div className="settings-row-title">Import YouTube Music history JSON</div>
                  <div className="settings-row-desc">
                    In Google Takeout, pick &ldquo;YouTube and YouTube Music&rdquo; → History (JSON format). Choose your{' '}
                    <code>watch-history.json</code> file here to import past plays into Wrapped.
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    className="secondary-btn"
                    onClick={() =>
                      window.open('https://takeout.google.com/takeout/custom/youtube', '_blank')
                    }
                  >
                    <ExternalLink size={14} />
                    Open Takeout
                  </button>
                  {backend.importGoogleTakeout && (
                    <button
                      className="primary-btn"
                      disabled={ytmConnecting}
                      onClick={() => void importGoogleTakeout()}
                    >
                      <FileUp size={14} />
                      Choose file
                    </button>
                  )}
                </div>
              </div>
            </section>

            {section === 'ytmusic' && (
              <section className="settings-card">
                <div className="settings-card-header">
                  <Shield size={16} color="var(--accent)" />
                  How signing in works
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                  SoneX opens your device&apos;s default browser in a fresh, empty temporary window (your own browser profile isn&apos;t touched) so Google sign-in succeeds without browser warnings—or you can import a{' '}
                  <code>cookies.txt</code> file. {APP_CONFIG.name} never sees your password, encrypts the session token with OS-level{' '}
                  <code>safeStorage</code> on this PC, and sends requests only to YouTube Music.
                </div>
              </section>
            )}
          </>
        )}

        {/* Spotify */}
        {showSection('spotify') && (
          <>
            <section className="settings-card">
              <div className="settings-card-header">
                <Sparkles size={16} color="#1ed760" />
                Bring your Spotify into {APP_CONFIG.name}
                {spotifyStatus.connected && (
                  <span className="settings-status-badge connected" style={{ marginLeft: 'auto' }}>
                    <CheckCircle2 size={12} />
                    Connected
                  </span>
                )}
              </div>

              <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Sync your Spotify Liked Songs and Playlists, search Spotify&apos;s catalog directly inside {APP_CONFIG.name}, and paste any <code>open.spotify.com</code> track, album, or playlist link for instant lossless-grade streaming.
              </div>

              {spotifyStatus.connected && (
                <div className="settings-ytm-profile">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    {spotifyStatus.avatarUrl && (
                      <img
                        src={spotifyStatus.avatarUrl}
                        alt={spotifyStatus.accountName || 'Spotify'}
                        style={{ width: 42, height: 42, borderRadius: '50%', objectFit: 'cover' }}
                      />
                    )}
                    <div>
                      <div className="settings-row-title">
                        {spotifyStatus.accountName ||
                          (spotifyStatus.method === 'credentials'
                            ? 'Spotify Web API Connected'
                            : 'Connected Spotify Account')}
                      </div>
                      <div className="settings-row-desc">
                        {spotifyStatus.method === 'credentials'
                          ? 'Catalog Search API active'
                          : `${spotifyStatus.likedCount ?? 0} Liked songs • ${spotifyStatus.playlistCount ?? 0} Playlists synced • via Browser Sign-In`}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {backend.connectSpotifyWindow ? (
                  spotifyStatus.method !== 'browser' ? (
                    <button
                      className="primary-btn"
                      disabled={spotifyConnecting}
                      onClick={() => void connectSpotifyWindow()}
                    >
                      {spotifyConnecting ? <Loader2 size={14} /> : <LogIn size={14} />}
                      {spotifyConnecting ? 'Connecting...' : 'Connect Spotify'}
                    </button>
                  ) : (
                    <button
                      className="primary-btn"
                      disabled={spotifyConnecting}
                      onClick={() => void syncSpotify()}
                    >
                      {spotifyConnecting ? <Loader2 size={14} /> : <RefreshCw size={14} />}
                      {spotifyConnecting ? 'Syncing...' : 'Sync Likes & Playlists'}
                    </button>
                  )
                ) : (
                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    Spotify account sign-in requires SoneX Desktop.
                  </span>
                )}

                {spotifyStatus.connected && backend.disconnectSpotify && (
                  <button
                    className="secondary-btn"
                    disabled={spotifyConnecting}
                    onClick={() => void disconnectSpotify()}
                  >
                    <Unlink size={14} />
                    Disconnect
                  </button>
                )}
              </div>
            </section>
          </>
        )}

        {/* Playback & Spatial Audio */}
        {showSection('playback') && (
          <>
            <section className="settings-card">
              <div className="settings-card-header">
                <Volume2 size={16} color="var(--accent)" />
                Audio &amp; Playback
              </div>

              <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div className="settings-row-title">Streaming Quality</div>
                  <div className="settings-row-desc">
                    Preferred audio bitrate for online playback
                  </div>
                </div>
                <div className="segmented-control">
                  {QUALITY_OPTIONS.map((q) => (
                    <button
                      key={q.id}
                      className={`segmented-btn ${appPrefs.audioQuality === q.id ? 'active' : ''}`}
                      onClick={() => updateAppPrefs({ audioQuality: q.id })}
                      title={q.sub}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div className="settings-row-title">
                    Crossfade &amp; Smooth Fade-In (
                    {appPrefs.crossfadeSeconds === 0 ? 'Off' : `${appPrefs.crossfadeSeconds}s`})
                  </div>
                  <div className="settings-row-desc">
                    Gradually fades songs in when transitioning tracks
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: 210 }}>
                  <input
                    type="range"
                    className="range-slider"
                    min={0}
                    max={12}
                    step={1}
                    value={appPrefs.crossfadeSeconds}
                    onChange={(e) => updateAppPrefs({ crossfadeSeconds: Number(e.target.value) })}
                    style={
                      {
                        '--slider-pct': `${(appPrefs.crossfadeSeconds / 12) * 100}%`,
                      } as React.CSSProperties
                    }
                  />
                  <span className="duration-text" style={{ minWidth: 28 }}>
                    {appPrefs.crossfadeSeconds}s
                  </span>
                </div>
              </div>

              <ToggleRow
                title="Normalize Volume"
                description="Use dynamic loudness leveling so quiet and loud tracks play at consistent volume"
                checked={appPrefs.normalizeVolume}
                onChange={(v) => updateAppPrefs({ normalizeVolume: v })}
              />

              <ToggleRow
                title="Mono Audio"
                description="Combine left and right stereo channels into a single channel"
                checked={appPrefs.monoAudio}
                onChange={(v) => updateAppPrefs({ monoAudio: v })}
              />

              <ToggleRow
                title="Autoplay Radio"
                description="Automatically queue similar songs when your current queue reaches the end"
                checked={appPrefs.autoplayRadio}
                onChange={(v) => updateAppPrefs({ autoplayRadio: v })}
              />

              <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div className="settings-row-title">10-Band Equalizer &amp; Spatial FX Studio</div>
                  <div className="settings-row-desc">
                    11 presets, custom frequency bands, Slowed + Reverb, 8D Orbit pan, Lo-Fi warmth, and pitch semitones
                  </div>
                </div>
                <button className="primary-btn" onClick={onOpenSound}>
                  <SlidersHorizontal size={14} />
                  Open Sound Studio
                </button>
              </div>

              <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Headphones size={14} color="var(--accent)" />
                    Audio Output Device
                  </div>
                  <div className="settings-row-desc">
                    Route playback directly to speakers, DAC, or Bluetooth headphones
                  </div>
                </div>
                <select
                  className="text-input"
                  style={{ maxWidth: 260 }}
                  value={appPrefs.outputDeviceId}
                  onFocus={loadAudioDevices}
                  onChange={(e) => updateAppPrefs({ outputDeviceId: e.target.value })}
                >
                  <option value="">Default System Output</option>
                  {outputDevices.map((dev) => (
                    <option key={dev.deviceId} value={dev.deviceId}>
                      {dev.label}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            <section className="settings-card">
              <div className="settings-card-header">
                <Moon size={16} color="var(--accent)" />
                Sleep Timer
                {sleepTimer.mode !== 'off' && (
                  <span className="player-badge" style={{ marginLeft: 'auto' }}>
                    {sleepTimer.mode === 'end_of_track'
                      ? 'End of Track'
                      : formatTime(sleepTimer.remainingSeconds)}
                  </span>
                )}
              </div>

              <div className="chip-row" style={{ marginBottom: 4 }}>
                <button
                  className={`chip ${sleepTimer.mode === 'off' ? 'active' : ''}`}
                  onClick={clearSleepTimer}
                >
                  Off
                </button>
                {[15, 30, 45, 60].map((mins) => (
                  <button
                    key={mins}
                    className="chip"
                    onClick={() => setSleepTimerMinutes(mins)}
                  >
                    {mins} min
                  </button>
                ))}
                <button
                  className={`chip ${sleepTimer.mode === 'end_of_track' ? 'active' : ''}`}
                  onClick={setSleepTimerEndOfTrack}
                >
                  End of Track
                </button>
              </div>
            </section>
          </>
        )}

        {/* Appearance & Stage Themes */}
        {showSection('appearance') && (
          <section className="settings-card">
            <div className="settings-card-header">
              <Palette size={16} color="var(--accent)" />
              Appearance &amp; Now Playing Themes
            </div>

            <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div className="settings-row-title">Accent Color</div>
                <div className="settings-row-desc">
                  Choose the signature highlight color across {APP_CONFIG.name}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {ACCENT_THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    className={`theme-swatch-btn ${appPrefs.accentTheme === theme.id ? 'active' : ''}`}
                    onClick={() => updateAppPrefs({ accentTheme: theme.id })}
                    title={theme.label}
                  >
                    <span
                      className="theme-swatch-dot"
                      style={{
                        background: theme.color,
                        boxShadow:
                          appPrefs.accentTheme === theme.id ? `0 0 12px ${theme.color}` : undefined,
                      }}
                    />
                    <span>{theme.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <div className="settings-row-title">Now Playing Stage Theme</div>
                <div className="settings-row-desc">
                  Visual backdrop mood in fullscreen Now Playing &amp; Synced Lyrics view
                </div>
              </div>

              <div className="settings-stage-grid">
                {NOW_PLAYING_STYLES.map((styleOpt) => {
                  const active = appPrefs.nowPlayingStyle === styleOpt.id;
                  return (
                    <button
                      type="button"
                      key={styleOpt.id}
                      className={`settings-stage-card ${active ? 'active' : ''}`}
                      onClick={() => updateAppPrefs({ nowPlayingStyle: styleOpt.id })}
                    >
                      <div
                        className="settings-stage-preview"
                        style={{ background: styleOpt.previewBg }}
                      >
                        <span
                          className="settings-stage-bar"
                          style={{ background: styleOpt.accent }}
                        />
                        {active && (
                          <span className="settings-stage-check">
                            <Check size={11} />
                          </span>
                        )}
                      </div>
                      <div className="settings-stage-label">{styleOpt.label}</div>
                      <div className="settings-stage-sub">{styleOpt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <ToggleRow
              title="Adaptive Music Background"
              description="Smoothly shift the app background color and atmosphere to match the song currently playing"
              checked={appPrefs.adaptiveBackground}
              onChange={(v) => updateAppPrefs({ adaptiveBackground: v })}
            />

            <ToggleRow
              title="Dynamic Ambient Glow"
              description="Subtly blend blurred album artwork into the player stage backdrop"
              checked={appPrefs.ambientGlow}
              onChange={(v) => updateAppPrefs({ ambientGlow: v })}
            />

            <ToggleRow
              title="Compact Track Density"
              description="Show more tracks on screen with tighter vertical row spacing"
              checked={appPrefs.compactMode}
              onChange={(v) => updateAppPrefs({ compactMode: v })}
            />

            {onOpenWelcomeGuide && (
              <div className="settings-row">
                <div>
                  <div className="settings-row-title">Welcome &amp; Feature Guide</div>
                  <div className="settings-row-desc">
                    Replay the interactive {APP_CONFIG.name} welcome walkthrough anytime
                  </div>
                </div>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={onOpenWelcomeGuide}
                >
                  <Sparkles size={14} color="var(--accent)" />
                  <span>Replay Guide</span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* Downloads & Local Files */}
        {showSection('downloads') && (
          <section className="settings-card">
            <div className="settings-card-header">
              <HardDrive size={16} color="var(--accent)" />
              Downloads &amp; Local Library
            </div>

            {/* Storage Stats Summary Grid */}
            <div className="settings-stats-row">
              <div className="settings-stat-box">
                <div className="settings-stat-val">{downloads.length}</div>
                <div className="settings-stat-lbl">Offline Files</div>
              </div>
              <div className="settings-stat-box">
                <div className="settings-stat-val">{formatBytes(totalOfflineBytes)}</div>
                <div className="settings-stat-lbl">Offline Storage Used</div>
              </div>
              <div className="settings-stat-box">
                <div className="settings-stat-val">{localTracks.length}</div>
                <div className="settings-stat-lbl">
                  Local Songs ({localFolders.length} {localFolders.length === 1 ? 'folder' : 'folders'})
                </div>
              </div>
            </div>

            <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Download size={14} color="var(--accent)" />
                  Default Download Format
                </div>
                <div className="settings-row-desc">
                  Format saved when you click Download on any song
                </div>
              </div>
              <div className="segmented-control">
                {DOWNLOAD_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    className={`segmented-btn ${appPrefs.downloadFormat === fmt.id ? 'active' : ''}`}
                    onClick={() => updateAppPrefs({ downloadFormat: fmt.id })}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div className="settings-row-title">Audio Bitrate &amp; Quality</div>
                <div className="settings-row-desc">
                  Target quality for MP3, M4A, Opus &amp; MP4 downloads
                </div>
              </div>
              <div className="segmented-control">
                {DOWNLOAD_QUALITIES.map((q) => (
                  <button
                    key={q.id}
                    className={`segmented-btn ${appPrefs.downloadQuality === q.id ? 'active' : ''}`}
                    onClick={() => updateAppPrefs({ downloadQuality: q.id })}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-row" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div>
                <div className="settings-row-title">Manage Storage Locations</div>
                <div className="settings-row-desc">
                  Downloads only occur when you explicitly click Download on a track or playlist
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {backend.openDownloadsFolder && (
                  <button className="secondary-btn" onClick={() => void openDownloadsFolder()}>
                    <FolderOpen size={14} />
                    Open Downloads Folder
                  </button>
                )}
                <button className="secondary-btn" onClick={onOpenLocalFiles}>
                  Manage Local Files
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Phone Remote & Social */}
        {showSection('phone') && (
          <>
            {backend.getPhoneRemoteStatus && (
              <section className="settings-card">
                <div className="settings-card-header">
                  <Smartphone size={16} color="var(--accent)" />
                  Phone Remote Control (Wi-Fi / LAN)
                  {remoteStatus?.enabled && (
                    <span className="settings-status-badge connected" style={{ marginLeft: 'auto' }}>
                      ● Live on Wi-Fi
                    </span>
                  )}
                </div>

                <ToggleRow
                  title="Enable Phone Remote Server"
                  description="Control playback, volume, queue, and EQ presets from any phone browser on your Wi-Fi"
                  checked={Boolean(remoteStatus?.enabled)}
                  onChange={() => void handleTogglePhoneRemote()}
                />

                {remoteStatus?.enabled && remoteStatus.url && (
                  <div className="settings-remote-box">
                    <div>
                      <div className="settings-row-title">Open this URL on your phone browser</div>
                      <div className="settings-remote-url">{remoteStatus.url}</div>
                    </div>
                    <button className="primary-btn" onClick={handleCopyRemoteUrl}>
                      {remoteCopied ? <Check size={14} /> : <Copy size={14} />}
                      {remoteCopied ? 'Copied!' : 'Copy URL'}
                    </button>
                  </div>
                )}
              </section>
            )}

            <section className="settings-card">
              <div className="settings-card-header">
                <Shield size={16} color="var(--accent)" />
                Social &amp; Privacy
              </div>

              <ToggleRow
                title="Share Live Listening Activity"
                description="Show your current song & listening minutes to Friends and the SoneX Leaderboard"
                checked={appPrefs.shareListeningActivity}
                onChange={(v) => updateAppPrefs({ shareListeningActivity: v })}
              />
            </section>
          </>
        )}

        {/* Keyboard Shortcuts */}
        {showSection('shortcuts') && (
          <section className="settings-card">
            <div className="settings-card-header">
              <Keyboard size={16} color="var(--accent)" />
              Keyboard Shortcuts
            </div>
            <div className="shortcuts-grid">
              {SHORTCUTS.map((s) => (
                <div key={s.key} className="shortcut-item">
                  <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{s.desc}</span>
                  <kbd className="kbd-pill">{s.key}</kbd>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Software Updates & Release Channel */}
        {showSection('updates') && (
          <section className="settings-card">
            <div className="settings-card-header">
              <RefreshCw size={16} color="var(--accent)" />
              Updates &amp; Release Channel
              {releaseUpdate?.updateAvailable ? (
                <span className="settings-status-badge connected" style={{ marginLeft: 'auto' }}>
                  ● v{releaseUpdate.latestVersion} Available
                </span>
              ) : (
                <span className="settings-status-badge muted" style={{ marginLeft: 'auto' }}>
                  v{appVersion} • Beta
                </span>
              )}
            </div>

            <div className="settings-row" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div className="settings-row-title">
                  {releaseUpdate?.updateAvailable
                    ? `Update available: v${releaseUpdate.latestVersion}`
                    : `${APP_CONFIG.name} Desktop is up to date`}
                </div>
                <div className="settings-row-desc">
                  Installed version: v{appVersion} ({APP_CONFIG.channel} channel)
                  {releaseUpdate?.manifest.releaseNotes
                    ? ` — ${releaseUpdate.manifest.releaseNotes}`
                    : ''}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {releaseUpdate?.updateAvailable && (
                  <button
                    type="button"
                    className="primary-btn"
                    disabled={isInstallingUpdate}
                    onClick={() => void installAvailableUpdate()}
                  >
                    {isInstallingUpdate ? (
                      <Loader2 size={14} className="spin" />
                    ) : (
                      <Download size={14} />
                    )}
                    <span>{isInstallingUpdate ? 'Downloading...' : 'Install Update'}</span>
                  </button>
                )}

                <button
                  type="button"
                  className="secondary-btn"
                  disabled={isCheckingUpdate}
                  onClick={() => void checkForUpdates(true)}
                >
                  <RefreshCw size={14} className={isCheckingUpdate ? 'spin' : undefined} />
                  <span>{isCheckingUpdate ? 'Checking...' : 'Check for Updates'}</span>
                </button>
              </div>
            </div>
          </section>
        )}

        <div className="settings-footer">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={13} color="var(--accent)" />
            {APP_CONFIG.name} Desktop &amp; Mobile Platform • Powered by NetchX
          </span>
          <span>v{appVersion}</span>
        </div>
      </div>
    </div>
  );
}

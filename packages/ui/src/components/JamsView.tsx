import { useEffect, useState } from 'react';
import type { SocialUserEntry, Track } from '@player/core';
import {
  Copy,
  Crown,
  LogIn,
  LogOut,
  Play,
  Radio,
  RefreshCw,
  Search,
  Send,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { TrackRow } from './TrackRow.js';

function formatHoursMinutes(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours > 0) return `${hours}h ${rem}m`;
  return `${mins}m`;
}

function formatTotalMinutes(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  return `${mins.toLocaleString()} min`;
}

function getAvatarStyle(seed: string): { background: string; initials: string } {
  const palettes = [
    'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
    'linear-gradient(135deg, #3b82f6 0%, #6366f1 100%)',
    'linear-gradient(135deg, #ec4899 0%, #8b5cf6 100%)',
    'linear-gradient(135deg, #10b981 0%, #0d9488 100%)',
    'linear-gradient(135deg, #f97316 0%, #e11d48 100%)',
    'linear-gradient(135deg, #06b6d4 0%, #2563eb 100%)',
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const clean = seed.trim();
  const initials = clean.slice(0, 2).toUpperCase() || 'SX';
  return {
    background: palettes[hash % palettes.length],
    initials,
  };
}

export function JamsView({
  onOpenAuth,
  initialTab = 'friends',
}: {
  onOpenAuth: () => void;
  initialTab?: 'jams' | 'friends' | 'leaderboard';
}) {
  const {
    currentUser,
    jamRoom,
    jamClientId,
    jamConnected,
    jamError,
    createJamRoom,
    joinJamRoom,
    leaveJamRoom,
    sendJamChat,
    leaderboard,
    friends,
    socialLoading,
    refreshSocial,
    searchSocialUsers,
    addFriend,
    removeFriend,
    playTrack,
  } = usePlayer();

  const [tab, setTab] = useState<'jams' | 'friends' | 'leaderboard'>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);

  const [peopleQuery, setPeopleQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SocialUserEntry[]>([]);
  const [searchingPeople, setSearchingPeople] = useState(false);

  useEffect(() => {
    if (tab === 'friends' || tab === 'leaderboard') {
      void refreshSocial();
    }
  }, [refreshSocial, tab]);

  const handleSearchPeople = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!peopleQuery.trim()) {
      setSearchResults([]);
      return;
    }
    setSearchingPeople(true);
    try {
      const hits = await searchSocialUsers(peopleQuery);
      setSearchResults(hits);
    } finally {
      setSearchingPeople(false);
    }
  };

  const playFriendTrack = (entry: SocialUserEntry) => {
    if (!entry.nowPlaying?.trackId) return;
    const t: Track = {
      id: entry.nowPlaying.trackId,
      title: entry.nowPlaying.title,
      artist: entry.nowPlaying.artist,
      thumbnailUrl: entry.nowPlaying.thumbnailUrl || '',
      source: 'ytmusic',
    };
    void playTrack(t);
  };

  const friendIds = new Set(friends.map((f) => f.id));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="source-bar" style={{ marginBottom: 4 }}>
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Users size={24} color="var(--accent)" />
            Friends &amp; Jams
          </h1>
          <div className="page-subtitle">
            {currentUser
              ? `Signed in as ${currentUser.displayName} (@${currentUser.username})`
              : 'Listen together, follow friends & climb the leaderboard'}
          </div>
        </div>

        <div className="source-pill-group">
          <button
            className={`source-pill ${tab === 'jams' ? 'active' : ''}`}
            onClick={() => setTab('jams')}
          >
            <Radio size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Jams
          </button>
          <button
            className={`source-pill ${tab === 'friends' ? 'active' : ''}`}
            onClick={() => setTab('friends')}
          >
            <Users size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Friends ({friends.length})
          </button>
          <button
            className={`source-pill ${tab === 'leaderboard' ? 'active' : ''}`}
            onClick={() => setTab('leaderboard')}
          >
            <Trophy size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Leaderboard
          </button>
        </div>
      </div>

      {!currentUser && (
        <div className="glass-panel" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>
              Sign in to unlock Friends, Jams &amp; Leaderboard
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
              Sync listening stats, add friends by username, and host live rooms.
            </div>
          </div>
          <button className="primary-btn" onClick={onOpenAuth}>
            <LogIn size={14} />
            Sign In / Register
          </button>
        </div>
      )}

      {tab === 'jams' && (
        !jamRoom ? (
          currentUser ? (
            <div style={{ maxWidth: 580 }}>
              {jamError && <div className="error-banner">{jamError}</div>}
              <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 5 }}>
                    Start a new Jam room
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 14 }}>
                    Get a 6-character code to invite friends and play in sync.
                  </div>
                  <button className="primary-btn" onClick={createJamRoom}>
                    <Radio size={15} />
                    Create Jam Room
                  </button>
                </div>

                <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 18 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 10 }}>
                    Join with a room code
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      joinJamRoom(roomCodeInput);
                    }}
                    style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}
                  >
                    <input
                      className="apple-input"
                      value={roomCodeInput}
                      onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                      placeholder="Enter 6-letter code"
                      maxLength={8}
                      style={{
                        borderRadius: 999,
                        maxWidth: 210,
                        letterSpacing: '0.12em',
                        fontWeight: 700,
                      }}
                    />
                    <button className="secondary-btn" type="submit">
                      Join Jam
                    </button>
                  </form>
                </div>
              </div>
            </div>
          ) : null
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12,
                padding: 20,
                borderRadius: 18,
                background: 'linear-gradient(135deg, var(--accent-soft), rgba(11,16,29,0.92))',
                border: '1px solid var(--accent-border)',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 999,
                      background: jamConnected ? 'var(--mint)' : 'var(--danger)',
                    }}
                  />
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                    {jamConnected ? 'Synced Live' : 'Reconnecting...'}
                  </span>
                </div>
                <h2 className="page-title" style={{ fontSize: 26, marginTop: 4 }}>
                  Room {jamRoom.code}
                </h2>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  className="secondary-btn"
                  onClick={() => {
                    void navigator.clipboard?.writeText(jamRoom.code);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  }}
                >
                  <Copy size={14} />
                  {copied ? 'Copied!' : 'Copy Code'}
                </button>
                <button className="secondary-btn" onClick={leaveJamRoom}>
                  <LogOut size={14} />
                  Leave Jam
                </button>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                gap: 18,
              }}
            >
              <section className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <h2 className="section-title" style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Users size={16} color="var(--accent)" />
                  Listeners ({jamRoom.members.length})
                </h2>
                <div className="chip-row" style={{ marginBottom: 4 }}>
                  {jamRoom.members.map((m) => (
                    <span
                      key={m.id}
                      className={`chip ${m.id === jamClientId ? 'active' : ''}`}
                    >
                      {m.isHost && <Crown size={12} />}
                      {m.name}
                      {m.id === jamClientId ? ' (You)' : ''}
                    </span>
                  ))}
                </div>

                <h3 style={{ margin: '6px 0 0', fontSize: 14, fontWeight: 600 }}>
                  Shared Queue ({jamRoom.playback.queue.length})
                </h3>
                {jamRoom.playback.queue.length === 0 ? (
                  <div className="empty-state" style={{ padding: 20 }}>
                    Play or queue any song to sync it with everyone in this room.
                  </div>
                ) : (
                  <div className="track-list" style={{ maxHeight: 340, overflowY: 'auto' }}>
                    {jamRoom.playback.queue.map((track, i) => (
                      <TrackRow
                        key={`${track.id}-${i}`}
                        track={track}
                        queue={jamRoom.playback.queue}
                      />
                    ))}
                  </div>
                )}
              </section>

              <section className="glass-panel" style={{ display: 'flex', flexDirection: 'column', height: 430 }}>
                <h2 className="section-title" style={{ fontSize: 16, marginBottom: 12 }}>
                  Live Chat
                </h2>
                <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 4 }}>
                  {jamRoom.messages.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        padding: '8px 11px',
                        borderRadius: 11,
                        background: m.senderId === 'system' ? 'var(--accent-soft)' : 'rgba(255,255,255,0.055)',
                        fontSize: 13,
                      }}
                    >
                      <strong style={{ color: m.senderId === 'system' ? 'var(--accent-bright)' : '#fff' }}>
                        {m.senderName}:{' '}
                      </strong>
                      <span style={{ color: 'var(--text-secondary)' }}>{m.text}</span>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatInput.trim()) return;
                    sendJamChat(chatInput);
                    setChatInput('');
                  }}
                  style={{ display: 'flex', gap: 8, marginTop: 12 }}
                >
                  <input
                    className="apple-input"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Message room..."
                    style={{ borderRadius: 999, height: 38 }}
                  />
                  <button className="primary-btn" type="submit" style={{ padding: '0 14px' }}>
                    <Send size={14} />
                  </button>
                </form>
              </section>
            </div>
          </div>
        )
      )}

      {tab === 'friends' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {currentUser && (
            <form onSubmit={handleSearchPeople} style={{ display: 'flex', gap: 10, maxWidth: 480 }}>
              <input
                className="apple-input"
                style={{ borderRadius: 999 }}
                placeholder="Find people by @username or display name..."
                value={peopleQuery}
                onChange={(e) => setPeopleQuery(e.target.value)}
              />
              <button className="primary-btn" type="submit" disabled={searchingPeople}>
                <Search size={14} />
                {searchingPeople ? 'Searching...' : 'Find'}
              </button>
            </form>
          )}

          {searchResults.length > 0 && (
            <section className="glass-panel">
              <h2 className="section-title" style={{ fontSize: 15, marginBottom: 12 }}>
                People Found
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {searchResults.map((u) => {
                  const av = getAvatarStyle(u.displayName || u.username);
                  return (
                    <div key={u.id} className="settings-row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <div className="lb-row-avatar" style={{ background: av.background }}>
                          {u.avatarUrl ? (
                            <img src={u.avatarUrl} alt={u.displayName} className="lb-avatar-img" />
                          ) : (
                            <span>{av.initials}</span>
                          )}
                          {u.nowPlaying && <span className="lb-live-dot" title="Listening now" />}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div className="settings-row-title">
                            {u.displayName}{' '}
                            <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                              @{u.username}
                            </span>
                          </div>
                          <div
                            className="settings-row-desc"
                            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                            title={u.bio || undefined}
                          >
                            {u.bio
                              ? `${u.bio} • ${u.totalPlays} plays`
                              : `${u.totalPlays} plays • ${formatHoursMinutes(u.totalListenSeconds)}`}
                          </div>
                        </div>
                      </div>
                      {friendIds.has(u.id) ? (
                        <button className="secondary-btn" onClick={() => void removeFriend(u.id)}>
                          <UserMinus size={14} />
                          Remove
                        </button>
                      ) : (
                        <button className="primary-btn" onClick={() => void addFriend(u.id)}>
                          <UserPlus size={14} />
                          Add Friend
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="glass-panel">
            <div className="section-header">
              <h2 className="section-title" style={{ fontSize: 16 }}>
                Your Friends ({friends.length})
              </h2>
              <button className="secondary-btn" onClick={() => void refreshSocial()} disabled={socialLoading}>
                <RefreshCw size={13} />
                Refresh
              </button>
            </div>

            {friends.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 16px' }}>
                No friends added yet. Search for a friend&apos;s username above to see what they&apos;re listening to live!
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {friends.map((fr) => {
                  const av = getAvatarStyle(fr.displayName || fr.username);
                  return (
                    <div
                      key={fr.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        padding: '10px 12px',
                        borderRadius: 12,
                        background: 'rgba(255,255,255,0.035)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <div className="lb-row-avatar" style={{ background: av.background }}>
                          {fr.avatarUrl ? (
                            <img src={fr.avatarUrl} alt={fr.displayName} className="lb-avatar-img" />
                          ) : (
                            <span>{av.initials}</span>
                          )}
                          {fr.nowPlaying && <span className="lb-live-dot" title="Listening now" />}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div className="track-title">
                            {fr.displayName}{' '}
                            <span style={{ color: 'var(--text-muted)', fontWeight: 500, fontSize: 12 }}>
                              @{fr.username}
                            </span>
                          </div>
                          <div className="track-artist" title={fr.bio || undefined}>
                            {fr.nowPlaying ? (
                              <span style={{ color: 'var(--accent-bright)' }}>
                                Listening to {fr.nowPlaying.title} — {fr.nowPlaying.artist}
                              </span>
                            ) : fr.bio ? (
                              `${fr.bio} • ${fr.totalPlays} plays`
                            ) : (
                              `${fr.totalPlays} plays • ${formatHoursMinutes(fr.totalListenSeconds)}`
                            )}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        {fr.nowPlaying?.trackId && (
                          <button
                            className="primary-btn"
                            style={{ padding: '6px 12px', fontSize: 12 }}
                            onClick={() => playFriendTrack(fr)}
                          >
                            <Play size={12} fill="currentColor" />
                            Play
                          </button>
                        )}
                        <button className="icon-btn" onClick={() => void removeFriend(fr.id)} title="Remove friend">
                          <UserMinus size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'leaderboard' && (() => {
        const myRankIndex = currentUser
          ? leaderboard.findIndex((u) => u.id === currentUser.id)
          : -1;
        const myEntry = myRankIndex >= 0 ? leaderboard[myRankIndex] : null;
        const aboveEntry = myRankIndex > 0 ? leaderboard[myRankIndex - 1] : null;
        const gapMins =
          myEntry && aboveEntry
            ? Math.max(
                1,
                Math.ceil((aboveEntry.totalListenSeconds - myEntry.totalListenSeconds) / 60)
              )
            : 0;

        const topMetric = Math.max(
          1,
          leaderboard[0]?.totalListenSeconds || leaderboard[0]?.totalPlays || 1
        );
        const useSecondsMetric = (leaderboard[0]?.totalListenSeconds ?? 0) > 0;

        const podiumSlots: Array<{
          rank: 1 | 2 | 3;
          entry: SocialUserEntry | undefined;
          tier: 'gold' | 'silver' | 'bronze';
        }> = [
          { rank: 2, entry: leaderboard[1], tier: 'silver' },
          { rank: 1, entry: leaderboard[0], tier: 'gold' },
          { rank: 3, entry: leaderboard[2], tier: 'bronze' },
        ];

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {myEntry && (
              <div className="lb-user-banner">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="lb-rank-pill">#{myRankIndex + 1}</span>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                      {myEntry.displayName}{' '}
                      <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                        @{myEntry.username}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {myRankIndex === 0
                        ? 'You are leading the SoneX Leaderboard right now!'
                        : `${gapMins.toLocaleString()} min behind #${myRankIndex} • Keep listening to climb`}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--accent-bright)' }}>
                    {formatTotalMinutes(myEntry.totalListenSeconds)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {myEntry.totalPlays} plays
                  </div>
                </div>
              </div>
            )}

            <section className="lb-hero-card">
              <div className="lb-hero-header">
                <div>
                  <h2 className="lb-hero-title">Community Rankings</h2>
                  <div className="lb-hero-sub">
                    {leaderboard.length} {leaderboard.length === 1 ? 'listener' : 'listeners'} ranked live • Listening time &amp; plays
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  {leaderboard.length > 0 && (
                    <div className="lb-top3-cluster" title="Top 3 Spotlight">
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginRight: 6 }}>
                        Top 3
                      </span>
                      <div className="lb-avatar-stack">
                        {leaderboard.slice(0, 3).map((top) => {
                          const av = getAvatarStyle(top.displayName || top.username);
                          return (
                            <span
                              key={top.id}
                              className="lb-stack-avatar"
                              style={{ background: av.background }}
                              title={`${top.displayName} (@${top.username})`}
                            >
                              {top.avatarUrl ? (
                                <img src={top.avatarUrl} alt={top.displayName} className="lb-avatar-img" />
                              ) : (
                                av.initials
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <button
                    className="secondary-btn"
                    onClick={() => void refreshSocial()}
                    disabled={socialLoading}
                  >
                    <RefreshCw size={13} />
                    Refresh
                  </button>
                </div>
              </div>

              {leaderboard.length === 0 ? (
                <div className="empty-state" style={{ padding: '44px 16px' }}>
                  No leaderboard entries yet. Sign in and play songs to claim #1 on the podium!
                </div>
              ) : (
                <div className="lb-podium-grid">
                  {podiumSlots.map(({ rank, entry, tier }) => {
                    if (!entry) {
                      return (
                        <div key={rank} className={`lb-podium-col tier-${tier} is-empty`}>
                          <div className="lb-podium-user">
                            <div className={`lb-podium-avatar tier-${tier} empty`}>
                              <span>?</span>
                            </div>
                            <div className="lb-podium-name" style={{ color: 'var(--text-muted)' }}>
                              Open Spot
                            </div>
                            <div className="lb-podium-handle">Claim #{rank}</div>
                          </div>
                          <div className={`lb-pedestal tier-${tier}`}>
                            <span className="lb-pedestal-num">{rank}</span>
                          </div>
                        </div>
                      );
                    }

                    const av = getAvatarStyle(entry.displayName || entry.username);
                    const isSelf = entry.id === currentUser?.id;
                    const isFriend = friendIds.has(entry.id);

                    return (
                      <div key={entry.id} className={`lb-podium-col tier-${tier}`}>
                        <div className="lb-podium-user">
                          {rank === 1 && (
                            <div className="lb-crown">
                              <Crown size={22} fill="#fbbf24" color="#fbbf24" />
                            </div>
                          )}

                          <div
                            className={`lb-podium-avatar tier-${tier}`}
                            style={{ background: av.background }}
                            title={entry.bio || `${entry.displayName} (@${entry.username})`}
                          >
                            {entry.avatarUrl ? (
                              <img src={entry.avatarUrl} alt={entry.displayName} className="lb-avatar-img" />
                            ) : (
                              <span>{av.initials}</span>
                            )}
                            {entry.nowPlaying && <span className="lb-live-dot" title="Listening now" />}
                          </div>

                          <div className="lb-podium-name-row">
                            <span className="lb-podium-name">{entry.displayName}</span>
                            {isSelf && <span className="lb-badge you">You</span>}
                          </div>

                          <div className="lb-podium-handle" title={entry.bio || undefined}>
                            @{entry.username}
                          </div>

                          <div className="lb-podium-stat">
                            {formatTotalMinutes(entry.totalListenSeconds)}
                            <span style={{ opacity: 0.6, fontWeight: 500 }}>
                              {' '}
                              • {entry.totalPlays} plays
                            </span>
                          </div>

                          {entry.nowPlaying && (
                            <button
                              type="button"
                              className="lb-now-pill"
                              onClick={() => playFriendTrack(entry)}
                              title={`Play ${entry.nowPlaying.title}`}
                            >
                              <Play size={10} fill="currentColor" />
                              <span className="lb-now-pill-text">{entry.nowPlaying.title}</span>
                            </button>
                          )}

                          {!isSelf && !isFriend && currentUser && (
                            <button
                              type="button"
                              className="lb-mini-friend-btn"
                              onClick={() => void addFriend(entry.id)}
                            >
                              <UserPlus size={11} />
                              Add Friend
                            </button>
                          )}
                        </div>

                        <div className={`lb-pedestal tier-${tier}`}>
                          <span className="lb-pedestal-num">{rank}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {leaderboard.length > 3 && (
              <section className="glass-panel" style={{ padding: '12px 16px' }}>
                <div className="lb-list">
                  {leaderboard.slice(3).map((entry, offsetIdx) => {
                    const rank = offsetIdx + 4;
                    const av = getAvatarStyle(entry.displayName || entry.username);
                    const isSelf = entry.id === currentUser?.id;
                    const isFriend = friendIds.has(entry.id);
                    const metric = useSecondsMetric ? entry.totalListenSeconds : entry.totalPlays;
                    const pct = Math.min(100, Math.max(4, (metric / topMetric) * 100));

                    return (
                      <div
                        key={entry.id}
                        className={`lb-list-row ${isSelf ? 'is-self' : ''}`}
                      >
                        <div className="lb-row-rank">{rank}</div>

                        <div className="lb-row-user">
                          <div className="lb-row-avatar" style={{ background: av.background }}>
                            {entry.avatarUrl ? (
                              <img src={entry.avatarUrl} alt={entry.displayName} className="lb-avatar-img" />
                            ) : (
                              <span>{av.initials}</span>
                            )}
                            {entry.nowPlaying && <span className="lb-live-dot" />}
                          </div>

                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span className="track-title" style={{ fontSize: 13.5 }}>
                                {entry.displayName}
                              </span>
                              {isSelf && <span className="lb-badge you">You</span>}
                              {rank <= 10 && <span className="lb-badge top">Top 10</span>}
                              {entry.nowPlaying && <span className="lb-badge live">Live</span>}
                            </div>
                            <div className="track-artist" style={{ fontSize: 12 }} title={entry.bio || undefined}>
                              @{entry.username}
                              {entry.nowPlaying
                                ? ` • Listening to ${entry.nowPlaying.title}`
                                : entry.bio
                                  ? ` • ${entry.bio}`
                                  : ''}
                            </div>
                          </div>
                        </div>

                        <div className="lb-row-metrics">
                          <div className="lb-progress-track">
                            <div
                              className="lb-progress-fill"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="lb-row-time">
                            <span>{formatTotalMinutes(entry.totalListenSeconds)}</span>
                            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 500 }}>
                              {entry.totalPlays} plays
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: 6, minWidth: 32, justifyContent: 'flex-end' }}>
                            {entry.nowPlaying?.trackId && (
                              <button
                                className="icon-btn"
                                onClick={() => playFriendTrack(entry)}
                                title={`Play ${entry.nowPlaying.title}`}
                              >
                                <Play size={13} fill="currentColor" />
                              </button>
                            )}
                            {!isSelf && !isFriend && currentUser && (
                              <button
                                className="icon-btn"
                                onClick={() => void addFriend(entry.id)}
                                title="Add friend"
                              >
                                <UserPlus size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        );
      })()}
    </div>
  );
}

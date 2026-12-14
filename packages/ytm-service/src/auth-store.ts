import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  normalizeUsername,
  type AuthSession,
  type Playlist,
  type SocialUserEntry,
  type Track,
  type UserLibrarySnapshot,
  type UserProfile,
} from '@player/core';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export class AuthStore {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS user_libraries (
        user_id TEXT PRIMARY KEY,
        liked_json TEXT NOT NULL,
        playlists_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS user_social_stats (
        user_id TEXT PRIMARY KEY,
        total_plays INTEGER NOT NULL DEFAULT 0,
        total_listen_seconds INTEGER NOT NULL DEFAULT 0,
        now_playing_json TEXT,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS friendships (
        user_id TEXT NOT NULL,
        friend_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, friend_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (friend_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);
    for (const ddl of [
      'ALTER TABLE users ADD COLUMN bio TEXT',
      'ALTER TABLE users ADD COLUMN avatar_url TEXT',
      'ALTER TABLE users ADD COLUMN name_updated_at INTEGER',
      'ALTER TABLE users ADD COLUMN username_updated_at INTEGER',
      'ALTER TABLE user_libraries ADD COLUMN state_json TEXT',
    ]) {
      try {
        this.db.exec(ddl);
      } catch {
        // Column already exists
      }
    }
  }

  checkUsernameAvailability(
    rawUsername: string,
    excludeUserId?: string
  ): { available: boolean; normalized: string; reason?: string } {
    const normalized = normalizeUsername(rawUsername ?? '');
    if (normalized.length < 3 || normalized.length > 24) {
      return {
        available: false,
        normalized,
        reason: 'Use 3–24 lowercase letters, numbers, or underscores.',
      };
    }
    const existing = excludeUserId
      ? (this.db
          .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
          .get(normalized, excludeUserId) as { id: string } | undefined)
      : (this.db
          .prepare('SELECT id FROM users WHERE username = ?')
          .get(normalized) as { id: string } | undefined);
    if (existing) {
      return {
        available: false,
        normalized,
        reason: `@${normalized} is already taken.`,
      };
    }
    return { available: true, normalized };
  }

  register(input: {
    username: string;
    displayName?: string;
    email: string;
    password: string;
  }): AuthSession {
    const username = normalizeUsername(input.username ?? '');
    const email = (input.email ?? '').trim().toLowerCase();
    const password = input.password ?? '';
    const displayName = (input.displayName ?? '').trim().slice(0, 40) || username;

    if (username.length < 3) {
      throw new Error('Username must be at least 3 letters or numbers.');
    }
    if (!email.includes('@') || !email.includes('.')) {
      throw new Error('Please enter a valid email address.');
    }
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    const existingUser = this.db
      .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
      .get(username, email) as { id: string } | undefined;

    if (existingUser) {
      throw new Error('An account with that username or email already exists.');
    }

    const id = crypto.randomUUID();
    const createdAt = Date.now();
    const passwordHash = hashPassword(password);

    this.db
      .prepare(
        'INSERT INTO users (id, username, display_name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, username, displayName, email, passwordHash, createdAt);

    this.db
      .prepare(
        'INSERT INTO user_libraries (user_id, liked_json, playlists_json, updated_at) VALUES (?, ?, ?, ?)'
      )
      .run(id, '[]', '[]', createdAt);

    const user: UserProfile = {
      id,
      username,
      displayName,
      email,
      createdAt,
    };

    return this.createSession(user);
  }

  login(input: { identifier: string; password: string }): AuthSession {
    const rawId = (input.identifier ?? '').trim().toLowerCase();
    const password = input.password ?? '';

    if (!rawId || !password) {
      throw new Error('Enter your username or email and password.');
    }

    const row = this.db
      .prepare(
        'SELECT id, username, display_name, email, bio, avatar_url, name_updated_at, username_updated_at, password_hash, created_at FROM users WHERE email = ? OR username = ?'
      )
      .get(rawId, normalizeUsername(rawId)) as
      | {
          id: string;
          username: string;
          display_name: string;
          email: string;
          bio?: string | null;
          avatar_url?: string | null;
          name_updated_at?: number | null;
          username_updated_at?: number | null;
          password_hash: string;
          created_at: number;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new Error('Invalid username/email or password.');
    }

    const user: UserProfile = {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      email: row.email,
      bio: row.bio ?? undefined,
      avatarUrl: row.avatar_url ?? undefined,
      nameUpdatedAt: row.name_updated_at ?? undefined,
      usernameUpdatedAt: row.username_updated_at ?? undefined,
      createdAt: row.created_at,
    };

    return this.createSession(user);
  }

  private createSession(user: UserProfile): AuthSession {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    this.db
      .prepare(
        'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
      )
      .run(token, user.id, now, now + SESSION_TTL_MS);
    return { token, user };
  }

  getUserByToken(token: string | undefined): UserProfile | null {
    if (!token) return null;
    const row = this.db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.email, u.bio, u.avatar_url, u.name_updated_at, u.username_updated_at, u.created_at, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token) as
      | {
          id: string;
          username: string;
          display_name: string;
          email: string;
          bio?: string | null;
          avatar_url?: string | null;
          name_updated_at?: number | null;
          username_updated_at?: number | null;
          created_at: number;
          expires_at: number;
        }
      | undefined;

    if (!row) return null;
    if (row.expires_at < Date.now()) {
      this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return null;
    }

    return {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      email: row.email,
      bio: row.bio ?? undefined,
      avatarUrl: row.avatar_url ?? undefined,
      nameUpdatedAt: row.name_updated_at ?? undefined,
      usernameUpdatedAt: row.username_updated_at ?? undefined,
      createdAt: row.created_at,
    };
  }

  updateProfile(
    userId: string,
    patch: { username?: string; displayName?: string; bio?: string; avatarUrl?: string | null }
  ): UserProfile {
    const row = this.db
      .prepare(
        'SELECT id, username, display_name, email, bio, avatar_url, name_updated_at, username_updated_at, created_at FROM users WHERE id = ?'
      )
      .get(userId) as
      | {
          id: string;
          username: string;
          display_name: string;
          email: string;
          bio?: string | null;
          avatar_url?: string | null;
          name_updated_at?: number | null;
          username_updated_at?: number | null;
          created_at: number;
        }
      | undefined;
    if (!row) throw new Error('Account not found.');

    let nextUsername = row.username;
    let nextUsernameUpdatedAt = row.username_updated_at ?? null;
    if (patch.username !== undefined) {
      const normalized = normalizeUsername(patch.username);
      if (normalized.length < 3 || normalized.length > 24) {
        throw new Error('Username must be 3–24 letters, numbers, or underscores.');
      }
      if (normalized !== row.username) {
        const conflict = this.db
          .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
          .get(normalized, userId) as { id: string } | undefined;
        if (conflict) {
          throw new Error(`@${normalized} is already taken.`);
        }
        nextUsername = normalized;
        nextUsernameUpdatedAt = Date.now();
      }
    }

    const nextDisplayName =
      patch.displayName !== undefined
        ? patch.displayName.trim().slice(0, 40) || row.display_name
        : row.display_name;
    const nextBio =
      patch.bio !== undefined ? patch.bio.trim().slice(0, 160) : (row.bio ?? '');
    const nextAvatar =
      patch.avatarUrl === null
        ? null
        : patch.avatarUrl !== undefined
          ? patch.avatarUrl
          : (row.avatar_url ?? null);
    const nextNameUpdatedAt =
      patch.displayName !== undefined && nextDisplayName !== row.display_name
        ? Date.now()
        : (row.name_updated_at ?? null);

    this.db
      .prepare(
        'UPDATE users SET username = ?, display_name = ?, bio = ?, avatar_url = ?, name_updated_at = ?, username_updated_at = ? WHERE id = ?'
      )
      .run(
        nextUsername,
        nextDisplayName,
        nextBio,
        nextAvatar,
        nextNameUpdatedAt,
        nextUsernameUpdatedAt,
        userId
      );

    return {
      id: row.id,
      username: nextUsername,
      displayName: nextDisplayName,
      email: row.email,
      bio: nextBio || undefined,
      avatarUrl: nextAvatar ?? undefined,
      nameUpdatedAt: nextNameUpdatedAt ?? undefined,
      usernameUpdatedAt: nextUsernameUpdatedAt ?? undefined,
      createdAt: row.created_at,
    };
  }

  changePassword(userId: string, currentPassword: string, newPassword: string): void {
    const row = this.db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(userId) as { password_hash: string } | undefined;
    if (!row || !verifyPassword(currentPassword ?? '', row.password_hash)) {
      throw new Error('Current password is incorrect.');
    }
    if (!newPassword || newPassword.length < 8) {
      throw new Error('New password must be at least 8 characters.');
    }
    const nextHash = hashPassword(newPassword);
    this.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, userId);
  }

  deleteAccount(userId: string, password: string): void {
    const row = this.db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(userId) as { password_hash: string } | undefined;
    if (!row || !verifyPassword(password ?? '', row.password_hash)) {
      throw new Error('Password confirmation failed.');
    }
    this.db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  }

  logout(token: string | undefined): void {
    if (!token) return;
    this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }

  getLibrary(userId: string): UserLibrarySnapshot {
    const row = this.db
      .prepare('SELECT liked_json, playlists_json, state_json FROM user_libraries WHERE user_id = ?')
      .get(userId) as
      | { liked_json: string; playlists_json: string; state_json?: string | null }
      | undefined;

    if (!row) {
      return { likedTracks: [], playlists: [] };
    }
    try {
      const extra = row.state_json
        ? (JSON.parse(row.state_json) as Omit<UserLibrarySnapshot, 'likedTracks' | 'playlists'>)
        : {};
      return {
        likedTracks: JSON.parse(row.liked_json) as Track[],
        playlists: JSON.parse(row.playlists_json) as Playlist[],
        ...(extra.appPrefs ? { appPrefs: extra.appPrefs } : {}),
        ...(extra.audioSettings ? { audioSettings: extra.audioSettings } : {}),
        ...(Array.isArray(extra.recentTracks) ? { recentTracks: extra.recentTracks } : {}),
        ...(Array.isArray(extra.recentSearches) ? { recentSearches: extra.recentSearches } : {}),
        ...(extra.listeningStats ? { listeningStats: extra.listeningStats } : {}),
        ...(extra.playbackState !== undefined ? { playbackState: extra.playbackState } : {}),
      };
    } catch {
      return { likedTracks: [], playlists: [] };
    }
  }

  saveLibrary(userId: string, snapshot: UserLibrarySnapshot): UserLibrarySnapshot {
    const likedJson = JSON.stringify(snapshot.likedTracks ?? []);
    const playlistsJson = JSON.stringify(snapshot.playlists ?? []);
    const existing = this.getLibrary(userId);
    const mergedExtra = {
      appPrefs: snapshot.appPrefs ?? existing.appPrefs,
      audioSettings: snapshot.audioSettings ?? existing.audioSettings,
      recentTracks: snapshot.recentTracks ?? existing.recentTracks,
      recentSearches: snapshot.recentSearches ?? existing.recentSearches,
      listeningStats: snapshot.listeningStats ?? existing.listeningStats,
      playbackState:
        snapshot.playbackState !== undefined ? snapshot.playbackState : existing.playbackState,
    };
    const stateJson = JSON.stringify(mergedExtra);
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO user_libraries (user_id, liked_json, playlists_json, state_json, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           liked_json = excluded.liked_json,
           playlists_json = excluded.playlists_json,
           state_json = excluded.state_json,
           updated_at = excluded.updated_at`
      )
      .run(userId, likedJson, playlistsJson, stateJson, now);
    return {
      likedTracks: snapshot.likedTracks ?? [],
      playlists: snapshot.playlists ?? [],
      ...(mergedExtra.appPrefs ? { appPrefs: mergedExtra.appPrefs } : {}),
      ...(mergedExtra.audioSettings ? { audioSettings: mergedExtra.audioSettings } : {}),
      ...(mergedExtra.recentTracks ? { recentTracks: mergedExtra.recentTracks } : {}),
      ...(mergedExtra.recentSearches ? { recentSearches: mergedExtra.recentSearches } : {}),
      ...(mergedExtra.listeningStats ? { listeningStats: mergedExtra.listeningStats } : {}),
      ...(mergedExtra.playbackState !== undefined
        ? { playbackState: mergedExtra.playbackState }
        : {}),
    };
  }

  savePlaybackState(
    userId: string,
    playbackState: UserLibrarySnapshot['playbackState']
  ): void {
    const existing = this.getLibrary(userId);
    const nextExtra = {
      appPrefs: existing.appPrefs,
      audioSettings: existing.audioSettings,
      recentTracks: existing.recentTracks,
      recentSearches: existing.recentSearches,
      listeningStats: existing.listeningStats,
      playbackState: playbackState ?? null,
    };
    const stateJson = JSON.stringify(nextExtra);
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO user_libraries (user_id, liked_json, playlists_json, state_json, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           state_json = excluded.state_json,
           updated_at = excluded.updated_at`
      )
      .run(
        userId,
        JSON.stringify(existing.likedTracks ?? []),
        JSON.stringify(existing.playlists ?? []),
        stateJson,
        now
      );
  }

  syncSocialStatus(
    userId: string,
    payload: {
      totalPlays: number;
      totalListenSeconds: number;
      nowPlaying?: { trackId?: string; title: string; artist: string; thumbnailUrl?: string } | null;
    }
  ): void {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO user_social_stats (user_id, total_plays, total_listen_seconds, now_playing_json, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           total_plays = MAX(user_social_stats.total_plays, excluded.total_plays),
           total_listen_seconds = MAX(user_social_stats.total_listen_seconds, excluded.total_listen_seconds),
           now_playing_json = excluded.now_playing_json,
           updated_at = excluded.updated_at`
      )
      .run(
        userId,
        Math.max(0, Math.floor(payload.totalPlays || 0)),
        Math.max(0, Math.floor(payload.totalListenSeconds || 0)),
        payload.nowPlaying ? JSON.stringify(payload.nowPlaying) : null,
        now
      );
  }

  private mapSocialRow(row: {
    id: string;
    username: string;
    display_name: string;
    bio?: string | null;
    avatar_url?: string | null;
    total_plays: number | null;
    total_listen_seconds: number | null;
    now_playing_json: string | null;
    updated_at: number | null;
  }): SocialUserEntry {
    let nowPlaying: SocialUserEntry['nowPlaying'] = null;
    if (row.now_playing_json) {
      try {
        nowPlaying = JSON.parse(row.now_playing_json) as SocialUserEntry['nowPlaying'];
      } catch {
        nowPlaying = null;
      }
    }
    return {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url ?? undefined,
      bio: row.bio ?? undefined,
      totalPlays: row.total_plays ?? 0,
      totalListenSeconds: row.total_listen_seconds ?? 0,
      nowPlaying,
      updatedAt: row.updated_at ?? 0,
    };
  }

  getLeaderboard(limit = 25): SocialUserEntry[] {
    const rows = this.db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.bio, u.avatar_url,
                s.total_plays, s.total_listen_seconds, s.now_playing_json, s.updated_at
         FROM users u
         LEFT JOIN user_social_stats s ON s.user_id = u.id
         ORDER BY COALESCE(s.total_plays, 0) DESC, COALESCE(s.total_listen_seconds, 0) DESC, u.created_at ASC
         LIMIT ?`
      )
      .all(limit) as Array<{
      id: string;
      username: string;
      display_name: string;
      bio?: string | null;
      avatar_url?: string | null;
      total_plays: number | null;
      total_listen_seconds: number | null;
      now_playing_json: string | null;
      updated_at: number | null;
    }>;
    return rows.map((r) => this.mapSocialRow(r));
  }

  searchUsers(query: string, excludeUserId?: string): SocialUserEntry[] {
    const q = `%${query.trim().toLowerCase()}%`;
    if (!query.trim()) return [];
    const rows = this.db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.bio, u.avatar_url,
                s.total_plays, s.total_listen_seconds, s.now_playing_json, s.updated_at
         FROM users u
         LEFT JOIN user_social_stats s ON s.user_id = u.id
         WHERE (LOWER(u.username) LIKE ? OR LOWER(u.display_name) LIKE ?)
           AND u.id != ?
         LIMIT 20`
      )
      .all(q, q, excludeUserId ?? '') as Array<{
      id: string;
      username: string;
      display_name: string;
      bio?: string | null;
      avatar_url?: string | null;
      total_plays: number | null;
      total_listen_seconds: number | null;
      now_playing_json: string | null;
      updated_at: number | null;
    }>;
    return rows.map((r) => this.mapSocialRow(r));
  }

  getFriends(userId: string): SocialUserEntry[] {
    const rows = this.db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.bio, u.avatar_url,
                s.total_plays, s.total_listen_seconds, s.now_playing_json, s.updated_at
         FROM friendships f
         JOIN users u ON u.id = f.friend_id
         LEFT JOIN user_social_stats s ON s.user_id = u.id
         WHERE f.user_id = ?
         ORDER BY COALESCE(s.updated_at, 0) DESC, u.display_name ASC`
      )
      .all(userId) as Array<{
      id: string;
      username: string;
      display_name: string;
      bio?: string | null;
      avatar_url?: string | null;
      total_plays: number | null;
      total_listen_seconds: number | null;
      now_playing_json: string | null;
      updated_at: number | null;
    }>;
    return rows.map((r) => this.mapSocialRow(r));
  }

  addFriend(userId: string, friendId: string): void {
    if (!friendId || userId === friendId) return;
    this.db
      .prepare(
        'INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)'
      )
      .run(userId, friendId, Date.now());
  }

  removeFriend(userId: string, friendId: string): void {
    this.db
      .prepare('DELETE FROM friendships WHERE user_id = ? AND friend_id = ?')
      .run(userId, friendId);
  }
}

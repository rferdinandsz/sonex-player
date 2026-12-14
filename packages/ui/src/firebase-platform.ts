import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  OAuthProvider,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updatePassword,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  enqueueTrack,
  normalizeJamCode,
  normalizeUsername,
  type FirebaseClientConfig,
  type JamChatMessage,
  type JamMember,
  type JamPlaybackState,
  type JamRoomSnapshot,
  type LastPlaybackSnapshot,
  type Playlist,
  type ReleaseManifest,
  type SocialUserEntry,
  type Track,
  type UserLibrarySnapshot,
  type UserProfile,
} from '@player/core';

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function readFirebaseConfigFromEnv(
  env: Record<string, string | undefined> | undefined
): FirebaseClientConfig | null {
  if (!env) return null;
  const apiKey = env.VITE_FIREBASE_API_KEY?.trim();
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = env.VITE_FIREBASE_PROJECT_ID?.trim();
  const appId = env.VITE_FIREBASE_APP_ID?.trim();
  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }
  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
    appId,
  };
}

function generateJamCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function friendlyFirebaseError(err: unknown): Error {
  const code = (err as { code?: string })?.code ?? '';
  if (code === 'auth/email-already-in-use') {
    return new Error('An account with that email already exists.');
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return new Error('Invalid email/username or password.');
  }
  if (code === 'auth/weak-password') {
    return new Error('Password must be at least 6 characters.');
  }
  if (code === 'auth/invalid-email') {
    return new Error('Please enter a valid email address.');
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error('Sign-in popup was closed before completing.');
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return new Error('An account already exists with this email using another sign-in method.');
  }
  return err instanceof Error ? err : new Error('Firebase request failed.');
}

export class FirebasePlatformClient {
  private readonly app: FirebaseApp;
  private readonly auth: Auth;
  private readonly db: Firestore;

  constructor(config: FirebaseClientConfig) {
    this.app = getApps().length > 0 ? getApps()[0]! : initializeApp(config);
    this.auth = getAuth(this.app);
    this.db = getFirestore(this.app);
  }

  private async ensureOAuthProfile(fbUser: User): Promise<UserProfile> {
    const userRef = doc(this.db, 'users', fbUser.uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const baseName = normalizeUsername(
      fbUser.email?.split('@')[0] || fbUser.displayName || 'listener'
    );
    let username = baseName.length >= 3 ? baseName : `user_${fbUser.uid.slice(0, 6).toLowerCase()}`;
    const unameSnap = await getDoc(doc(this.db, 'usernames', username));
    if (unameSnap.exists()) {
      username = `${username.slice(0, 17)}_${fbUser.uid.slice(0, 5).toLowerCase()}`;
    }

    const profile: UserProfile = {
      id: fbUser.uid,
      username,
      displayName: fbUser.displayName || username,
      email: fbUser.email || '',
      ...(fbUser.photoURL ? { avatarUrl: fbUser.photoURL } : {}),
      createdAt: Date.now(),
    };

    await Promise.all([
      setDoc(userRef, profile),
      setDoc(doc(this.db, 'usernames', username), {
        uid: fbUser.uid,
        email: profile.email,
      }),
      setDoc(
        doc(this.db, 'socialProfiles', fbUser.uid),
        {
          id: fbUser.uid,
          username: profile.username,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl || '',
          bio: '',
          totalPlays: 0,
          totalListenSeconds: 0,
          nowPlaying: null,
          updatedAt: Date.now(),
        },
        { merge: true }
      ),
    ]);

    return profile;
  }

  subscribeAuth(callback: (user: UserProfile | null) => void): () => void {
    void getRedirectResult(this.auth)
      .then((res) => {
        if (res?.user) {
          return this.ensureOAuthProfile(res.user);
        }
        return undefined;
      })
      .catch(() => undefined);

    return onAuthStateChanged(this.auth, async (fbUser) => {
      if (!fbUser) {
        callback(null);
        return;
      }
      try {
        const profile = await this.ensureOAuthProfile(fbUser);
        callback(profile);
        return;
      } catch {
        // Fallback to Firebase Auth profile
      }

      callback({
        id: fbUser.uid,
        username: normalizeUsername(fbUser.email?.split('@')[0] ?? 'user'),
        displayName: fbUser.displayName || 'Listener',
        email: fbUser.email || '',
        createdAt: Date.now(),
      });
    });
  }

  async loginWithProvider(providerType: 'google' | 'apple'): Promise<UserProfile> {
    const provider =
      providerType === 'google'
        ? (() => {
            const p = new GoogleAuthProvider();
            p.setCustomParameters({ prompt: 'select_account' });
            return p;
          })()
        : (() => {
            const p = new OAuthProvider('apple.com');
            p.addScope('email');
            p.addScope('name');
            return p;
          })();

    try {
      const cred = await signInWithPopup(this.auth, provider);
      return await this.ensureOAuthProfile(cred.user);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(this.auth, provider);
        throw new Error('Redirecting to sign in...');
      }
      throw friendlyFirebaseError(err);
    }
  }

  async register(input: {
    username: string;
    displayName?: string;
    email: string;
    password: string;
  }): Promise<UserProfile> {
    const username = normalizeUsername(input.username ?? '');
    const email = (input.email ?? '').trim().toLowerCase();
    const displayName = (input.displayName ?? '').trim().slice(0, 40) || username;

    if (username.length < 3) {
      throw new Error('Username must be at least 3 letters or numbers.');
    }

    try {
      const unameSnap = await getDoc(doc(this.db, 'usernames', username));
      if (unameSnap.exists()) {
        throw new Error('That username is already taken.');
      }

      const cred = await createUserWithEmailAndPassword(this.auth, email, input.password);
      await updateProfile(cred.user, { displayName });

      const profile: UserProfile = {
        id: cred.user.uid,
        username,
        displayName,
        email,
        createdAt: Date.now(),
      };

      await Promise.all([
        setDoc(doc(this.db, 'users', cred.user.uid), profile),
        setDoc(doc(this.db, 'usernames', username), {
          uid: cred.user.uid,
          email,
        }),
        setDoc(
          doc(this.db, 'socialProfiles', cred.user.uid),
          {
            id: cred.user.uid,
            username: profile.username,
            displayName: profile.displayName,
            avatarUrl: '',
            bio: '',
            totalPlays: 0,
            totalListenSeconds: 0,
            nowPlaying: null,
            updatedAt: Date.now(),
          },
          { merge: true }
        ),
      ]);

      return profile;
    } catch (err) {
      throw friendlyFirebaseError(err);
    }
  }

  async login(input: { identifier: string; password: string }): Promise<UserProfile> {
    const raw = (input.identifier ?? '').trim().toLowerCase();
    if (!raw || !input.password) {
      throw new Error('Enter your username or email and password.');
    }

    try {
      let email = raw;
      if (!raw.includes('@')) {
        const uname = normalizeUsername(raw);
        const snap = await getDoc(doc(this.db, 'usernames', uname));
        if (!snap.exists()) {
          throw new Error('Invalid username/email or password.');
        }
        email = (snap.data() as { email: string }).email;
      }

      const cred = await signInWithEmailAndPassword(this.auth, email, input.password);
      const userSnap = await getDoc(doc(this.db, 'users', cred.user.uid));
      if (userSnap.exists()) {
        return userSnap.data() as UserProfile;
      }
      return {
        id: cred.user.uid,
        username: normalizeUsername(email.split('@')[0] ?? 'user'),
        displayName: cred.user.displayName || 'Listener',
        email,
        createdAt: Date.now(),
      };
    } catch (err) {
      throw friendlyFirebaseError(err);
    }
  }

  async logout(): Promise<void> {
    await signOut(this.auth);
  }

  async pullLibrary(uid: string): Promise<UserLibrarySnapshot> {
    const snap = await getDoc(doc(this.db, 'libraries', uid));
    if (!snap.exists()) {
      return { likedTracks: [], playlists: [] };
    }
    const data = snap.data() as Partial<UserLibrarySnapshot>;
    return {
      likedTracks: (data.likedTracks ?? []) as Track[],
      playlists: (data.playlists ?? []) as Playlist[],
      ...(data.appPrefs ? { appPrefs: data.appPrefs } : {}),
      ...(data.audioSettings ? { audioSettings: data.audioSettings } : {}),
      ...(Array.isArray(data.recentTracks) ? { recentTracks: data.recentTracks } : {}),
      ...(Array.isArray(data.recentSearches) ? { recentSearches: data.recentSearches } : {}),
      ...(data.listeningStats ? { listeningStats: data.listeningStats } : {}),
      ...(data.playbackState !== undefined ? { playbackState: data.playbackState } : {}),
    };
  }

  async pushLibrary(uid: string, snapshot: UserLibrarySnapshot): Promise<void> {
    await setDoc(
      doc(this.db, 'libraries', uid),
      stripUndefinedDeep({
        likedTracks: snapshot.likedTracks,
        playlists: snapshot.playlists,
        ...(snapshot.appPrefs ? { appPrefs: snapshot.appPrefs } : {}),
        ...(snapshot.audioSettings ? { audioSettings: snapshot.audioSettings } : {}),
        ...(snapshot.recentTracks ? { recentTracks: snapshot.recentTracks } : {}),
        ...(snapshot.recentSearches ? { recentSearches: snapshot.recentSearches } : {}),
        ...(snapshot.listeningStats ? { listeningStats: snapshot.listeningStats } : {}),
        ...(snapshot.playbackState !== undefined
          ? { playbackState: snapshot.playbackState }
          : {}),
        updatedAt: Date.now(),
      }),
      { merge: true }
    );
  }

  async pushPlaybackState(uid: string, playbackState: LastPlaybackSnapshot | null): Promise<void> {
    await setDoc(
      doc(this.db, 'libraries', uid),
      stripUndefinedDeep({
        playbackState,
        updatedAt: Date.now(),
      }),
      { merge: true }
    );
  }

  subscribeLibrary(
    uid: string,
    onChange: (snapshot: UserLibrarySnapshot, hasPendingWrites: boolean) => void
  ): Unsubscribe {
    return onSnapshot(doc(this.db, 'libraries', uid), (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Partial<UserLibrarySnapshot>;
      onChange(
        {
          likedTracks: (data.likedTracks ?? []) as Track[],
          playlists: (data.playlists ?? []) as Playlist[],
          ...(data.appPrefs ? { appPrefs: data.appPrefs } : {}),
          ...(data.audioSettings ? { audioSettings: data.audioSettings } : {}),
          ...(Array.isArray(data.recentTracks) ? { recentTracks: data.recentTracks } : {}),
          ...(Array.isArray(data.recentSearches) ? { recentSearches: data.recentSearches } : {}),
          ...(data.listeningStats ? { listeningStats: data.listeningStats } : {}),
          ...(data.playbackState !== undefined ? { playbackState: data.playbackState } : {}),
        },
        snap.metadata.hasPendingWrites
      );
    });
  }

  async createJamRoom(
    user: UserProfile,
    initialPlayback: JamPlaybackState,
    onRoom: (room: JamRoomSnapshot | null) => void
  ): Promise<{ code: string; unsubscribe: () => void }> {
    const code = generateJamCode();
    const roomRef = doc(this.db, 'jams', code);
    const member: JamMember = {
      id: user.id,
      name: user.displayName,
      isHost: true,
    };

    await setDoc(roomRef, {
      code,
      hostId: user.id,
      members: [member],
      playback: {
        ...initialPlayback,
        updatedAt: Date.now(),
      },
    });

    await addDoc(collection(this.db, 'jams', code, 'messages'), {
      senderId: 'system',
      senderName: 'Jam',
      text: `${user.displayName} started the Jam room (${code}).`,
      timestamp: Date.now(),
      createdAt: serverTimestamp(),
    });

    const unsubscribe = this.subscribeJamRoom(code, onRoom);
    return { code, unsubscribe };
  }

  async joinJamRoom(
    rawCode: string,
    user: UserProfile,
    onRoom: (room: JamRoomSnapshot | null) => void
  ): Promise<{ code: string; unsubscribe: () => void }> {
    const code = normalizeJamCode(rawCode);
    if (!code) throw new Error('Enter a valid room code.');

    const roomRef = doc(this.db, 'jams', code);
    const snap = await getDoc(roomRef);
    if (!snap.exists()) {
      throw new Error(`Jam room "${code}" not found.`);
    }

    const data = snap.data() as { members?: JamMember[] };
    const existingMembers = data.members ?? [];
    const nextMembers: JamMember[] = existingMembers.some((m) => m.id === user.id)
      ? existingMembers
      : [...existingMembers, { id: user.id, name: user.displayName, isHost: false }];

    await updateDoc(roomRef, { members: nextMembers });
    await addDoc(collection(this.db, 'jams', code, 'messages'), {
      senderId: 'system',
      senderName: 'Jam',
      text: `${user.displayName} joined the Jam.`,
      timestamp: Date.now(),
      createdAt: serverTimestamp(),
    });

    const unsubscribe = this.subscribeJamRoom(code, onRoom);
    return { code, unsubscribe };
  }

  private subscribeJamRoom(
    code: string,
    onRoom: (room: JamRoomSnapshot | null) => void
  ): () => void {
    let latestRoom: Omit<JamRoomSnapshot, 'messages'> | null = null;
    let latestMessages: JamChatMessage[] = [];

    const emit = () => {
      if (!latestRoom) {
        onRoom(null);
        return;
      }
      onRoom({
        ...latestRoom,
        messages: latestMessages,
      });
    };

    const unsubRoom = onSnapshot(doc(this.db, 'jams', code), (snap) => {
      if (!snap.exists()) {
        latestRoom = null;
        emit();
        return;
      }
      const d = snap.data() as Omit<JamRoomSnapshot, 'messages'>;
      latestRoom = {
        code: d.code,
        hostId: d.hostId,
        members: d.members ?? [],
        playback: d.playback,
      };
      emit();
    });

    const msgsQuery = query(
      collection(this.db, 'jams', code, 'messages'),
      orderBy('timestamp', 'asc'),
      limit(100)
    );
    const unsubMsgs = onSnapshot(msgsQuery, (snap) => {
      latestMessages = snap.docs.map((docSnap) => {
        const m = docSnap.data() as Omit<JamChatMessage, 'id'>;
        return {
          id: docSnap.id,
          senderId: m.senderId,
          senderName: m.senderName,
          text: m.text,
          timestamp: m.timestamp,
        };
      });
      emit();
    });

    return () => {
      unsubRoom();
      unsubMsgs();
    };
  }

  async syncJamPlayback(code: string, playback: JamPlaybackState): Promise<void> {
    await updateDoc(doc(this.db, 'jams', code), {
      playback: {
        ...playback,
        updatedAt: Date.now(),
      },
    });
  }

  async enqueueJamTrack(
    code: string,
    user: UserProfile,
    track: Track,
    playNext = false
  ): Promise<void> {
    const roomRef = doc(this.db, 'jams', code);
    const snap = await getDoc(roomRef);
    if (!snap.exists()) return;

    const data = snap.data() as { playback: JamPlaybackState };
    const nextQueue = enqueueTrack(
      {
        tracks: data.playback.queue ?? [],
        currentIndex: data.playback.currentIndex ?? -1,
        shuffle: false,
        repeat: 'off',
      },
      track,
      playNext
    );

    await updateDoc(roomRef, {
      playback: {
        ...data.playback,
        queue: nextQueue.tracks,
        currentIndex: nextQueue.currentIndex,
        updatedAt: Date.now(),
      },
    });

    await addDoc(collection(this.db, 'jams', code, 'messages'), {
      senderId: 'system',
      senderName: 'Jam',
      text: `${user.displayName} queued "${track.title}".`,
      timestamp: Date.now(),
      createdAt: serverTimestamp(),
    });
  }

  async sendJamChat(code: string, user: UserProfile, text: string): Promise<void> {
    await addDoc(collection(this.db, 'jams', code, 'messages'), {
      senderId: user.id,
      senderName: user.displayName,
      text: text.trim().slice(0, 300),
      timestamp: Date.now(),
      createdAt: serverTimestamp(),
    });
  }

  async leaveJamRoom(code: string, user: UserProfile): Promise<void> {
    const roomRef = doc(this.db, 'jams', code);
    const snap = await getDoc(roomRef);
    if (!snap.exists()) return;

    const data = snap.data() as { hostId: string; members?: JamMember[] };
    const remaining = (data.members ?? []).filter((m) => m.id !== user.id);
    let nextHost = data.hostId;
    if (nextHost === user.id && remaining[0]) {
      nextHost = remaining[0].id;
      remaining[0] = { ...remaining[0], isHost: true };
    }
    await updateDoc(roomRef, {
      hostId: nextHost,
      members: remaining,
    });
  }

  async syncSocialStatus(
    user: UserProfile,
    payload: {
      totalPlays: number;
      totalListenSeconds: number;
      nowPlaying?: { trackId?: string; title: string; artist: string; thumbnailUrl?: string } | null;
    }
  ): Promise<void> {
    const entry: SocialUserEntry = {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || '',
      bio: user.bio || '',
      totalPlays: Math.max(0, Math.floor(payload.totalPlays || 0)),
      totalListenSeconds: Math.max(0, Math.floor(payload.totalListenSeconds || 0)),
      nowPlaying: payload.nowPlaying ?? null,
      updatedAt: Date.now(),
    };
    await setDoc(doc(this.db, 'socialProfiles', user.id), entry, { merge: true });
  }

  async getLeaderboard(max = 30): Promise<SocialUserEntry[]> {
    const q = query(
      collection(this.db, 'socialProfiles'),
      orderBy('totalPlays', 'desc'),
      limit(max)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SocialUserEntry);
  }

  async searchUsers(term: string, excludeUserId: string): Promise<SocialUserEntry[]> {
    const qLower = term.trim().toLowerCase();
    if (!qLower) return [];
    const snap = await getDocs(query(collection(this.db, 'socialProfiles'), limit(60)));
    return snap.docs
      .map((d) => d.data() as SocialUserEntry)
      .filter(
        (u) =>
          u.id !== excludeUserId &&
          (u.username.toLowerCase().includes(qLower) ||
            u.displayName.toLowerCase().includes(qLower))
      )
      .slice(0, 20);
  }

  async getFriends(userId: string): Promise<SocialUserEntry[]> {
    const fSnap = await getDocs(collection(this.db, 'users', userId, 'friends'));
    const friendIds = fSnap.docs.map((d) => d.id);
    if (friendIds.length === 0) return [];
    const profiles = await Promise.all(
      friendIds.map(async (fid) => {
        const s = await getDoc(doc(this.db, 'socialProfiles', fid));
        if (s.exists()) return s.data() as SocialUserEntry;
        return null;
      })
    );
    return profiles
      .filter((p): p is SocialUserEntry => Boolean(p))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  async addFriend(userId: string, friendId: string): Promise<void> {
    if (!friendId || friendId === userId) return;
    await setDoc(doc(this.db, 'users', userId, 'friends', friendId), {
      friendId,
      addedAt: Date.now(),
    });
  }

  async removeFriend(userId: string, friendId: string): Promise<void> {
    await deleteDoc(doc(this.db, 'users', userId, 'friends', friendId));
  }

  hasPasswordProvider(): boolean {
    return Boolean(this.auth.currentUser?.providerData.some((p) => p.providerId === 'password'));
  }

  async checkUsernameAvailability(
    rawUsername: string,
    excludeUserId?: string
  ): Promise<{ available: boolean; normalized: string; reason?: string }> {
    const normalized = normalizeUsername(rawUsername ?? '');
    if (normalized.length < 3 || normalized.length > 24) {
      return {
        available: false,
        normalized,
        reason: 'Use 3–24 lowercase letters, numbers, or underscores.',
      };
    }
    const snap = await getDoc(doc(this.db, 'usernames', normalized));
    if (snap.exists()) {
      const ownerUid = (snap.data() as { uid?: string })?.uid;
      if (!excludeUserId || ownerUid !== excludeUserId) {
        return {
          available: false,
          normalized,
          reason: `@${normalized} is already taken.`,
        };
      }
    }
    return { available: true, normalized };
  }

  async updateAccountProfile(
    userId: string,
    patch: { username?: string; displayName?: string; bio?: string; avatarUrl?: string | null }
  ): Promise<UserProfile> {
    const userRef = doc(this.db, 'users', userId);
    const snap = await getDoc(userRef);
    const cur = (snap.exists() ? snap.data() : {}) as Partial<UserProfile>;
    const oldUsername = cur.username || '';

    let nextUsername = oldUsername || normalizeUsername(this.auth.currentUser?.email?.split('@')[0] || 'user');
    let nextUsernameUpdatedAt = cur.usernameUpdatedAt;

    if (patch.username !== undefined) {
      const normalized = normalizeUsername(patch.username);
      if (normalized.length < 3 || normalized.length > 24) {
        throw new Error('Username must be 3–24 letters, numbers, or underscores.');
      }
      if (normalized !== oldUsername) {
        const unameRef = doc(this.db, 'usernames', normalized);
        const existingSnap = await getDoc(unameRef);
        if (existingSnap.exists() && (existingSnap.data() as { uid?: string })?.uid !== userId) {
          throw new Error(`@${normalized} is already taken.`);
        }
        await setDoc(unameRef, {
          uid: userId,
          email: cur.email || this.auth.currentUser?.email || '',
        });
        if (oldUsername) {
          await deleteDoc(doc(this.db, 'usernames', oldUsername)).catch(() => undefined);
        }
        nextUsername = normalized;
        nextUsernameUpdatedAt = Date.now();
      }
    }

    const nextDisplayName =
      patch.displayName !== undefined
        ? patch.displayName.trim().slice(0, 40) || cur.displayName || 'Listener'
        : cur.displayName || 'Listener';
    const nextBio = patch.bio !== undefined ? patch.bio.trim().slice(0, 160) : (cur.bio ?? '');
    const nextAvatar =
      patch.avatarUrl === null
        ? ''
        : patch.avatarUrl !== undefined
          ? patch.avatarUrl
          : (cur.avatarUrl ?? '');
    const nextNameUpdatedAt =
      patch.displayName !== undefined && nextDisplayName !== cur.displayName
        ? Date.now()
        : cur.nameUpdatedAt;

    const updateFields: Record<string, unknown> = {
      username: nextUsername,
      displayName: nextDisplayName,
      bio: nextBio,
      avatarUrl: nextAvatar,
    };
    if (nextNameUpdatedAt) updateFields.nameUpdatedAt = nextNameUpdatedAt;
    if (nextUsernameUpdatedAt) updateFields.usernameUpdatedAt = nextUsernameUpdatedAt;

    await setDoc(userRef, updateFields, { merge: true });
    await setDoc(
      doc(this.db, 'socialProfiles', userId),
      {
        id: userId,
        username: nextUsername,
        displayName: nextDisplayName,
        avatarUrl: nextAvatar,
        bio: nextBio,
        updatedAt: Date.now(),
      },
      { merge: true }
    ).catch(() => undefined);

    if (this.auth.currentUser && patch.displayName !== undefined) {
      await updateProfile(this.auth.currentUser, { displayName: nextDisplayName }).catch(
        () => undefined
      );
    }

    return {
      id: userId,
      username: nextUsername,
      displayName: nextDisplayName,
      email: cur.email || this.auth.currentUser?.email || '',
      bio: nextBio || undefined,
      avatarUrl: nextAvatar || undefined,
      nameUpdatedAt: nextNameUpdatedAt,
      usernameUpdatedAt: nextUsernameUpdatedAt,
      createdAt: cur.createdAt || Date.now(),
    };
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const fbUser = this.auth.currentUser;
    if (!fbUser || !fbUser.email) {
      throw new Error('Sign in with an email/password account first.');
    }
    if (!this.hasPasswordProvider()) {
      throw new Error('Password changes are managed through your Google or Apple account.');
    }
    if (!newPassword || newPassword.length < 8) {
      throw new Error('New password must be at least 8 characters.');
    }
    try {
      const cred = EmailAuthProvider.credential(fbUser.email, currentPassword);
      await reauthenticateWithCredential(fbUser, cred);
      await updatePassword(fbUser, newPassword);
    } catch (err) {
      throw friendlyFirebaseError(err);
    }
  }

  async deleteAccount(passwordOrConfirm: string, currentProfile?: UserProfile | null): Promise<void> {
    const fbUser = this.auth.currentUser;
    if (!fbUser) {
      throw new Error('You must be signed in to delete your account.');
    }
    try {
      if (this.hasPasswordProvider() && fbUser.email) {
        const cred = EmailAuthProvider.credential(fbUser.email, passwordOrConfirm);
        await reauthenticateWithCredential(fbUser, cred);
      } else if (passwordOrConfirm.trim().toUpperCase() !== 'DELETE') {
        throw new Error('Type DELETE to confirm removing your account.');
      }

      await Promise.all([
        deleteDoc(doc(this.db, 'users', fbUser.uid, 'library', 'snapshot')).catch(() => undefined),
        deleteDoc(doc(this.db, 'socialProfiles', fbUser.uid)).catch(() => undefined),
        currentProfile?.username
          ? deleteDoc(doc(this.db, 'usernames', currentProfile.username)).catch(() => undefined)
          : Promise.resolve(),
        deleteDoc(doc(this.db, 'users', fbUser.uid)).catch(() => undefined),
      ]);

      await deleteUser(fbUser);
    } catch (err) {
      throw friendlyFirebaseError(err);
    }
  }

  private normalizeReleaseManifest(raw: Record<string, unknown> | undefined): ReleaseManifest | null {
    if (!raw) return null;
    const latestVersion =
      typeof raw.latestVersion === 'string' ? raw.latestVersion.trim() : '';
    const downloadUrl =
      typeof raw.downloadUrl === 'string' ? raw.downloadUrl.trim() : '';
    if (!latestVersion || !downloadUrl) return null;

    return {
      latestVersion,
      minSupportedVersion:
        typeof raw.minSupportedVersion === 'string' && raw.minSupportedVersion.trim()
          ? raw.minSupportedVersion.trim()
          : undefined,
      forceUpdate: Boolean(raw.forceUpdate),
      channel: raw.channel === 'stable' ? 'stable' : 'beta',
      releaseNotes: typeof raw.releaseNotes === 'string' ? raw.releaseNotes.trim() : undefined,
      downloadUrl,
      publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt.trim() : undefined,
    };
  }

  async getDesktopReleaseManifest(): Promise<ReleaseManifest | null> {
    try {
      const snap = await getDoc(doc(this.db, 'appConfig', 'desktopRelease'));
      if (!snap.exists()) return null;
      return this.normalizeReleaseManifest(snap.data() as Record<string, unknown>);
    } catch {
      return null;
    }
  }

  subscribeDesktopReleaseManifest(
    onUpdate: (manifest: ReleaseManifest | null) => void
  ): Unsubscribe {
    return onSnapshot(
      doc(this.db, 'appConfig', 'desktopRelease'),
      (snap) => {
        if (!snap.exists()) {
          onUpdate(null);
          return;
        }
        onUpdate(this.normalizeReleaseManifest(snap.data() as Record<string, unknown>));
      },
      () => {
        // Silently ignore permission/network errors on remote release config
      }
    );
  }
}

import { contextBridge, ipcRenderer } from 'electron';
import type {
  DownloadFormat,
  DownloadProgress,
  DownloadQuality,
  ExportAudioRequest,
  LocalTagEditInput,
  MusicBackend,
  SearchSource,
  Track,
  UpdateDownloadProgress,
} from '@player/core';

const electronBackend: MusicBackend = {
  getHomeFeed: () => ipcRenderer.invoke('ytm:home'),
  search: (query: string, source?: SearchSource) =>
    ipcRenderer.invoke('ytm:search', query, source),
  getTrendingSearches: () => ipcRenderer.invoke('ytm:trendingSearches'),
  getSearchSuggestions: (query: string) =>
    ipcRenderer.invoke('ytm:searchSuggestions', query),
  getPlaylist: (playlistId: string) => ipcRenderer.invoke('ytm:playlist', playlistId),
  getArtist: (artistId: string) => ipcRenderer.invoke('ytm:artist', artistId),
  getAlbum: (albumId: string) => ipcRenderer.invoke('ytm:album', albumId),
  resolvePlaylistUrl: (url: string) => ipcRenderer.invoke('ytm:resolvePlaylistUrl', url),
  translateLyrics: (lines: string[], targetLang: string, romanize?: boolean) =>
    ipcRenderer.invoke('ytm:translateLyrics', lines, targetLang, romanize),
  getUpNext: (videoId: string) => ipcRenderer.invoke('ytm:upNext', videoId),
  getLyrics: (videoId: string, title?: string, artist?: string) =>
    ipcRenderer.invoke('ytm:lyrics', videoId, title, artist),
  getPlayableStreamUrl: (videoId: string) => ipcRenderer.invoke('ytm:streamUrl', videoId),
  listDownloads: () => ipcRenderer.invoke('ytm:listDownloads'),
  downloadTrack: (
    track: Track,
    onProgress?: (progress: DownloadProgress) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: DownloadProgress
    ) => {
      if (progress.videoId === track.id) {
        onProgress?.(progress);
      }
    };
    ipcRenderer.on('ytm:downloadProgress', listener);
    return ipcRenderer
      .invoke('ytm:downloadTrack', track)
      .finally(() => {
        ipcRenderer.removeListener('ytm:downloadProgress', listener);
      });
  },
  downloadTrackWithFormat: (
    track: Track,
    format: DownloadFormat,
    quality: DownloadQuality,
    onProgress?: (progress: DownloadProgress) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: DownloadProgress
    ) => {
      if (progress.videoId === track.id) {
        onProgress?.(progress);
      }
    };
    ipcRenderer.on('ytm:downloadProgress', listener);
    return ipcRenderer
      .invoke('ytm:downloadTrackWithFormat', track, format, quality)
      .finally(() => {
        ipcRenderer.removeListener('ytm:downloadProgress', listener);
      });
  },
  exportTrackWithEffects: (req: ExportAudioRequest) =>
    ipcRenderer.invoke('ytm:exportTrackWithEffects', req),
  removeDownload: (videoId: string) =>
    ipcRenderer.invoke('ytm:removeDownload', videoId),
  openDownloadsFolder: () => ipcRenderer.invoke('ytm:openDownloadsFolder'),
  getLocalLibrary: () => ipcRenderer.invoke('local:getLibrary'),
  pickAndScanLocalFolder: () => ipcRenderer.invoke('local:pickAndScanFolder'),
  rescanLocalFolders: () => ipcRenderer.invoke('local:rescan'),
  removeLocalFolder: (folderPath: string) =>
    ipcRenderer.invoke('local:removeFolder', folderPath),
  editLocalTrackTags: (input: LocalTagEditInput) =>
    ipcRenderer.invoke('local:editTags', input),
  pickImageFile: () => ipcRenderer.invoke('local:pickImageFile'),
  getPhoneRemoteStatus: () => ipcRenderer.invoke('phone:getStatus'),
  setPhoneRemoteEnabled: (enabled: boolean) =>
    ipcRenderer.invoke('phone:setEnabled', enabled),
  syncPhoneRemoteState: (payload) => ipcRenderer.send('phone:syncState', payload),
  getYouTubeMusicStatus: () => ipcRenderer.invoke('ytm:connectStatus'),
  connectYouTubeMusicWindow: () => ipcRenderer.invoke('ytm:connectWindow'),
  importYouTubeMusicCookies: () => ipcRenderer.invoke('ytm:importCookies'),
  syncYouTubeMusic: () => ipcRenderer.invoke('ytm:syncAccount'),
  disconnectYouTubeMusic: () => ipcRenderer.invoke('ytm:disconnectAccount'),
  importGoogleTakeout: () => ipcRenderer.invoke('ytm:importTakeout'),
  reportYouTubePlayback: (videoId: string) =>
    ipcRenderer.invoke('ytm:reportPlayback', videoId),
  getSpotifyStatus: () => ipcRenderer.invoke('sp:connectStatus'),
  connectSpotifyWindow: () => ipcRenderer.invoke('sp:connectWindow'),
  connectSpotifyCredentials: (clientId: string, clientSecret: string) =>
    ipcRenderer.invoke('sp:connectCredentials', clientId, clientSecret),
  syncSpotify: () => ipcRenderer.invoke('sp:syncAccount'),
  disconnectSpotify: () => ipcRenderer.invoke('sp:disconnectAccount'),
  getAppVersion: () => ipcRenderer.invoke('app:getVersion'),
  openExternalUrl: (url: string) => ipcRenderer.invoke('app:openExternal', url),
  checkReleaseManifestUrl: (manifestUrl: string) =>
    ipcRenderer.invoke('updater:fetchManifest', manifestUrl),
  downloadAndInstallUpdate: (
    downloadUrl: string,
    onProgress?: (progress: UpdateDownloadProgress) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: UpdateDownloadProgress
    ) => {
      onProgress?.(progress);
    };
    ipcRenderer.on('updater:downloadProgress', listener);
    return ipcRenderer
      .invoke('updater:downloadAndInstall', downloadUrl)
      .finally(() => {
        ipcRenderer.removeListener('updater:downloadProgress', listener);
      });
  },
  toggleMiniPlayer: (mini?: boolean) =>
    ipcRenderer.invoke('window:toggleMiniPlayer', mini),
  setMiniPlayerExpanded: (expanded: boolean) =>
    ipcRenderer.invoke('window:setMiniExpanded', expanded),
  setMiniPlayerAlwaysOnTop: (onTop: boolean) =>
    ipcRenderer.invoke('window:setMiniAlwaysOnTop', onTop),
  onMiniPlayerChange: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, mini: boolean) =>
      listener(mini);
    ipcRenderer.on('window:miniPlayerChange', handler);
    return () => {
      ipcRenderer.removeListener('window:miniPlayerChange', handler);
    };
  },
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggleMaximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  isWindowMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onWindowMaximizedChange: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, maximized: boolean) =>
      listener(maximized);
    ipcRenderer.on('window:maximizedChanged', handler);
    return () => {
      ipcRenderer.removeListener('window:maximizedChanged', handler);
    };
  },
  onTrayCommand: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      cmd: 'toggle' | 'next' | 'previous'
    ) => listener(cmd);
    ipcRenderer.on('window:trayCommand', handler);
    return () => {
      ipcRenderer.removeListener('window:trayCommand', handler);
    };
  },
  onRemoteCommand: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      cmd: { type: string; seconds?: number; value?: number }
    ) => listener(cmd);
    ipcRenderer.on('window:remoteCommand', handler);
    return () => {
      ipcRenderer.removeListener('window:remoteCommand', handler);
    };
  },
};

contextBridge.exposeInMainWorld('electronMusicApi', electronBackend);

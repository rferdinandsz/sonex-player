import {
  parseDurationLabel,
  type AlbumSummary,
  type ArtistSummary,
  type RemotePlaylistSummary,
  type Track,
  type TrackSource,
} from '@player/core';

interface ThumbnailLike {
  url?: string;
  width?: number;
  height?: number;
}

export function pickBestThumbnail(thumbnails?: ThumbnailLike[] | null, videoId?: string): string {
  if (thumbnails && thumbnails.length > 0) {
    const sorted = [...thumbnails]
      .filter((t) => Boolean(t?.url))
      .sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
    const url = sorted[0]?.url;
    if (url) {
      return url.startsWith('//') ? `https:${url}` : url;
    }
  }
  if (videoId) {
    return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }
  return '';
}

function textToString(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof (val as { toString?: () => string }).toString === 'function') {
    const str = (val as { toString: () => string }).toString();
    return str === '[object Object]' ? '' : str.trim();
  }
  return '';
}

function cleanArtistFromSubtitle(subtitle: string): string {
  if (!subtitle) return 'Unknown Artist';
  const parts = subtitle
    .split('•')
    .map((p) => p.trim())
    .filter((p) => p && !/^\d+:\d+/.test(p) && !/views?$/i.test(p) && !/plays?$/i.test(p));
  const filtered = parts.filter(
    (p) => !['Song', 'Video', 'Single', 'Album', 'EP'].includes(p)
  );
  return filtered[0] ?? parts[0] ?? 'Unknown Artist';
}

export function mapResponsiveItemToTrack(item: any): Track | null {
  if (!item) return null;
  const videoId: string | undefined =
    item.id ?? item.endpoint?.payload?.videoId ?? item.overlay?.content?.endpoint?.payload?.videoId;
  if (!videoId || typeof videoId !== 'string') return null;

  const itemType = item.item_type;
  if (itemType && !['song', 'video', 'non_music_track', 'unknown'].includes(itemType)) {
    return null;
  }

  const title =
    textToString(item.title) ||
    textToString(item.flex_columns?.[0]?.title) ||
    'Untitled Track';

  const artistNames =
    (item.artists as Array<{ name: string }> | undefined)?.map((a) => a.name).filter(Boolean) ??
    (item.authors as Array<{ name: string }> | undefined)?.map((a) => a.name).filter(Boolean) ??
    (item.author?.name ? [item.author.name] : []);

  const subtitle = textToString(item.subtitle) || textToString(item.flex_columns?.[1]?.title);
  const artist = artistNames.length > 0 ? artistNames.join(', ') : cleanArtistFromSubtitle(subtitle);

  const durationLabel: string | undefined = item.duration?.text || undefined;
  const durationSeconds: number | undefined =
    typeof item.duration?.seconds === 'number'
      ? item.duration.seconds
      : parseDurationLabel(durationLabel);

  const source: TrackSource = itemType === 'video' ? 'youtube' : 'ytmusic';

  return {
    id: videoId,
    title,
    artist,
    artistId: item.artists?.[0]?.channel_id ?? item.authors?.[0]?.channel_id ?? item.author?.channel_id,
    album: item.album?.name,
    albumId: item.album?.id,
    durationSeconds,
    durationLabel,
    thumbnailUrl: pickBestThumbnail(item.thumbnails ?? item.thumbnail?.contents, videoId),
    source,
  };
}

export function mapTwoRowItemToTrack(item: any): Track | null {
  if (!item) return null;
  const videoId: string | undefined =
    item.endpoint?.payload?.videoId ??
    (item.item_type === 'song' || item.item_type === 'video' ? item.id : undefined);
  if (!videoId || typeof videoId !== 'string') return null;

  const title = textToString(item.title) || 'Untitled Track';
  const artistNames =
    (item.artists as Array<{ name: string }> | undefined)?.map((a) => a.name).filter(Boolean) ??
    (item.author?.name ? [item.author.name] : []);
  const subtitle = textToString(item.subtitle);
  const artist = artistNames.length > 0 ? artistNames.join(', ') : cleanArtistFromSubtitle(subtitle);

  return {
    id: videoId,
    title,
    artist,
    artistId: item.artists?.[0]?.channel_id ?? item.author?.channel_id,
    thumbnailUrl: pickBestThumbnail(item.thumbnail, videoId),
    source: item.item_type === 'video' ? 'youtube' : 'ytmusic',
  };
}

export function mapPlaylistPanelItemToTrack(item: any): Track | null {
  if (!item) return null;
  const node = item.primary_renderer ?? item;
  const videoId: string | undefined =
    node.video_id ?? node.navigation_endpoint?.payload?.videoId;
  if (!videoId || typeof videoId !== 'string') return null;

  const title = textToString(node.title) || 'Untitled Track';
  const artist =
    (node.artists as Array<{ name: string }> | undefined)?.map((a) => a.name).join(', ') ||
    textToString(node.long_byline_text) ||
    textToString(node.short_byline_text) ||
    'Unknown Artist';
  const durationLabel = textToString(node.duration) || undefined;
  const durationSeconds = parseDurationLabel(durationLabel);

  return {
    id: videoId,
    title,
    artist: cleanArtistFromSubtitle(artist),
    durationLabel,
    durationSeconds,
    thumbnailUrl: pickBestThumbnail(node.thumbnail, videoId),
    source: 'ytmusic',
  };
}

export function mapTwoRowItemToPlaylist(item: any): RemotePlaylistSummary | null {
  if (!item) return null;
  const browseId: string | undefined =
    item.endpoint?.payload?.browseId ??
    (typeof item.id === 'string' && (item.id.startsWith('VL') || item.id.startsWith('MPRE'))
      ? item.id
      : undefined);

  if (!browseId || typeof browseId !== 'string') return null;

  const title = textToString(item.title) || 'Untitled Playlist';
  const subtitle = textToString(item.subtitle) || undefined;
  const thumbnailUrl = pickBestThumbnail(item.thumbnail);

  return {
    id: browseId,
    title,
    subtitle,
    thumbnailUrl,
  };
}

export function mapResponsiveItemToAlbum(item: any): AlbumSummary | null {
  if (!item) return null;
  const browseId: string | undefined =
    item.endpoint?.payload?.browseId ??
    (typeof item.id === 'string' && item.id.startsWith('MPRE') ? item.id : undefined);
  if (!browseId || typeof browseId !== 'string') return null;

  const title = textToString(item.title) || textToString(item.flex_columns?.[0]?.title) || 'Untitled Album';
  const artist =
    (item.artists as Array<{ name: string }> | undefined)?.map((a) => a.name).join(', ') ||
    cleanArtistFromSubtitle(textToString(item.subtitle) || textToString(item.flex_columns?.[1]?.title));

  return {
    id: browseId,
    title,
    artist,
    artistId: item.artists?.[0]?.channel_id ?? item.author?.channel_id,
    year: item.year ? String(item.year) : undefined,
    thumbnailUrl: pickBestThumbnail(item.thumbnails ?? item.thumbnail?.contents),
    type: textToString(item.album_type) || 'Album',
  };
}

export function mapTwoRowItemToAlbum(item: any): AlbumSummary | null {
  if (!item) return null;
  const browseId: string | undefined =
    item.endpoint?.payload?.browseId ??
    (typeof item.id === 'string' && item.id.startsWith('MPRE') ? item.id : undefined);
  if (!browseId || typeof browseId !== 'string') return null;
  if (!browseId.startsWith('MPRE') && item.item_type !== 'album') return null;

  const title = textToString(item.title) || 'Untitled Album';
  const subtitle = textToString(item.subtitle);
  const artist =
    (item.artists as Array<{ name: string }> | undefined)?.map((a) => a.name).join(', ') ||
    cleanArtistFromSubtitle(subtitle);

  return {
    id: browseId,
    title,
    artist,
    artistId: item.artists?.[0]?.channel_id ?? item.author?.channel_id,
    year: item.year ? String(item.year) : subtitle.match(/\b(19|20)\d{2}\b/)?.[0],
    thumbnailUrl: pickBestThumbnail(item.thumbnail),
    type: subtitle.includes('Single') ? 'Single' : subtitle.includes('EP') ? 'EP' : 'Album',
  };
}

export function mapResponsiveItemToArtist(item: any): ArtistSummary | null {
  if (!item) return null;
  const browseId: string | undefined =
    item.endpoint?.payload?.browseId ??
    (typeof item.id === 'string' && item.id.startsWith('UC') ? item.id : undefined);
  if (!browseId || typeof browseId !== 'string' || !browseId.startsWith('UC')) return null;

  const name =
    textToString(item.name) ||
    textToString(item.title) ||
    textToString(item.flex_columns?.[0]?.title) ||
    'Artist';

  return {
    id: browseId,
    name,
    thumbnailUrl: pickBestThumbnail(item.thumbnails ?? item.thumbnail?.contents),
    subscribers: textToString(item.subscribers) || textToString(item.subtitle) || undefined,
  };
}

export function mapTwoRowItemToArtist(item: any): ArtistSummary | null {
  if (!item) return null;
  const browseId: string | undefined =
    item.endpoint?.payload?.browseId ??
    (typeof item.id === 'string' && item.id.startsWith('UC') ? item.id : undefined);
  if (!browseId || typeof browseId !== 'string' || !browseId.startsWith('UC')) return null;

  return {
    id: browseId,
    name: textToString(item.title) || textToString(item.name) || 'Artist',
    thumbnailUrl: pickBestThumbnail(item.thumbnail),
    subscribers: textToString(item.subtitle) || undefined,
  };
}

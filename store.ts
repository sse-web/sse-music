import AsyncStorage from '@react-native-async-storage/async-storage';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as FS from 'expo-file-system/legacy';
import { readTags } from './id3';

const SAF = FS.StorageAccessFramework;

export type Track = { id: string; uri: string; folder: string; title: string; artist: string; file: string; album?: string; art?: string };
export type Data = { dir: string | null; fav: string[]; recent: string[]; lists: Record<string, string[]>; lyrics: Record<string, string>; albums: Record<string, string>; musicDir?: string | null; hidden?: string[]; online?: import('./online').Online[] };
export type Result = { id: string; title: string; user: { name: string }; artwork?: { '150x150'?: string }; is_downloadable: boolean; is_download_gated?: boolean };

export const load = async <V,>(key: string, fallback: V): Promise<V> => {
  const v = await AsyncStorage.getItem(key);
  return v ? JSON.parse(v) : fallback;
};
export const save = (key: string, v: unknown) => AsyncStorage.setItem(key, JSON.stringify(v));

// Reads "Artist - Title.mp3"
function toTrack(uri: string, filename: string, folder: string): Track {
  const name = filename.replace(/\.[^.]+$/, '');
  const [a, ...rest] = name.split(' - ');
  return {
    id: uri, uri, folder, file: filename,
    title: rest.length ? rest.join(' - ') : name,
    artist: rest.length ? a : 'Unknown Artist',
  };
}

export async function scan(downloadDir: string | null): Promise<Track[]> {
  const found = new Map<string, Track>();
  const perm = await MediaLibrary.requestPermissionsAsync(false, ['audio']);
  if (perm.granted) {
    const albums = await MediaLibrary.getAlbumsAsync();
    const names = Object.fromEntries(albums.map(a => [a.id, a.title]));
    let after: string | undefined, more = true;
    while (more) {
      const page = await MediaLibrary.getAssetsAsync({ mediaType: 'audio', first: 500, after });
      page.assets.forEach(x =>
        found.set(x.filename, toTrack(x.uri, x.filename, (x.albumId && names[x.albumId]) || 'Music')));
      after = page.endCursor;
      more = page.hasNextPage;
    }
  }
  if (downloadDir) {
    try {
      for (const uri of await SAF.readDirectoryAsync(downloadDir)) {
        const file = decodeURIComponent(uri).split('/').pop() ?? '';
        if (/\.(mp3|m4a|wav|ogg|flac)$/i.test(file) && !found.has(file))
          found.set(file, toTrack(uri, file, 'Downloads'));
      }
    } catch { /* folder removed or access revoked */ }
  }
  for (const [file, t] of found) await readTags(t, file);
  return [...found.values()];
}

export async function pickFolder() {
  const r = await SAF.requestDirectoryPermissionsAsync();
  return r.granted ? r.directoryUri : null;
}

// Audius: free to search; only tracks whose artist enabled downloads are listed.
const API = 'https://api.audius.co/v1';
const KEY = process.env.EXPO_PUBLIC_AUDIUS_KEY;
const auth = `app_name=SSEMusic${KEY ? `&api_key=${KEY}` : ''}`;

export async function search(q: string): Promise<Result[]> {
  const res = await fetch(`${API}/tracks/search?${auth}&query=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const { data } = await res.json();
  return (data ?? []).filter((t: Result) => t.is_downloadable && !t.is_download_gated);
}

export async function download(t: Result, dir: string) {
  const name = `${t.user.name} - ${t.title}`.replace(/[\\/:*?"<>|]/g, '');
  const tmp = `${FS.cacheDirectory}${t.id}`;
  const r = await FS.downloadAsync(`${API}/tracks/${t.id}/download?${auth}`, tmp);
  if (r.status !== 200) throw new Error(`Download failed (${r.status})`);
  const type = (r.headers['content-type'] ?? r.headers['Content-Type'] ?? '').toLowerCase();
  const [ext, mime] = type.includes('wav') ? ['wav', 'audio/wav'] : type.includes('flac') ? ['flac', 'audio/flac'] : type.includes('mp4') ? ['m4a', 'audio/mp4'] : ['mp3', 'audio/mpeg'];
  const data = await FS.readAsStringAsync(tmp, { encoding: 'base64' });
  const target = await SAF.createFileAsync(dir, name, mime);
  await FS.writeAsStringAsync(target, data, { encoding: 'base64' });
  await FS.deleteAsync(tmp, { idempotent: true });
  return `${name}.${ext}`;
}

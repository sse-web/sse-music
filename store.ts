import AsyncStorage from '@react-native-async-storage/async-storage';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as FS from 'expo-file-system/legacy';
import { readTags } from './id3';

// Free key from https://devportal.jamendo.com (set as EXPO_PUBLIC_JAMENDO_ID)
const JAMENDO_ID = process.env.EXPO_PUBLIC_JAMENDO_ID;
const SAF = FS.StorageAccessFramework;

export type Track = { id: string; uri: string; folder: string; title: string; artist: string; album?: string; art?: string };
export type Data = { dir: string | null; fav: string[]; recent: string[]; lists: Record<string, string[]>; lyrics: Record<string, string>; albums: Record<string, string> };
type Jamendo = { id: string; name: string; artist_name: string; album_name: string; audiodownload: string; audiodownload_allowed: boolean };
export type Result = Jamendo;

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
    id: uri, uri, folder,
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

export async function search(q: string): Promise<Result[]> {
  if (!JAMENDO_ID) throw new Error('This build has no Jamendo client ID.');
  const res = await fetch('https://api.jamendo.com/v3.0/tracks/?format=json&limit=30' +
    `&client_id=${JAMENDO_ID}&search=${encodeURIComponent(q)}`);
  const data = await res.json();
  if (data.headers.status !== 'success') throw new Error(data.headers.error_message);
  return data.results.filter((t: Jamendo) => t.audiodownload_allowed && t.audiodownload);
}

export async function download(t: Result, dir: string) {
  const name = `${t.artist_name} - ${t.name}`.replace(/[\\/:*?"<>|]/g, '');
  const tmp = `${FS.cacheDirectory}${t.id}.mp3`;
  const r = await FS.downloadAsync(t.audiodownload, tmp);
  if (r.status !== 200) throw new Error('Download failed');
  const data = await FS.readAsStringAsync(tmp, { encoding: 'base64' });
  const target = await SAF.createFileAsync(dir, name, 'audio/mpeg');
  await FS.writeAsStringAsync(target, data, { encoding: 'base64' });
  await FS.deleteAsync(tmp, { idempotent: true });
  return `${name}.mp3`;
}

import * as FS from 'expo-file-system/legacy';
import type { Track } from './store';

export type Line = { at: number; words: string };
const norm = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^\p{L}\p{N}]/gu, '');

function parse(raw: string): Line[] {
  const out: Line[] = [];
  for (const row of raw.split(/\r?\n/)) {
    const words = row.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) out.push({ at: +m[1] * 60 + +m[2], words });
  }
  return out.sort((a, b) => a.at - b.at);
}

// Looks beside the song, then in the folders the user granted access to.
export async function findLyrics(t: Track, dirs: (string | null)[]): Promise<Line[]> {
  try {
    if (t.uri.startsWith('file:')) return parse(await FS.readAsStringAsync(t.uri.replace(/\.[^./]+$/, '.lrc')));
  } catch { /* not there, or Android blocks direct access */ }
  const names = [norm(t.file), norm(t.title), norm(`${t.artist}${t.title}`), norm(`${t.title}${t.artist}`)];
  for (const dir of dirs) {
    if (!dir) continue;
    try {
      for (const uri of await FS.StorageAccessFramework.readDirectoryAsync(dir)) {
        const file = decodeURIComponent(uri).split('/').pop() ?? '';
        if (/\.lrc$/i.test(file) && names.includes(norm(file))) return parse(await FS.readAsStringAsync(uri));
      }
    } catch { /* access revoked */ }
  }
  return [];
}

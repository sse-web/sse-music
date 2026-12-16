import * as FS from 'expo-file-system/legacy';
import type { Track } from './store';

const read = async (uri: string, length: number) =>
  atob(await FS.readAsStringAsync(uri, { encoding: 'base64', position: 0, length }));

function text(b: string): string {
  const enc = b.charCodeAt(0), s = b.slice(1);
  if (enc === 1 || enc === 2) {
    const le = s.charCodeAt(0) === 0xff;
    let out = '';
    for (let i = enc === 1 ? 2 : 0; i + 1 < s.length; i += 2)
      out += String.fromCharCode(le ? s.charCodeAt(i) | (s.charCodeAt(i + 1) << 8) : (s.charCodeAt(i) << 8) | s.charCodeAt(i + 1));
    return out.replace(/\0/g, '');
  }
  try { return (enc === 3 ? decodeURIComponent(escape(s)) : s).replace(/\0/g, ''); } catch { return s; }
}

// Fills title, artist, album and cover art from an MP3's ID3v2.3/2.4 tag.
export async function readTags(t: Track, file: string): Promise<void> {
  try {
    const head = await read(t.uri, 10);
    const ver = head.charCodeAt(3);
    if (!head.startsWith('ID3') || (ver !== 3 && ver !== 4)) return;
    const num = (s: string, i: number, bits: number) =>
      [0, 1, 2, 3].reduce((n, k) => n * 2 ** bits + s.charCodeAt(i + k), 0);
    const b = await read(t.uri, Math.min(num(head, 6, 7) + 10, 1500000));
    for (let i = 10; i + 10 < b.length;) {
      const id = b.slice(i, i + 4), size = num(b, i + 4, ver === 4 ? 7 : 8);
      if (size <= 0) break;
      const f = b.slice(i + 10, i + 10 + size);
      if (id === 'TIT2') t.title = text(f) || t.title;
      if (id === 'TPE1') t.artist = text(f) || t.artist;
      if (id === 'TALB') t.album = text(f);
      if (id === 'APIC') {
        let p = f.indexOf('\0', 1) + 2;
        const wide = f.charCodeAt(0) === 1 || f.charCodeAt(0) === 2;
        if (wide) { while (p + 1 < f.length && (f[p] !== '\0' || f[p + 1] !== '\0')) p += 2; p += 2; }
        else p = f.indexOf('\0', p) + 1;
        const art = `${FS.cacheDirectory}art-${file.replace(/[^a-z0-9]/gi, '_').slice(-80)}`;
        await FS.writeAsStringAsync(art, btoa(f.slice(p)), { encoding: 'base64' });
        t.art = art;
      }
      i += 10 + size;
    }
  } catch { /* unreadable tag: keep the filename details */ }
}

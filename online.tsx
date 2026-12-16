import { useState } from 'react';
import { View, Text, TextInput, Pressable, FlatList, Image, Modal, Alert, Linking, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';

export type Online = { id: string; kind: 'youtube' | 'spotify'; title: string; by: string; art?: string };
const KEY = process.env.EXPO_PUBLIC_YT_KEY;
const BASE = 'https://sse.music.app';

// Accepts a YouTube, YouTube Music or Spotify track link.
function fromLink(s: string): Online | null {
  const y = s.match(/(?:youtu\.be\/|[?&]v=|shorts\/)([\w-]{11})/);
  if (y) return { id: y[1], kind: 'youtube', title: 'YouTube link', by: y[1], art: `https://i.ytimg.com/vi/${y[1]}/mqdefault.jpg` };
  const p = s.match(/open\.spotify\.com\/(?:intl-\w+\/)?track\/(\w+)/);
  return p ? { id: p[1], kind: 'spotify', title: 'Spotify track', by: p[1] } : null;
}

const page = (x: Online) => `<meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#000">
<iframe width="100%" height="${x.kind === 'youtube' ? 240 : 352}" frameborder="0" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"
src="${x.kind === 'youtube' ? `https://www.youtube.com/embed/${x.id}?autoplay=1&playsinline=1&origin=${BASE}` : `https://open.spotify.com/embed/track/${x.id}`}"></iframe>`;

export function OnlineScreen({ saved, onSave, onPlay }: { saved: Online[]; onSave: (l: Online[]) => void; onPlay: () => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Online[]>([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Online | null>(null);
  const start = (x: Online) => { onPlay(); setOpen(x); };
  const go = async () => {
    const link = fromLink(q);
    if (link) return start(link);
    if (!KEY) return Alert.alert('YouTube search is not set up', 'Paste a YouTube or Spotify song link instead, or add YT_API_KEY to the build.');
    setBusy(true);
    try {
      const res = await fetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&videoEmbeddable=true&maxResults=20&key=${KEY}&q=${encodeURIComponent(q)}`);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error?.message);
      setFound(j.items.map((i: any) => ({ id: i.id.videoId, kind: 'youtube', title: i.snippet.title.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'), by: i.snippet.channelTitle, art: i.snippet.thumbnails.medium.url })));
    } catch (e) { Alert.alert('Search failed', String(e)); }
    setBusy(false);
  };
  const has = (x: Online) => saved.some(s => s.id === x.id);
  return <View style={{ flex: 1 }}>
    <TextInput value={q} onChangeText={setQ} onSubmitEditing={go} returnKeyType="search" placeholder="Search YouTube or paste a link" placeholderTextColor="#8a8a8e"
      style={{ backgroundColor: '#1c1c1e', color: '#fff', borderRadius: 12, padding: 12, marginBottom: 8 }} />
    {busy && <ActivityIndicator color="#ea4a3f" />}
    <Text style={{ color: '#8a8a8e', marginBottom: 4 }}>{found.length ? 'Results' : `Saved online songs (${saved.length})`}</Text>
    <FlatList data={found.length ? found : saved} keyExtractor={x => x.id} renderItem={({ item }) =>
      <Pressable onPress={() => start(item)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
        {item.art ? <Image source={{ uri: item.art }} style={{ width: 56, height: 56, borderRadius: 8 }} /> : <Ionicons name="musical-note" size={40} color="#1db954" />}
        <View style={{ flex: 1 }}><Text numberOfLines={2} style={{ color: '#eee' }}>{item.title}</Text><Text numberOfLines={1} style={{ color: '#8a8a8e' }}>{item.by}</Text></View>
        <Pressable hitSlop={10} onPress={() => onSave(has(item) ? saved.filter(s => s.id !== item.id) : [item, ...saved])}>
          <Ionicons name={has(item) ? 'checkmark-circle' : 'add-circle-outline'} size={28} color="#ea4a3f" /></Pressable>
      </Pressable>} />
    <Modal visible={!!open} animationType="slide" onRequestClose={() => setOpen(null)}>
      {open && <SafeAreaView style={{ flex: 1, backgroundColor: '#000', padding: 16, gap: 12 }}>
        <Pressable hitSlop={10} onPress={() => setOpen(null)}><Ionicons name="chevron-down" size={28} color="#fff" /></Pressable>
        <View style={{ height: open.kind === 'youtube' ? 240 : 352 }}>
          <WebView source={{ html: page(open), baseUrl: BASE }} allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} style={{ backgroundColor: '#000' }} />
        </View>
        <Text style={{ color: '#fff', fontSize: 18 }}>{open.title}</Text>
        <Pressable onPress={() => Linking.openURL(open.kind === 'youtube' ? `https://music.youtube.com/watch?v=${open.id}` : `https://open.spotify.com/track/${open.id}`)}>
          <Text style={{ color: '#ea4a3f' }}>Open in {open.kind === 'youtube' ? 'YouTube Music' : 'Spotify'}</Text></Pressable>
      </SafeAreaView>}
    </Modal>
  </View>;
}

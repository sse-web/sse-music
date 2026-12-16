import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { View, Text, TextInput, Pressable, FlatList, ScrollView, Modal, Alert, BackHandler, ActivityIndicator, Image, type TextProps, type PressableProps } from 'react-native';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import { load, save, scan, pickFolder, search, download, type Track, type Data, type Result } from './store';

type Icon = ComponentProps<typeof Ionicons>['name'];

const RED = '#ea4a3f', CARD = '#1c1c1e', GREY = '#8a8a8e';
const TABS = ['Tracks', 'Albums', 'Playlists', 'Artists', 'Folders'];
const T = ({ s = 16, c = '#eee', style, ...p }: TextProps & { s?: number; c?: string }) => <Text numberOfLines={1} {...p} style={[{ fontSize: s, color: c }, style]} />;
const Btn = ({ icon, size = 24, color = '#eee', ...p }: PressableProps & { icon: Icon; size?: number; color?: string }) => <Pressable hitSlop={10} {...p}><Ionicons name={icon} size={size} color={color} /></Pressable>;
const Art = ({ uri, icon = 'musical-note', size = 56 }: { uri?: string; icon?: Icon; size?: number }) => uri
  ? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 8 }} />
  : <View style={{ width: size, height: size, borderRadius: size / 5, backgroundColor: '#e8788f', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={size / 2} color="#fff" /></View>;
type RowProps = { icon: Icon; art?: string; title: string; sub: string; onPress?: () => void; onLongPress?: () => void; right?: ReactNode };
const Row = ({ icon, art, title, sub, onPress, onLongPress, right }: RowProps) => (
  <Pressable onPress={onPress} onLongPress={onLongPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
    <Art uri={art} icon={icon} />
    <View style={{ flex: 1 }}><T s={17}>{title}</T><T s={14} c={GREY}>{sub}</T></View>
    {right}
  </Pressable>
);
const input = { backgroundColor: CARD, color: '#fff', borderRadius: 12, padding: 12, marginVertical: 8 };
const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function Main() {
  const [d, setD] = useState<Data | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [screen, setScreen] = useState('library');
  const [tab, setTab] = useState('Tracks');
  const [filter, setFilter] = useState<{ label: string; test: () => Track[] } | null>(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [sorted, setSorted] = useState(false);
  const [editLyric, setEditLyric] = useState(false);
  const barWidth = useRef(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [now, setNow] = useState<Track | null>(null);
  const [full, setFull] = useState(false);
  const [lyric, setLyric] = useState(false);
  const [mode, setMode] = useState('all'); // all | one | shuffle
  const [newList, setNewList] = useState('');
  const player = useAudioPlayer();
  const status = useAudioPlayerStatus(player);

  const update = (patch: Partial<Data>) => setD(old => {
    const next = { ...old!, ...patch };
    save('sse', next);
    return next;
  });
  const rescan = (dir: string | null) => scan(dir).then(setTracks).catch(e => Alert.alert('Scan failed', e.message));

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
    load<Data>('sse', { dir: null, fav: [], recent: [], lists: {}, lyrics: {}, albums: {} }).then(x => { setD(x); rescan(x.dir); });
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (filter) setFilter(null);
      else if (screen !== 'library') setScreen('library');
      else return false;
      return true;
    });
    return () => sub.remove();
  }, [filter, screen]);

  const play = (t: Track, list: Track[] = queue) => {
    if (!d) return;
    setQueue(list); setNow(t);
    player.replace({ uri: t.uri });
    player.play();
    player.setActiveForLockScreen(true, { title: t.title, artist: t.artist });
    update({ recent: [t.id, ...d.recent.filter(i => i !== t.id)].slice(0, 50) });
  };
  const step = (n: number) => {
    if (!queue.length || !now) return;
    const i = queue.findIndex(t => t.id === now.id);
    const next = mode === 'shuffle' ? Math.floor(Math.random() * queue.length) : (i + n + queue.length) % queue.length;
    play(queue[next]);
  };
  useEffect(() => { player.loop = mode === 'one'; }, [mode, now]);
  useEffect(() => { if (status.didJustFinish && mode !== 'one') step(1); }, [status.didJustFinish]);

  if (!d) return <ActivityIndicator style={{ flex: 1, backgroundColor: '#000' }} color={RED} />;

  const chooseFolder = async () => {
    const dir = await pickFolder();
    if (dir) { update({ dir }); rescan(dir); }
    return dir;
  };
  const runSearch = () => {
    setBusy('search');
    search(q).then(r => { setResults(r); if (!r.length) Alert.alert('No downloadable songs found', 'Try another name.'); })
      .catch(e => Alert.alert('Search failed', e.message)).finally(() => setBusy(null));
  };
  const get = async (item: Result) => {
    const dir = d.dir || await chooseFolder();
    if (!dir) return;
    setBusy(item.id);
    try {
      const file = await download(item, dir);
      update({ dir, albums: { ...d.albums, [file.replace(/\.mp3$/, '')]: item.album_name } });
      await rescan(dir);
      Alert.alert('Downloaded', file);
    } catch (e) { Alert.alert('Download failed', e instanceof Error ? e.message : String(e)); }
    setBusy(null);
  };
  const addToList = (t: Track) => Alert.alert('Add to playlist', t.title,
    Object.keys(d.lists).slice(-3).map(n => ({ text: n, onPress: () => update({ lists: { ...d.lists, [n]: [...new Set([...d.lists[n], t.id])] } }) })),
    { cancelable: true });
  const rowMenu = (t: Track) => Alert.alert(t.title, t.artist, [
    { text: d.fav.includes(t.id) ? 'Unfavorite' : 'Favorite', onPress: () => update({ fav: d.fav.includes(t.id) ? d.fav.filter(i => i !== t.id) : [...d.fav, t.id] }) },
    { text: 'Add to playlist', onPress: () => addToList(t) }], { cancelable: true });
  const heart = (t: Track) => <Btn icon={d.fav.includes(t.id) ? 'heart' : 'heart-outline'} color={d.fav.includes(t.id) ? RED : GREY}
    onPress={() => update({ fav: d.fav.includes(t.id) ? d.fav.filter(i => i !== t.id) : [...d.fav, t.id] })} />;
  const sleep = () => Alert.alert('Sleep timer', 'Pause music after', [15, 30, 60].map(m => ({ text: `${m} min`, onPress: () => setTimeout(() => player.pause(), m * 60000) })), { cancelable: true });

  const albumOf = (t: Track) => t.album || d.albums[`${t.artist} - ${t.title}`] || 'Unknown Album';
  const group = (by: (t: Track) => string) => {
    const list = Object.entries(tracks.reduce<Record<string, number>>((o, t) => ({ ...o, [by(t)]: (o[by(t)] || 0) + 1 }), {}));
    return sorted ? list.sort((a, b) => a[0].localeCompare(b[0])) : list;
  };
  const key = ({ Albums: albumOf, Artists: (t: Track) => t.artist, Folders: (t: Track) => t.folder } as Record<string, (t: Track) => string>)[tab];
  const shown = filter ? filter.test() : tracks.filter(t => `${t.title} ${t.artist}`.toLowerCase().includes(screen === 'find' ? q.toLowerCase() : ''));
  const byIds = (ids: string[]) => ids.map(i => tracks.find(t => t.id === i)).filter((t): t is Track => !!t);
  const songs = filter || tab === 'Tracks' || screen === 'find';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
      <View style={{ flex: 1, paddingHorizontal: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 24, paddingVertical: 16 }}>
          <T s={30} style={{ flex: 1, fontWeight: 'bold' }}>{screen === 'search' ? 'Search music' : 'Library'}</T>
          <Btn icon="search" onPress={() => { setQ(''); setFilter(null); setScreen('find'); }} />
          <Btn icon="chatbox-outline" onPress={() => Alert.alert('SSE Music', 'Feedback is coming soon.')} />
          <Pressable onPress={chooseFolder} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#00897b', alignItems: 'center', justifyContent: 'center' }}><T>S</T></Pressable>
        </View>

        {screen === 'scan' ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <Art size={120} />
          <T s={22}>Scan</T>
          <T c={GREY} numberOfLines={4} style={{ textAlign: 'center' }}>If you have songs downloaded that were not found by scanning, please save or move them to Device Storage - Download or Music folder</T>
          <Pressable onPress={() => { rescan(d.dir); setScreen('library'); }} style={{ alignSelf: 'stretch', backgroundColor: RED, borderRadius: 30, padding: 16, alignItems: 'center' }}><T>Start scanning</T></Pressable>
        </View> : screen === 'search' ? <>
          <TextInput style={input} placeholder="Song or artist" placeholderTextColor={GREY} value={q} onChangeText={setQ} onSubmitEditing={runSearch} returnKeyType="search" />
          {busy === 'search' && <ActivityIndicator color={RED} />}
          <FlatList data={results} keyExtractor={x => x.id} renderItem={({ item }) =>
            <Row icon="musical-note" title={item.name} sub={item.artist_name}
              right={busy === item.id ? <ActivityIndicator color={RED} /> : <Btn icon="download-outline" disabled={!!busy} onPress={() => get(item)} />} />} />
        </> : <>
          {screen === 'find'
            ? <TextInput autoFocus style={input} placeholder="Search your songs" placeholderTextColor={GREY} value={q} onChangeText={setQ} />
            : <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
              {([['game-controller', 'Game', () => Alert.alert('Coming soon')],
                ['videocam', 'Videos', () => Alert.alert('Coming soon')],
                ['heart', 'Favorites', () => setFilter({ label: 'Favorites', test: () => byIds(d.fav) })],
                ['time', 'Recent', () => setFilter({ label: 'Recent', test: () => byIds(d.recent) })],
                ['scan', 'Scan', () => setScreen('scan')],
                ['grid', 'Edit', sleep]] as [Icon, string, () => void][]).map(([icon, label, fn]) =>
                <Pressable key={label} onPress={fn} style={{ width: 80, backgroundColor: CARD, borderRadius: 14, padding: 14, alignItems: 'center', gap: 6 }}>
                  <Ionicons name={icon} size={28} color={RED} /><T s={13}>{label}</T></Pressable>)}
            </ScrollView>}
          {screen !== 'find' && <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 18 }}>
            {TABS.map(n => <Pressable key={n} onPress={() => { setTab(n); setFilter(null); }}>
              <T c={n === tab ? '#fff' : GREY} style={{ borderBottomWidth: 2, borderColor: n === tab ? '#fff' : '#000', paddingBottom: 8 }}>{n}</T></Pressable>)}
          </View>}
          {songs ? <FlatList data={shown} keyExtractor={t => t.id}
            ListHeaderComponent={<Pressable onPress={() => { if (shown.length) { setMode('shuffle'); play(shown[Math.floor(Math.random() * shown.length)], shown); } }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <Ionicons name="play-circle" size={44} color={RED} /><T s={18}>{filter?.label || 'Shuffle'}</T><T c={GREY}>{shown.length} track(s)</T></Pressable>}
            renderItem={({ item }) => <Row icon="musical-note" title={item.title} art={item.art} sub={item.album ? `${item.artist} - ${item.album}` : item.artist} onPress={() => play(item, shown)} right={<Btn icon="ellipsis-vertical" color={GREY} onPress={() => rowMenu(item)} />} />} />
          : tab === 'Playlists' ? <ScrollView>
            {!Object.keys(d.lists).length && <View style={{ alignItems: 'center', gap: 12, paddingVertical: 40 }}><Ionicons name="file-tray" size={96} color={GREY} /><T numberOfLines={2}>The playlists you created will be here.</T></View>}
            {Object.entries(d.lists).map(([n, ids]) => <Row key={n} icon="list" title={n} sub={`${ids.length} track(s)`} onPress={() => setFilter({ label: n, test: () => byIds(ids) })} />)}
            <TextInput style={input} placeholder="New playlist name" placeholderTextColor={GREY} value={newList} onChangeText={setNewList} />
            <Pressable onPress={() => { const n = newList.trim(); if (n && !d.lists[n]) { update({ lists: { ...d.lists, [n]: [] } }); setNewList(''); } }}>
              <T c={RED} style={{ textAlign: 'center', padding: 8 }}>Create new playlist</T></Pressable>
          </ScrollView>
          : <FlatList data={group(key!)} keyExtractor={x => x[0]}
            ListHeaderComponent={<View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T c={GREY}>{group(key!).length} {tab === 'Folders' ? 'file' : tab.slice(0, -1).toLowerCase()}(s)</T><Btn icon="swap-vertical" onPress={() => setSorted(!sorted)} /></View>}
            renderItem={({ item: [n, c] }) =>
            <Row icon={tab === 'Folders' ? 'folder' : tab === 'Artists' ? 'person' : 'disc'} title={n} sub={`${c} track(s)`}
              onPress={() => setFilter({ label: n, test: () => tracks.filter(t => key!(t) === n) })} />} />}
        </>}

        {now && <Pressable onPress={() => setFull(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: '#333', borderRadius: 40, padding: 16 }}>
          <Art uri={now.art} size={44} /><T style={{ flex: 1 }}>{now.title} - {now.artist}</T>
          <Btn icon={status.playing ? 'pause' : 'play'} onPress={() => status.playing ? player.pause() : player.play()} />
          <Btn icon="play-skip-forward" onPress={() => step(1)} />
          <Btn icon="list" onPress={() => { setScreen('library'); setFilter({ label: 'Queue', test: () => queue }); }} />
        </Pressable>}
        <View style={{ flexDirection: 'row', alignSelf: 'center', gap: 48, backgroundColor: CARD, borderRadius: 40, paddingHorizontal: 40, paddingVertical: 10, marginVertical: 8 }}>
          {([['library', 'musical-notes', 'Library'], ['search', 'search', 'Search']] as [string, Icon, string][]).map(([s, icon, label]) =>
            <Pressable key={s} onPress={() => { setScreen(s); setQ(''); setFilter(null); }} style={{ alignItems: 'center' }}>
              <Ionicons name={icon} size={24} color={screen === s ? '#fff' : GREY} /><T s={13} c={screen === s ? '#fff' : GREY}>{label}</T></Pressable>)}
        </View>
      </View>

      <Modal visible={full && !!now} animationType="slide" onRequestClose={() => setFull(false)}>
        {now && <SafeAreaView style={{ flex: 1, backgroundColor: '#5a241d', padding: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Btn icon="chevron-down" onPress={() => setFull(false)} />
            <View style={{ flexDirection: 'row', backgroundColor: '#ffffff22', borderRadius: 30, padding: 4 }}>
              {['Cover', 'Lyric'].map((n, i) => <Pressable key={n} onPress={() => setLyric(!!i)} style={{ backgroundColor: lyric === !!i ? '#fff' : 'transparent', borderRadius: 24, paddingHorizontal: 22, paddingVertical: 8 }}>
                <T c={lyric === !!i ? '#000' : '#fff'}>{n}</T></Pressable>)}
            </View>
            <Btn icon="ellipsis-vertical" onPress={() => addToList(now)} />
          </View>
          {lyric && !editLyric && /\[\d+:\d+/.test(d.lyrics[now.id] || '')
            ? <Pressable style={{ flex: 1, justifyContent: 'center', gap: 24 }} onLongPress={() => setEditLyric(true)}>
              {(() => {
                const lines = [...(d.lyrics[now.id] || '').matchAll(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/g)].map(m => ({ at: +m[1] * 60 + +m[2], words: m[3] }));
                const i = Math.max(0, lines.filter(l => l.at <= status.currentTime).length - 1);
                return lines.slice(i, i + 4).map((l, n) => <T key={l.at} s={n ? 20 : 28} c={n ? '#ffffff66' : '#fff'} numberOfLines={3}>{l.words}</T>);
              })()}
            </Pressable>
            : lyric ? <TextInput onBlur={() => setEditLyric(false)} onFocus={() => setEditLyric(true)} multiline style={{ flex: 1, color: '#fff', fontSize: 22, textAlignVertical: 'top', marginVertical: 24 }} placeholder="Paste lyrics for this song" placeholderTextColor="#ffffff88"
              value={d.lyrics[now.id] || ''} onChangeText={v => update({ lyrics: { ...d.lyrics, [now.id]: v } })} />
            : <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}><Art uri={now.art} size={300} /></View>}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}><T s={24} style={{ fontWeight: 'bold' }}>{now.title}</T><T c="#ffffff99">{now.artist}</T></View>{heart(now)}
          </View>
          <Pressable style={{ paddingVertical: 20 }} onLayout={e => { barWidth.current = e.nativeEvent.layout.width; }}
            onPress={e => player.seekTo((e.nativeEvent.locationX / barWidth.current) * status.duration)}>
            <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: '#ffffff33' }}>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: '#fff', width: `${status.duration ? (status.currentTime / status.duration) * 100 : 0}%` }} /></View>
          </Pressable>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T s={13}>{fmt(status.currentTime)}</T><T s={13}>{fmt(status.duration)}</T></View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', paddingVertical: 24 }}>
            <Btn icon={mode === 'shuffle' ? 'shuffle' : 'repeat'} color={mode === 'one' ? RED : '#fff'} onPress={() => setMode(mode === 'all' ? 'one' : mode === 'one' ? 'shuffle' : 'all')} />
            <Btn icon="play-skip-back" size={32} onPress={() => step(-1)} />
            <Btn icon={status.playing ? 'pause-circle-outline' : 'play-circle-outline'} size={84} onPress={() => status.playing ? player.pause() : player.play()} />
            <Btn icon="play-skip-forward" size={32} onPress={() => step(1)} />
            <Btn icon="list" onPress={() => { setFull(false); setFilter({ label: 'Queue', test: () => queue }); setScreen('library'); }} />
          </View>
        </SafeAreaView>}
      </Modal>
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><Main /></SafeAreaProvider>;
}

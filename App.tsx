import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { View, Text, TextInput, Pressable, Linking, FlatList, ScrollView, Modal, Alert, BackHandler, ActivityIndicator, Image, Share, type TextProps, type PressableProps } from 'react-native';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import { load, save, scan, pickFolder, search, download, type Track, type Data, type Result } from './store';
import { Press, Appear, Spin } from './anim';
import { OnlineScreen } from './online';
import { findLyrics, type Line } from './lrc';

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
  const [lines, setLines] = useState<Line[]>([]);
  const [sheet, setSheet] = useState<'queue' | 'history' | 'settings' | 'edit' | 'song' | null>(null);
  const [song, setSong] = useState<Track | null>(null);
  const [rate, setRate] = useState(1);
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
    player.setPlaybackRate(rate);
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

  useEffect(() => {
    let live = true;
    setLines([]);
    if (now && d) findLyrics(now, [d.musicDir ?? null, d.dir]).then(l => { if (live) setLines(l); });
    return () => { live = false; };
  }, [now?.id, d?.musicDir, d?.dir]);

  if (!d) return <ActivityIndicator style={{ flex: 1, backgroundColor: '#000' }} color={RED} />;

  const chooseFolder = async () => {
    const dir = await pickFolder();
    if (dir) { update({ dir }); rescan(dir); }
    return dir;
  };
  const chooseMusicDir = async () => { const dir = await pickFolder(); if (dir) update({ musicDir: dir }); };
  const at = Math.max(0, lines.filter(l => l.at <= status.currentTime).length - 1);
  const openIn = (base: string) => q.trim() ? Linking.openURL(base + encodeURIComponent(q.trim())) : Alert.alert('Type a song name first');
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
      update({ dir, });
      await rescan(dir);
      Alert.alert('Downloaded', file);
    } catch (e) { Alert.alert('Download failed', e instanceof Error ? e.message : String(e)); }
    setBusy(null);
  };
    const rowMenu = (t: Track) => { setSong(t); setSheet('song'); };
  const playNext = (t: Track) => {
    if (!now) return play(t, [t]);
    const rest = queue.filter(x => x.id !== t.id);
    rest.splice(rest.findIndex(x => x.id === now.id) + 1, 0, t);
    setQueue(rest);
  };
  const toggleList = (name: string, id: string) => {
    const ids = d.lists[name];
    update({ lists: { ...d.lists, [name]: ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id] } });
  };
  const heart = (t: Track) => <Btn icon={d.fav.includes(t.id) ? 'heart' : 'heart-outline'} color={d.fav.includes(t.id) ? RED : GREY}
    onPress={() => update({ fav: d.fav.includes(t.id) ? d.fav.filter(i => i !== t.id) : [...d.fav, t.id] })} />;
  const sleep = () => Alert.alert('Sleep timer', 'Pause music after', [15, 30, 60].map(m => ({ text: `${m} min`, onPress: () => setTimeout(() => player.pause(), m * 60000) })), { cancelable: true });

  const albumOf = (t: Track) => t.album || d.albums[`${t.artist} - ${t.title}`] || 'Unknown Album';
  const group = (by: (t: Track) => string) => {
    const list = Object.entries(tracks.reduce<Record<string, number>>((o, t) => ({ ...o, [by(t)]: (o[by(t)] || 0) + 1 }), {}));
    return sorted ? list.sort((a, b) => a[0].localeCompare(b[0])) : list;
  };
  const key = ({ Albums: albumOf, Artists: (t: Track) => t.artist, Folders: (t: Track) => t.folder } as Record<string, (t: Track) => string>)[tab];
  const shown = filter ? filter.test() : [...tracks].sort((a, b) => sorted ? a.title.localeCompare(b.title) : 0).filter(t => `${t.title} ${t.artist}`.toLowerCase().includes(screen === 'find' ? q.toLowerCase() : ''));
  const byIds = (ids: string[]) => ids.map(i => tracks.find(t => t.id === i)).filter((t): t is Track => !!t);
  const songs = filter || tab === 'Tracks' || screen === 'find';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
      <View style={{ flex: 1, paddingHorizontal: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 24, paddingVertical: 16 }}>
          <T s={30} style={{ flex: 1, fontWeight: 'bold' }}>{screen === 'search' ? 'Downloads' : screen === 'online' ? 'Online' : 'Library'}</T>
          <Btn icon="search" onPress={() => { setQ(''); setFilter(null); setScreen('find'); }} />
          <Btn icon="chatbox-outline" onPress={() => Alert.alert('Messages', 'No new messages.')} />
          <Pressable onPress={() => setSheet('settings')} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#00897b', alignItems: 'center', justifyContent: 'center' }}><T>S</T></Pressable>
        </View>

        {screen === 'online' ? <OnlineScreen saved={d.online ?? []} onSave={online => update({ online })} onPlay={() => player.pause()} /> : screen === 'scan' ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <Art size={120} />
          <T s={22}>Scan</T>
          <T c={GREY} numberOfLines={4} style={{ textAlign: 'center' }}>If you have songs downloaded that were not found by scanning, please save or move them to Device Storage - Download or Music folder</T>
          <Pressable onPress={() => { rescan(d.dir); setScreen('library'); }} style={{ alignSelf: 'stretch', backgroundColor: RED, borderRadius: 30, padding: 16, alignItems: 'center' }}><T>Start scanning</T></Pressable>
        </View> : screen === 'search' ? <>
          <TextInput style={input} placeholder="Song or artist" placeholderTextColor={GREY} value={q} onChangeText={setQ} onSubmitEditing={runSearch} returnKeyType="search" />
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
            {([['YouTube Music', 'https://music.youtube.com/search?q='], ['Spotify', 'https://open.spotify.com/search/']]).map(([n, u]) =>
              <Pressable key={n} onPress={() => openIn(u)} style={{ backgroundColor: CARD, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 }}><T s={13}>Open in {n}</T></Pressable>)}
          </View>
          {busy === 'search' && <ActivityIndicator color={RED} />}
          <FlatList data={results} keyExtractor={x => x.id} renderItem={({ item }) =>
            <Row icon="musical-note" title={item.title} sub={item.user.name} art={item.artwork?.['150x150']}
              right={busy === item.id ? <ActivityIndicator color={RED} /> : <Btn icon="download-outline" disabled={!!busy} onPress={() => get(item)} />} />} />
        </> : <>
          {screen === 'find'
            ? <TextInput autoFocus style={input} placeholder="Search your songs" placeholderTextColor={GREY} value={q} onChangeText={setQ} />
            : <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8 }}>
              {([['game-controller', 'Game', () => Alert.alert('Coming soon')],
                ['videocam', 'Videos', () => Alert.alert('Coming soon')],
                ['heart', 'Favorites', () => setFilter({ label: 'Favorites', test: () => byIds(d.fav) })],
                ['time', 'Recent', () => setFilter({ label: 'Recent', test: () => byIds(d.recent) })],
                ['scan', 'Scan', () => setScreen('scan')],
                ['grid', 'Edit', () => setSheet('edit')]] as [Icon, string, () => void][]).filter(c => !d.hidden?.includes(c[1])).map(([icon, label, fn]) =>
                <Press key={label} onPress={fn} style={{ width: 80, backgroundColor: CARD, borderRadius: 14, padding: 14, alignItems: 'center', gap: 6 }}>
                  <Ionicons name={icon} size={28} color={RED} /><T s={13}>{label}</T></Press>)}
            </ScrollView>}
          {screen !== 'find' && <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 18 }}>
            {TABS.map(n => <Pressable key={n} onPress={() => { setTab(n); setFilter(null); }}>
              <T c={n === tab ? '#fff' : GREY} style={{ borderBottomWidth: 2, borderColor: n === tab ? '#fff' : '#000', paddingBottom: 8 }}>{n}</T></Pressable>)}
          </View>}
          <Appear key={tab + (filter?.label ?? '')} style={{ flex: 1 }}>{songs ? <FlatList data={shown} keyExtractor={t => t.id}
            ListHeaderComponent={<Pressable onPress={() => { if (shown.length) { setMode('shuffle'); play(shown[Math.floor(Math.random() * shown.length)], shown); } }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <Ionicons name="play-circle" size={44} color={RED} /><T s={18}>{filter?.label || 'Shuffle'}</T><T c={GREY} style={{ flex: 1 }}>{shown.length} track(s)</T>{!filter && <Btn icon="swap-vertical" onPress={() => setSorted(!sorted)} />}</Pressable>}
            renderItem={({ item }) => <Row icon="musical-note" title={item.title} art={item.art} sub={item.album ? `${item.artist} - ${item.album}` : item.artist} onPress={() => play(item, shown)} right={<Btn icon="ellipsis-vertical" color={GREY} onPress={() => rowMenu(item)} />} />} />
          : tab === 'Playlists' ? <ScrollView>
            {!Object.keys(d.lists).length && <View style={{ alignItems: 'center', gap: 12, paddingVertical: 40 }}><Ionicons name="file-tray" size={96} color={GREY} /><T numberOfLines={2}>The playlists you created will be here.</T></View>}
            {Object.entries(d.lists).map(([n, ids]) => <Row key={n} icon="list" title={n} sub={`${ids.length} track(s)`} onLongPress={() => Alert.alert('Delete playlist?', n, [{ text: 'Cancel' }, { text: 'Delete', onPress: () => { const { [n]: _, ...lists } = d.lists; update({ lists }); } }])} onPress={() => setFilter({ label: n, test: () => byIds(ids) })} />)}
            <TextInput style={input} placeholder="New playlist name" placeholderTextColor={GREY} value={newList} onChangeText={setNewList} />
            <Pressable onPress={() => { const n = newList.trim(); if (n && !d.lists[n]) { update({ lists: { ...d.lists, [n]: [] } }); setNewList(''); } }}>
              <T c={RED} style={{ textAlign: 'center', padding: 8 }}>Create new playlist</T></Pressable>
          </ScrollView>
          : <FlatList data={group(key!)} keyExtractor={x => x[0]}
            ListHeaderComponent={<View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T c={GREY}>{group(key!).length} {tab === 'Folders' ? 'file' : tab.slice(0, -1).toLowerCase()}(s)</T><Btn icon="swap-vertical" onPress={() => setSorted(!sorted)} /></View>}
            renderItem={({ item: [n, c] }) =>
            <Row icon={tab === 'Folders' ? 'folder' : tab === 'Artists' ? 'person' : 'disc'} title={n} sub={`${c} track(s)`}
              onPress={() => setFilter({ label: n, test: () => tracks.filter(t => key!(t) === n) })} />} />}</Appear>
        </>}

        {now && screen !== 'online' && <Appear><Press onPress={() => setFull(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: '#333', borderRadius: 40, padding: 16 }}>
          <Art uri={now.art} size={44} /><T style={{ flex: 1 }}>{now.title} - {now.artist}</T>
          <Btn icon={status.playing ? 'pause' : 'play'} onPress={() => status.playing ? player.pause() : player.play()} />
          <Btn icon="play-skip-forward" onPress={() => step(1)} />
          <Btn icon="list" onPress={() => setSheet('queue')} />
        </Press></Appear>}
        <View style={{ flexDirection: 'row', alignSelf: 'center', gap: 36, backgroundColor: CARD, borderRadius: 40, paddingHorizontal: 40, paddingVertical: 10, marginVertical: 8 }}>
          {([['library', 'musical-notes', 'Library'], ['search', 'search', 'Search'], ['online', 'globe', 'Online']] as [string, Icon, string][]).map(([s, icon, label]) =>
            <Pressable key={s} onPress={() => { setScreen(s); setQ(''); setFilter(null); }} style={{ alignItems: 'center' }}>
              <Ionicons name={icon} size={24} color={screen === s ? '#fff' : GREY} /><T s={13} c={screen === s ? '#fff' : GREY}>{label}</T></Pressable>)}
        </View>
      </View>

      <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <Pressable style={{ flex: 1 }} onPress={() => setSheet(null)} />
        <View style={{ maxHeight: '75%', backgroundColor: CARD, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20 }}>
          {sheet === 'song' && song ? <ScrollView>
            <T s={18} style={{ marginBottom: 8 }}>{song.title}</T>
            <Row icon="play-skip-forward" title="Play next" sub={song.artist} onPress={() => { playNext(song); setSheet(null); }} />
            <Row icon="add" title="Add to queue" sub={`${queue.length} in queue`} onPress={() => { setQueue([...queue.filter(x => x.id !== song.id), song]); setSheet(null); }} />
            <Row icon={d.fav.includes(song.id) ? 'heart' : 'heart-outline'} title="Favorite" sub={d.fav.includes(song.id) ? 'Added' : 'Not added'} onPress={() => update({ fav: d.fav.includes(song.id) ? d.fav.filter(i => i !== song.id) : [...d.fav, song.id] })} />
            {Object.entries(d.lists).map(([n, ids]) => <Row key={n} icon="list" title={n} sub={ids.includes(song.id) ? 'Added, tap to remove' : 'Tap to add'} onPress={() => toggleList(n, song.id)} />)}
            <Row icon="share-social" title="Share" sub="Send the song name" onPress={() => Share.share({ message: `${song.title} - ${song.artist}` })} />
            <Row icon="information-circle" title="Song info" sub={song.file} onPress={() => Alert.alert(song.title, `Artist: ${song.artist}\nAlbum: ${albumOf(song)}\nFolder: ${song.folder}\nFile: ${song.file}`)} />
          </ScrollView> : sheet === 'queue' || sheet === 'history' ? <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingBottom: 12 }}>
              <Pressable onPress={() => setSheet('queue')}><T c={sheet === 'queue' ? '#fff' : GREY}>Queue</T></Pressable>
              <Pressable onPress={() => setSheet('history')}><T c={sheet === 'history' ? '#fff' : GREY}>History</T></Pressable>
            </View>
            <FlatList data={sheet === 'queue' ? queue : byIds(d.recent)} keyExtractor={t => t.id} renderItem={({ item }) =>
              <Row icon="musical-note" art={item.art} title={item.title} sub={item.artist} onPress={() => play(item, sheet === 'queue' ? queue : byIds(d.recent))}
                right={sheet === 'queue' ? <Btn icon="close-circle-outline" color={GREY} onPress={() => setQueue(queue.filter(t => t.id !== item.id))} /> : undefined} />} />
          </> : sheet === 'edit' ? ['Game', 'Videos', 'Favorites', 'Recent', 'Scan'].map(n => {
            const off = d.hidden?.includes(n);
            return <Row key={n} icon={off ? 'eye-off' : 'eye'} title={n} sub={off ? 'Hidden' : 'Shown'} onPress={() => update({ hidden: off ? d.hidden!.filter(x => x !== n) : [...(d.hidden ?? []), n] })} />;
          }) : <ScrollView>
            <Row icon="download" title="Download folder" sub={d.dir ? 'Selected' : 'Not selected'} onPress={chooseFolder} />
            <Row icon="document-text" title="Music and lyrics folder" sub={d.musicDir ? 'Selected' : 'Not selected'} onPress={chooseMusicDir} />
            <Row icon="scan" title="Find local files" sub="Scan this phone" onPress={() => { setSheet(null); setScreen('scan'); }} />
            <Row icon="moon" title="Sleep timer" sub="Pause after a set time" onPress={sleep} />
            <Row icon="information-circle" title="About" sub="SSE Music" onPress={() => Alert.alert('SSE Music', 'Version 1.0.0-beta.1')} />
          </ScrollView>}
        </View>
      </Modal>

      <Modal visible={full && !!now} animationType="slide" onRequestClose={() => setFull(false)}>
        {now && <SafeAreaView style={{ flex: 1, backgroundColor: '#5a241d', padding: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Btn icon="chevron-down" onPress={() => setFull(false)} />
            <View style={{ flexDirection: 'row', backgroundColor: '#ffffff22', borderRadius: 30, padding: 4 }}>
              {['Cover', 'Lyric'].map((n, i) => <Pressable key={n} onPress={() => setLyric(!!i)} style={{ backgroundColor: lyric === !!i ? '#fff' : 'transparent', borderRadius: 24, paddingHorizontal: 22, paddingVertical: 8 }}>
                <T c={lyric === !!i ? '#000' : '#fff'}>{n}</T></Pressable>)}
            </View>
            <Btn icon="ellipsis-vertical" onPress={() => { setFull(false); rowMenu(now); }} />
          </View>
          {lyric ? <View style={{ flex: 1, justifyContent: 'center', gap: 22 }}>
            {lines.length ? lines.slice(at, at + 5).map((l, n) => <T key={at + n} s={n ? 20 : 28} c={n ? '#ffffff66' : '#fff'} numberOfLines={3}>{l.words || '♪'}</T>)
              : <>
                <T c="#ffffff88" style={{ textAlign: 'center' }}>No lyrics found</T>
                <T c="#ffffffaa" s={14} numberOfLines={3} style={{ textAlign: 'center' }}>Put a .lrc file with the song’s name in its folder, then allow access to that folder.</T>
                <Pressable onPress={chooseMusicDir} style={{ alignSelf: 'center', backgroundColor: '#ffffff22', borderRadius: 24, padding: 14 }}><T>Choose music folder</T></Pressable>
              </>}
          </View>
            : <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}><Spin on={status.playing}><View style={{ borderRadius: 150, overflow: 'hidden' }}><Art uri={now.art} size={300} /></View></Spin></View>}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}><T s={24} style={{ fontWeight: 'bold' }}>{now.title}</T><T c="#ffffff99">{now.artist}</T></View>{heart(now)}
          </View>
          <Pressable style={{ paddingVertical: 20 }} onLayout={e => { barWidth.current = e.nativeEvent.layout.width; }}
            onPress={e => player.seekTo((e.nativeEvent.locationX / barWidth.current) * status.duration)}>
            <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: '#ffffff33' }}>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: '#fff', width: `${status.duration ? (status.currentTime / status.duration) * 100 : 0}%` }} /></View>
          </Pressable>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T s={13}>{fmt(status.currentTime)}</T><T s={13}>{fmt(status.duration)}</T></View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingTop: 16 }}>
            <Btn icon="play-back" onPress={() => player.seekTo(Math.max(0, status.currentTime - 10))} />
            <Pressable onPress={() => { const r = rate >= 2 ? 0.75 : rate + 0.25; setRate(r); player.setPlaybackRate(r); }}><T>{rate}x</T></Pressable>
            <Btn icon="moon-outline" onPress={sleep} />
            <Btn icon="play-forward" onPress={() => player.seekTo(status.currentTime + 10)} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', paddingVertical: 24 }}>
            <Btn icon={mode === 'shuffle' ? 'shuffle' : 'repeat'} color={mode === 'one' ? RED : '#fff'} onPress={() => setMode(mode === 'all' ? 'one' : mode === 'one' ? 'shuffle' : 'all')} />
            <Btn icon="play-skip-back" size={32} onPress={() => step(-1)} />
            <Btn icon={status.playing ? 'pause-circle-outline' : 'play-circle-outline'} size={84} onPress={() => status.playing ? player.pause() : player.play()} />
            <Btn icon="play-skip-forward" size={32} onPress={() => step(1)} />
            <Btn icon="list" onPress={() => { setFull(false); setSheet('queue'); }} />
          </View>
        </SafeAreaView>}
      </Modal>
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><Main /></SafeAreaProvider>;
}

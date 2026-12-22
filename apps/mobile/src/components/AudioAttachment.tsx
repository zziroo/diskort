import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import type { AudioPlayer } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import type { Attachment } from '@diskort/shared';
import { attachmentUrl, formatBytes } from '@diskort/client-core';
import { openAttachment } from '../attachments';
import { createAttachmentPlayer, playAttachmentPlayer, releaseAttachmentPlayer } from '../sounds';
import { colors, createStyles } from '../theme';
import { Slider } from './Slider';
import { formatDuration } from './VideoAttachment';

/**
 * Mesajdaki ses dosyası (MP3, OGG, WAV, M4A…): oynat/duraklat, ilerleme çubuğu (sürükleyince sarar), süre ve
 * indirme. Oynatıcı ilk dokunuşta kurulur (o zamana kadar hiçbir şey indirilmez); mesaj ekrandan kalkınca
 * bırakılır. Çalınamayan dosyada `onFail` çağrılır (çağıran dosya kartına döner). Yalnızca expo-audio yerel
 * modülü olan APK'larda çizilir (canPlayAudioFiles).
 */
export function AudioAttachment({
  attachment,
  maxWidth,
  onFail,
}: {
  attachment: Attachment;
  maxWidth: number;
  onFail: () => void;
}) {
  const player = useRef<AudioPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState<number | null>(attachment.duration ?? null);
  // Sürüklenirken gösterilen konum (bırakınca sarılır)
  const [seeking, setSeeking] = useState<number | null>(null);
  const failRef = useRef(onFail);
  failRef.current = onFail;

  useEffect(
    () => () => {
      if (player.current) releaseAttachmentPlayer(player.current);
      player.current = null;
    },
    [],
  );

  const ensurePlayer = (): AudioPlayer | null => {
    if (player.current) return player.current;
    const p = createAttachmentPlayer(attachmentUrl(attachment));
    if (!p) {
      failRef.current();
      return null;
    }
    player.current = p;
    setLoading(true);
    p.addListener('playbackStatusUpdate', (status) => {
      if (player.current !== p) return;
      if (status.error) {
        releaseAttachmentPlayer(p);
        player.current = null;
        failRef.current();
        return;
      }
      if (status.isLoaded && status.duration > 0) setDuration(status.duration);
      setLoading(!status.isLoaded || (status.playing && status.isBuffering));
      setPlaying(status.playing);
      setTime(status.currentTime);
      if (status.didJustFinish) {
        // Bitince başa sarılır; yeniden dokununca baştan çalar
        void p.seekTo(0).catch(() => undefined);
        setTime(0);
        setPlaying(false);
      }
    });
    return p;
  };

  const toggle = (): void => {
    const p = ensurePlayer();
    if (!p) return;
    try {
      if (p.playing) p.pause();
      else playAttachmentPlayer(p);
    } catch {
      failRef.current();
    }
  };

  const seekTo = (value: number): void => {
    setSeeking(null);
    setTime(value);
    const p = ensurePlayer();
    if (p) void p.seekTo(value).catch(() => undefined);
  };

  const total = duration ?? 0;
  const shown = seeking ?? time;
  return (
    <View style={[styles.card, { maxWidth }]}>
      <Pressable
        onPress={toggle}
        hitSlop={6}
        style={({ pressed }) => [styles.play, pressed && { opacity: 0.7 }]}
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Duraklat' : `${attachment.name} dosyasını oynat`}
      >
        {loading && !playing ? (
          <ActivityIndicator color="#fff" size="small" />
        ) : (
          <Ionicons name={playing ? 'pause' : 'play'} size={20} color="#fff" style={playing ? undefined : { marginLeft: 2 }} />
        )}
      </Pressable>
      <View style={styles.body}>
        <View style={styles.row}>
          <Text style={styles.name} numberOfLines={1}>
            {attachment.name}
          </Text>
          <Text style={styles.meta}>{formatBytes(attachment.size)}</Text>
        </View>
        <View style={styles.row}>
          <Slider
            style={styles.slider}
            value={Math.min(shown, total || 1)}
            min={0}
            max={total || 1}
            disabled={!total}
            onChange={setSeeking}
            onChangeEnd={seekTo}
            accessibilityLabel="Konum"
            accessibilityText={(v) => formatDuration(v)}
          />
          <Text style={styles.meta}>
            {formatDuration(shown)} / {duration !== null ? formatDuration(duration) : '–:––'}
          </Text>
        </View>
      </View>
      <Pressable hitSlop={8} onPress={() => void openAttachment(attachment)} accessibilityLabel="İndir">
        <Ionicons name="download-outline" size={22} color={colors.muted} />
      </Pressable>
    </View>
  );
}

const styles = createStyles(() => ({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'stretch',
    backgroundColor: colors.side,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.edge,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  play: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brand,
  },
  body: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, color: colors.text, fontSize: 15 },
  meta: { color: colors.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  slider: { flex: 1 },
}));

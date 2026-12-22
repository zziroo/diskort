import { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play } from 'lucide-react';
import type { Attachment } from '@diskort/shared';
import { attachmentUrl, formatBytes } from '@diskort/client-core';
import { downloadAttachment } from '../../features/messages/files';
import { resolveOutputSink } from '../../features/voice/outputSink';
import { getSettings } from '../../stores/settings';
import { Slider } from '../ui/Slider';
import { FileCard, FileIcon } from './Attachments';
import { formatDuration } from './VideoAttachment';

type SinkAudio = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };

/** Aynı anda tek ses dosyası çalar: yenisi başlayınca öncekini duraklatır */
let playing: HTMLAudioElement | null = null;

/**
 * Mesajdaki ses dosyası (MP3, OGG, WAV, M4A…): oynat/duraklat, ilerleme çubuğu (sürükleyince sarar),
 * süre ve indirme. Kendiliğinden çalmaz; tıklanana kadar yalnızca başı (süre için) indirilir. Seçili
 * çıkış aygıtında çalar. Tarayıcının çözemediği dosya indirme kartına döner.
 */
export function AudioAttachment({ attachment }: { attachment: Attachment }) {
  const audio = useRef<SinkAudio>(null);
  const [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState<number | null>(attachment.duration ?? null);
  // Sürüklenirken gösterilen konum (bırakınca sarılır; sürüklerken her adımda istek atılmasın)
  const [seeking, setSeeking] = useState<number | null>(null);

  // Mesaj ekrandan kalkınca (kanal değişti, mesaj silindi) ses de susar
  const mounted = useRef(true);
  useEffect(() => {
    const el = audio.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      el?.pause();
      if (playing === el) playing = null;
    };
  }, []);

  if (failed) return <FileCard attachment={attachment} />;

  const toggle = async (): Promise<void> => {
    const el = audio.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    if (playing && playing !== el) playing.pause();
    playing = el;
    if (el.setSinkId) {
      const sink = await resolveOutputSink(getSettings().outputDeviceId);
      if (el.sinkId !== sink) await el.setSinkId(sink).catch(() => undefined);
    }
    // Beklerken başka ses başlatıldıysa ya da kart ekrandan kalktıysa çalma
    if (playing !== el || !mounted.current) return;
    await el.play().catch(() => undefined);
  };

  // Sürükleme ya da ok tuşu bitince sarılır (yalnızca konum gerçekten değiştiyse)
  const commitSeek = (): void => {
    if (seeking === null) return;
    setSeeking(null);
    if (audio.current && Number.isFinite(seeking)) audio.current.currentTime = seeking;
  };

  const total = duration ?? 0;
  const shown = seeking ?? time;
  return (
    <div
      data-attachment-id={attachment.id}
      className="flex w-[min(440px,100%)] items-center gap-3 rounded-lg border border-edge bg-bg-side px-3 py-2.5"
    >
      <audio
        ref={audio}
        src={attachmentUrl(attachment)}
        preload="metadata"
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration);
        }}
        onDurationChange={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration);
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        onEnded={(e) => {
          e.currentTarget.currentTime = 0;
          setTime(0);
        }}
        onError={() => setFailed(true)}
      />
      <button
        className="press-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-white transition-[filter] hover:brightness-110"
        aria-label={paused ? `${attachment.name} dosyasını oynat` : 'Duraklat'}
        data-tooltip={paused ? 'Oynat' : 'Duraklat'}
        onClick={() => void toggle()}
      >
        {paused ? <Play size={18} fill="currentColor" className="ml-0.5" /> : <Pause size={18} fill="currentColor" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <FileIcon type={attachment.contentType} size={14} className="shrink-0 self-center text-text-muted" />
          <span className="min-w-0 flex-1 truncate text-sm text-text-normal" data-tooltip={attachment.name}>
            {attachment.name}
          </span>
          <span className="shrink-0 text-xs text-text-muted">{formatBytes(attachment.size)}</span>
        </div>
        <div className="mt-1 flex items-center gap-2">
          <Slider
            className="min-w-0 flex-1"
            value={Math.min(shown, total)}
            min={0}
            max={total || 1}
            step="any"
            disabled={!total}
            aria-label="Konum"
            onValueChange={setSeeking}
            onPointerUp={commitSeek}
            onKeyUp={commitSeek}
            onBlur={commitSeek}
          />
          <span className="shrink-0 text-xs text-text-muted tabular-nums">
            {formatDuration(shown)} / {duration !== null ? formatDuration(duration) : '–:––'}
          </span>
        </div>
      </div>
      <button
        className="shrink-0 rounded p-1 text-text-muted hover:text-text-head"
        data-tooltip="İndir"
        aria-label="İndir"
        onClick={() => downloadAttachment(attachment)}
      >
        <Download size={22} className="ico-drop" />
      </button>
    </div>
  );
}

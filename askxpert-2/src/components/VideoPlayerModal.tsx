import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  Play, 
  Pause, 
  Maximize, 
  Minimize,
  RotateCcw, 
  Rewind,
  FastForward, 
  CheckCircle, 
  Receipt, 
  ShieldCheck,
  ChevronRight,
  SlidersHorizontal,
  Captions
} from 'lucide-react';
import { VideoPurchase } from '../types';
import { encodeEmailToGrid } from '../utils/forensicPattern';

export interface PlayableVideoData {
  id: string;
  title: string;
  fullVideoUrl: string;
  thumbnail?: string;
  poster?: string;
  speaker?: string;
  speakerRole?: string;
  duration?: string;
  category?: string;
  description?: string;
  keyTakeaways?: string[];
  tags?: string[];
}

interface VideoPlayerModalProps {
  isOpen: boolean;
  video: PlayableVideoData | null;
  purchase: VideoPurchase | null;
  isOrganizerPreview?: boolean;
  viewerEmail?: string;
  onClose: () => void;
  onViewReceipt: (purchase: VideoPurchase) => void;
}

export const extractYouTubeId = (url?: string): string | null => {
  if (!url) return null;
  const trimmed = url.trim();
  const regExp = /^.*(?:youtu\.be\/|v\/|u\/\w\/|embed\/|shorts\/|live\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = trimmed.match(regExp);
  if (match && match[1].length === 11) {
    return match[1];
  }
  if (trimmed.length === 11 && /^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
};

const QUALITY_LABELS: Record<string, string> = {
  highres: '4K',
  hd2160: '2160p',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
  default: 'Auto',
  auto: 'Auto',
};

const DEFAULT_QUALITY_LEVELS = ['default', 'hd1080', 'hd720', 'large', 'medium', 'small'];

const formatQualityLabel = (q: string): string => QUALITY_LABELS[q] || q.toUpperCase();

interface CaptionTrack {
  id: string;
  languageCode: string;
  label: string;
  raw: any;
}

const CAPTION_SIZES = [
  { label: 'Small', value: -1 },
  { label: 'Normal', value: 0 },
  { label: 'Large', value: 1 },
] as const;

// Singleton loader for the official YouTube IFrame Player API
let ytApiPromise: Promise<any> | null = null;
const loadYouTubeIframeApi = (): Promise<any> => {
  const win = window as any;
  if (win.YT && win.YT.Player) {
    return Promise.resolve(win.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevReady = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(win.YT);
    };

    const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
};

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  isOpen,
  video,
  purchase,
  isOrganizerPreview = false,
  viewerEmail,
  onClose,
  onViewReceipt,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const ytMountRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<any>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [hasEnded, setHasEnded] = useState<boolean>(false);
  const [ytReady, setYtReady] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState<boolean>(false);
  const [selectedQuality, setSelectedQuality] = useState<string>('default');
  const [activeQuality, setActiveQuality] = useState<string>('default');
  const [availableQualities, setAvailableQualities] = useState<string[]>(DEFAULT_QUALITY_LEVELS);
  const [showQualityMenu, setShowQualityMenu] = useState<boolean>(false);
  const [captionTracks, setCaptionTracks] = useState<CaptionTrack[]>([]);
  const [selectedCaptionId, setSelectedCaptionId] = useState<string>('off');
  const [captionFontSize, setCaptionFontSize] = useState<number>(0);
  const [showCaptionsMenu, setShowCaptionsMenu] = useState<boolean>(false);
  const desiredCaptionRef = useRef<{ id: string; langCode: string; rawTrack?: any; fontSize: number }>({
    id: 'off',
    langCode: 'off',
    fontSize: 0,
  });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState<boolean>(false);

  const youtubeId = video ? extractYouTubeId(video.fullVideoUrl) : null;
  const inAnyFullscreen = isFullscreen || isPseudoFullscreen;
  const displayEmail = purchase?.userEmail || viewerEmail || 'Member Access';
  const forensicGrid = useMemo(() => encodeEmailToGrid(displayEmail), [displayEmail]);

  // Mount & manage YouTube IFrame API player with controls=0 (hides Copy Link, YouTube logo, Share, etc.)
  useEffect(() => {
    if (!isOpen || !youtubeId) return;

    let cancelled = false;
    let pollTimer: number | null = null;

    setYtReady(false);
    setIsPlaying(false);
    setHasEnded(false);
    setCurrentTime(0);
    setDuration(0);
    setPlaybackSpeed(1);
    setShowSpeedMenu(false);
    setSelectedQuality('default');
    setActiveQuality('default');
    setAvailableQualities(DEFAULT_QUALITY_LEVELS);
    setShowQualityMenu(false);
    setCaptionTracks([]);
    setSelectedCaptionId('off');
    setCaptionFontSize(0);
    setShowCaptionsMenu(false);
    desiredCaptionRef.current = { id: 'off', langCode: 'off', fontSize: 0 };

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !ytMountRef.current) return;

      const mountEl = ytMountRef.current;
      mountEl.innerHTML = '';
      const targetDiv = document.createElement('div');
      targetDiv.style.width = '100%';
      targetDiv.style.height = '100%';
      mountEl.appendChild(targetDiv);

      const syncCaptionTracks = (playerInst: any) => {
        const rawList =
          playerInst.getOption?.('captions', 'tracklist') ||
          playerInst.getOption?.('cc', 'tracklist') ||
          [];
        if (Array.isArray(rawList) && rawList.length > 0) {
          const seen = new Set<string>();
          const parsed: CaptionTrack[] = [];
          for (const t of rawList) {
            const code = t?.languageCode;
            const trackId = `${code}:${t?.kind || 'std'}`;
            if (!code || seen.has(trackId)) continue;
            seen.add(trackId);
            parsed.push({
              id: trackId,
              languageCode: code,
              label: t.displayName || t.languageName || t.name || code.toUpperCase(),
              raw: t,
            });
          }
          if (parsed.length > 0) {
            setCaptionTracks(parsed);
          }
        }
      };

      const player = new YT.Player(targetDiv, {
        host: 'https://www.youtube-nocookie.com',
        videoId: youtubeId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          cc_load_policy: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: any) => {
            if (cancelled) return;
            const p = event.target;
            ytPlayerRef.current = p;

            // Harden iframe attributes: no clipboard-write and no native iframe fullscreen
            const iframe = p.getIframe?.();
            if (iframe) {
              iframe.style.width = '100%';
              iframe.style.height = '100%';
              iframe.style.border = '0';
              iframe.setAttribute(
                'allow',
                'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture'
              );
              iframe.removeAttribute('allowfullscreen');
            }

            setYtReady(true);
            const dur = p.getDuration?.();
            if (typeof dur === 'number' && !isNaN(dur) && dur > 0) {
              setDuration(dur);
            }
            p.unMute?.();
            p.setVolume?.(100);

            const syncQualities = (playerInst: any) => {
              const levels = playerInst.getAvailableQualityLevels?.();
              if (Array.isArray(levels) && levels.length > 0) {
                const normalized = levels.map((lvl: string) => (lvl === 'auto' ? 'default' : lvl));
                const withoutDefault = normalized.filter((lvl: string) => lvl !== 'default');
                setAvailableQualities(['default', ...Array.from(new Set(withoutDefault))]);
              }
              const currentQ = playerInst.getPlaybackQuality?.();
              if (typeof currentQ === 'string' && currentQ && currentQ !== 'unknown') {
                setActiveQuality(currentQ);
              }
            };
            syncQualities(p);
            try {
              p.loadModule?.('captions');
              syncCaptionTracks(p);
            } catch {
              // Captions module may load asynchronously after playback starts
            }

            try {
              p.playVideo?.();
            } catch {
              // Autoplay may be blocked until user clicks play
            }

            pollTimer = window.setInterval(() => {
              if (!ytPlayerRef.current) return;
              const t = ytPlayerRef.current.getCurrentTime?.();
              const d = ytPlayerRef.current.getDuration?.();
              if (typeof t === 'number' && !isNaN(t)) setCurrentTime(t);
              if (typeof d === 'number' && !isNaN(d) && d > 0) setDuration(d);
            }, 250);
          },
          onApiChange: (event: any) => {
            if (cancelled) return;
            const p = event.target;
            syncCaptionTracks(p);
            const desired = desiredCaptionRef.current;
            if (desired.id === 'off') {
              p.setOption?.('captions', 'track', {});
              p.setOption?.('cc', 'track', {});
            } else {
              const payload = desired.rawTrack || { languageCode: desired.langCode };
              p.setOption?.('captions', 'track', payload);
              p.setOption?.('cc', 'track', payload);
              p.setOption?.('captions', 'fontSize', desired.fontSize);
            }
          },
          onStateChange: (event: any) => {
            if (cancelled) return;
            const state = event.data;
            if (state === YT.PlayerState.PLAYING) {
              setIsPlaying(true);
              setHasEnded(false);
              const d = event.target.getDuration?.();
              if (typeof d === 'number' && !isNaN(d) && d > 0) setDuration(d);
              const levels = event.target.getAvailableQualityLevels?.();
              if (Array.isArray(levels) && levels.length > 0) {
                const normalized = levels.map((lvl: string) => (lvl === 'auto' ? 'default' : lvl));
                const withoutDefault = normalized.filter((lvl: string) => lvl !== 'default');
                setAvailableQualities(['default', ...Array.from(new Set(withoutDefault))]);
              }
              const currentQ = event.target.getPlaybackQuality?.();
              if (typeof currentQ === 'string' && currentQ && currentQ !== 'unknown') {
                setActiveQuality(currentQ);
              }
              try {
                event.target.loadModule?.('captions');
              } catch {
                // Ignore if already loaded
              }
              syncCaptionTracks(event.target);
              window.setTimeout(() => {
                if (!cancelled && ytPlayerRef.current) {
                  syncCaptionTracks(ytPlayerRef.current);
                }
              }, 800);
            } else if (state === YT.PlayerState.PAUSED) {
              setIsPlaying(false);
            } else if (state === YT.PlayerState.ENDED) {
              setIsPlaying(false);
              setHasEnded(true);
            }
          },
          onPlaybackQualityChange: (event: any) => {
            if (cancelled) return;
            if (typeof event?.data === 'string' && event.data && event.data !== 'unknown') {
              setActiveQuality(event.data);
            }
          },
        },
      });

      ytPlayerRef.current = player;
    });

    return () => {
      cancelled = true;
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy?.();
        } catch {
          // Ignore teardown error
        }
        ytPlayerRef.current = null;
      }
      if (ytMountRef.current) {
        ytMountRef.current.innerHTML = '';
      }
    };
  }, [isOpen, youtubeId]);

  // Direct HTML5 video autoplay when not a YouTube video
  useEffect(() => {
    if (isOpen && videoRef.current && !youtubeId) {
      setHasEnded(false);
      videoRef.current.currentTime = 0;
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }
  }, [isOpen, video, youtubeId]);

  // Keep fullscreen state synced with Esc / native fullscreen exit
  useEffect(() => {
    const handleFsChange = () => {
      const fsEl = document.fullscreenElement || (document as any).webkitFullscreenElement;
      setIsFullscreen(Boolean(fsEl));
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isPseudoFullscreen) {
        setIsPseudoFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPseudoFullscreen]);

  // Reset fullscreen state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setIsPseudoFullscreen(false);
      setIsFullscreen(false);
    }
  }, [isOpen]);

  // Lock background page scroll while the video player modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen]);

  if (!isOpen || !video) return null;

  const togglePlay = () => {
    if (youtubeId) {
      const p = ytPlayerRef.current;
      if (!p || !ytReady) return;
      try {
        if (hasEnded) {
          p.seekTo?.(0, true);
          p.playVideo?.();
          setHasEnded(false);
          setIsPlaying(true);
          return;
        }
        if (isPlaying) {
          p.pauseVideo?.();
          setIsPlaying(false);
        } else {
          p.playVideo?.();
          setIsPlaying(true);
        }
      } catch {
        setIsPlaying(false);
      }
      return;
    }

    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      setHasEnded(false);
      const playPromise = videoRef.current.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else {
        setIsPlaying(true);
      }
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const skipBy = (deltaSec: number) => {
    const next = Math.max(0, Math.min(duration || 0, currentTime + deltaSec));
    if (youtubeId) {
      ytPlayerRef.current?.seekTo?.(next, true);
      setCurrentTime(next);
      if (hasEnded && next < (duration || 0)) setHasEnded(false);
      return;
    }
    if (videoRef.current) {
      videoRef.current.currentTime = next;
      setCurrentTime(next);
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
      if (!duration && videoRef.current.duration) {
        setDuration(videoRef.current.duration);
      }
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const targetTime = parseFloat(e.target.value);
    setCurrentTime(targetTime);
    if (youtubeId) {
      ytPlayerRef.current?.seekTo?.(targetTime, true);
      if (hasEnded) {
        setHasEnded(false);
        ytPlayerRef.current?.playVideo?.();
      }
      return;
    }
    if (videoRef.current) {
      videoRef.current.currentTime = targetTime;
    }
  };

  const setSpeed = (spd: number) => {
    setPlaybackSpeed(spd);
    if (youtubeId) {
      ytPlayerRef.current?.setPlaybackRate?.(spd);
    } else if (videoRef.current) {
      videoRef.current.playbackRate = spd;
    }
    setShowSpeedMenu(false);
  };

  const selectQuality = (quality: string) => {
    setSelectedQuality(quality);
    if (youtubeId && ytPlayerRef.current) {
      if (quality === 'default') {
        ytPlayerRef.current.setPlaybackQualityRange?.('tiny', 'highres');
        ytPlayerRef.current.setPlaybackQuality?.('default');
      } else {
        ytPlayerRef.current.setPlaybackQualityRange?.(quality, quality);
        ytPlayerRef.current.setPlaybackQuality?.(quality);
      }
      const updated = ytPlayerRef.current.getPlaybackQuality?.();
      if (typeof updated === 'string' && updated && updated !== 'unknown') {
        setActiveQuality(updated);
      }
    }
    setShowQualityMenu(false);
  };

  const selectCaption = (id: string, langCode: string, rawTrack?: any) => {
    setSelectedCaptionId(id);
    desiredCaptionRef.current = {
      id,
      langCode,
      rawTrack,
      fontSize: captionFontSize,
    };
    if (youtubeId && ytPlayerRef.current) {
      const p = ytPlayerRef.current;
      if (id === 'off') {
        p.setOption?.('captions', 'track', {});
        p.setOption?.('cc', 'track', {});
      } else {
        p.loadModule?.('captions');
        const payload = rawTrack || { languageCode: langCode };
        p.setOption?.('captions', 'track', payload);
        p.setOption?.('cc', 'track', payload);
        p.setOption?.('captions', 'fontSize', captionFontSize);
      }
    }
    setShowCaptionsMenu(false);
  };

  const selectCaptionSize = (size: number) => {
    setCaptionFontSize(size);
    desiredCaptionRef.current = { ...desiredCaptionRef.current, fontSize: size };
    if (youtubeId && ytPlayerRef.current) {
      ytPlayerRef.current.setOption?.('captions', 'fontSize', size);
      ytPlayerRef.current.setOption?.('cc', 'fontSize', size);
    }
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    const docAny = document as any;
    const elAny = containerRef.current as any;
    const activeFsElement = document.fullscreenElement || docAny.webkitFullscreenElement;

    if (activeFsElement) {
      try {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (docAny.webkitExitFullscreen) {
          await docAny.webkitExitFullscreen();
        }
      } catch {
        setIsFullscreen(false);
      }
      return;
    }

    if (isPseudoFullscreen) {
      setIsPseudoFullscreen(false);
      return;
    }

    // Fullscreen the outer wrapper so watermarks & custom controls always stay visible
    try {
      if (containerRef.current.requestFullscreen) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (elAny.webkitRequestFullscreen) {
        await elAny.webkitRequestFullscreen();
        setIsFullscreen(true);
      } else {
        setIsPseudoFullscreen(true);
      }
    } catch {
      setIsPseudoFullscreen(true);
    }
  };

  const formatSeconds = (sec: number) => {
    if (!sec || isNaN(sec)) return '0:00';
    const hrs = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    if (hrs > 0) {
      return `${hrs}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
    }
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return createPortal(
    <AnimatePresence>
      <div className="fixed inset-0 z-[90] flex items-center justify-center p-3 md:p-6 bg-emerald-950/70 backdrop-blur-sm overscroll-contain">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.25 }}
          className={`relative w-full max-w-5xl max-h-[94vh] bg-[#FAF9F5] border border-emerald-950/20 rounded-2xl shadow-2xl flex flex-col text-emerald-950 overscroll-contain ${
            isPseudoFullscreen ? 'overflow-hidden' : 'overflow-y-auto'
          }`}
        >
          {/* Top Bar */}
          <div className="sticky top-0 z-40 flex items-center justify-between px-4 md:px-5 py-3.5 bg-[#FAF9F5] border-b border-emerald-950/10 shrink-0">
            <div className="flex items-center space-x-2.5 truncate">
              <span className="bg-emerald-100 text-emerald-900 border border-emerald-800/20 text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full font-bold flex items-center space-x-1 shrink-0">
                <CheckCircle className="w-3 h-3 text-emerald-700" />
                <span>{isOrganizerPreview && !purchase ? 'ORGANIZER PREVIEW' : 'UNLOCKED • ₹9'}</span>
              </span>
              <h3 className="font-serif italic font-bold text-base md:text-lg text-emerald-950 truncate">
                {video.title}
              </h3>
            </div>

            <div className="flex items-center space-x-2 shrink-0">
              {purchase && (
                <button
                  type="button"
                  onClick={() => onViewReceipt(purchase)}
                  className="hidden sm:inline-flex items-center space-x-1.5 text-xs font-mono font-bold bg-white hover:bg-emerald-50 border border-emerald-950/15 text-emerald-950 px-3 py-1.5 rounded-xl transition-colors cursor-pointer shadow-sm"
                >
                  <Receipt className="w-3.5 h-3.5 text-emerald-800" />
                  <span>Receipt</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-emerald-950/60 hover:text-emerald-950 rounded-lg hover:bg-emerald-950/5 transition-colors cursor-pointer"
                aria-label="Close video player"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Framed Video Viewport Area */}
          <div className="px-4 pt-4 md:px-6 md:pt-5 bg-[#FAF9F5]">
            <div
              ref={containerRef}
              onContextMenu={(e) => e.preventDefault()}
              className={
                isPseudoFullscreen
                  ? 'fixed inset-0 z-[100] w-screen h-screen bg-black flex items-center justify-center group select-none overflow-hidden'
                  : 'relative w-full bg-black aspect-video rounded-xl border border-emerald-950/15 shadow-md flex items-center justify-center group select-none overflow-hidden'
              }
            >
              {youtubeId ? (
                /* Exact 16:9 clipped stage with vertical overscan so YouTube's top title/avatar and bottom Copy Link + YouTube logo fall completely outside the visible frame */
                <div
                  className={
                    inAnyFullscreen
                      ? 'relative w-[min(100vw,calc(100vh*16/9))] h-[min(100vh,calc(100vw*9/16))] overflow-hidden pointer-events-none select-none'
                      : 'relative w-full h-full overflow-hidden pointer-events-none select-none'
                  }
                >
                  <div
                    ref={ytMountRef}
                    className={
                      selectedCaptionId !== 'off'
                        ? 'absolute inset-0 w-full h-full pointer-events-none select-none'
                        : 'absolute inset-x-0 -top-[68px] h-[calc(100%+136px)] w-full pointer-events-none select-none'
                    }
                  />
                </div>
              ) : (
                /* Direct HTML5 MP4 Stream */
                <video
                  ref={videoRef}
                  src={video.fullVideoUrl}
                  poster={video.thumbnail || video.poster}
                  onTimeUpdate={handleTimeUpdate}
                  onLoadedMetadata={handleLoadedMetadata}
                  onEnded={() => {
                    setIsPlaying(false);
                    setHasEnded(true);
                  }}
                  className="w-full h-full object-contain pointer-events-none"
                  playsInline
                />
              )}

              {/* Full Interactive Click-Shield (blocks all iframe interaction/right-click & toggles play/pause on click) */}
              <div
                onClick={togglePlay}
                onContextMenu={(e) => e.preventDefault()}
                className="absolute inset-0 z-10 cursor-pointer"
              />

              {/* Hidden 6x5 Forensic Micro-Dot Pattern across all 4 corners + slightly dimmed center (no text, preserved in fullscreen) */}
              {[
                { key: 'tl', className: 'top-3.5 left-3.5 z-30 opacity-35' },
                { key: 'tr', className: 'top-3.5 right-3.5 z-30 opacity-40' },
                { key: 'bl', className: 'bottom-[16%] left-3.5 z-20 opacity-30' },
                { key: 'br', className: 'bottom-[16%] right-3.5 z-20 opacity-30' },
                { key: 'mid', className: 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 opacity-15' },
              ].map(({ key, className }) => (
                <div
                  key={key}
                  aria-hidden="true"
                  className={`absolute pointer-events-none select-none grid grid-cols-6 gap-[3px] ${className}`}
                >
                  {forensicGrid.map((row, r) =>
                    row.map((lit, c) => (
                      <span
                        key={`${key}-${r}-${c}`}
                        className={`w-[5px] h-[5px] rounded-full ${
                          lit
                            ? 'bg-white/80 shadow-[0_0_2px_rgba(0,0,0,0.85)]'
                            : 'bg-black/35'
                        }`}
                      />
                    ))
                  )}
                </div>
              ))}

              {/* Top scrim when paused with captions enabled so YouTube's paused title bar stays hidden */}
              {youtubeId && selectedCaptionId !== 'off' && !isPlaying && (
                <div className="absolute top-0 inset-x-0 h-20 z-20 pointer-events-none bg-gradient-to-b from-emerald-950 via-emerald-950/90 to-transparent" />
              )}

              {/* Center Play / Replay Overlay (also covers YouTube end-screen completely when video finishes) */}
              {(!isPlaying || hasEnded) && (
                <div
                  onClick={togglePlay}
                  className={`absolute inset-0 z-20 flex flex-col items-center justify-center cursor-pointer transition-opacity ${
                    hasEnded ? 'bg-emerald-950/90 backdrop-blur-sm' : 'bg-emerald-950/35'
                  }`}
                >
                  <div className="w-16 h-16 md:w-20 md:h-20 rounded-full bg-emerald-900 hover:bg-emerald-800 border-2 border-[#FAF9F5]/80 text-[#FAF9F5] flex items-center justify-center shadow-2xl transform hover:scale-105 transition-transform">
                    {hasEnded ? (
                      <RotateCcw className="w-8 h-8 md:w-9 md:h-9" />
                    ) : (
                      <Play className="w-8 h-8 md:w-10 md:h-10 ml-1 fill-current" />
                    )}
                  </div>
                  {hasEnded && (
                    <span className="mt-3 text-xs font-mono font-bold uppercase tracking-widest text-[#FAF9F5]">
                      Replay Recording
                    </span>
                  )}
                  {youtubeId && !ytReady && (
                    <span className="mt-3 text-[11px] font-mono text-[#FAF9F5]/80">
                      Loading protected stream...
                    </span>
                  )}
                </div>
              )}

              {/* Custom Protected Bottom Controls Bar (Fullscreen cleanly in bottom-right corner) */}
              <div
                onClick={(e) => e.stopPropagation()}
                className={`absolute bottom-0 inset-x-0 z-30 bg-gradient-to-t from-emerald-950/95 via-emerald-950/80 to-transparent p-3 md:p-4 transition-opacity flex flex-col space-y-2 ${
                  !isPlaying || hasEnded ? 'opacity-100' : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'
                }`}
              >
                {/* Progress / Seek Slider */}
                <div className="flex items-center space-x-2">
                  <input
                    type="range"
                    min="0"
                    max={duration || 100}
                    step="0.25"
                    value={Math.min(currentTime, duration || 100)}
                    onChange={handleSeek}
                    aria-label="Seek video"
                    className="w-full h-1.5 bg-white/30 rounded-lg appearance-none cursor-pointer accent-emerald-400 hover:accent-emerald-300"
                  />
                </div>

                {/* Controls Lower Row */}
                <div className="flex items-center justify-between text-xs text-[#FAF9F5]">
                  <div className="flex items-center space-x-2 sm:space-x-3">
                    <button
                      type="button"
                      onClick={togglePlay}
                      className="p-1 hover:text-emerald-300 transition-colors cursor-pointer"
                      title={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => skipBy(-10)}
                      className="inline-flex items-center space-x-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[#FAF9F5] font-mono text-[11px] font-bold transition-colors cursor-pointer"
                      title="Backward 10 seconds"
                    >
                      <Rewind className="w-3.5 h-3.5 text-emerald-300" />
                      <span>-10s</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => skipBy(10)}
                      className="inline-flex items-center space-x-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[#FAF9F5] font-mono text-[11px] font-bold transition-colors cursor-pointer"
                      title="Forward 10 seconds"
                    >
                      <span>+10s</span>
                      <FastForward className="w-3.5 h-3.5 text-emerald-300" />
                    </button>

                    {/* Time Counter */}
                    <div className="font-mono text-[11px] text-emerald-100/90 pl-1">
                      {formatSeconds(currentTime)} / {formatSeconds(duration)}
                    </div>
                  </div>

                  {/* Right Controls: Captions (CC) + Quality + Speed + Protected Fullscreen at Bottom-Right Corner */}
                  <div className="flex items-center space-x-1.5 sm:space-x-2.5">
                    {youtubeId && (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            const nextOpen = !showCaptionsMenu;
                            setShowCaptionsMenu(nextOpen);
                            setShowQualityMenu(false);
                            setShowSpeedMenu(false);
                            if (nextOpen && ytPlayerRef.current) {
                              ytPlayerRef.current.loadModule?.('captions');
                              const rawList =
                                ytPlayerRef.current.getOption?.('captions', 'tracklist') ||
                                ytPlayerRef.current.getOption?.('cc', 'tracklist') ||
                                [];
                              if (Array.isArray(rawList) && rawList.length > 0) {
                                const seen = new Set<string>();
                                const parsed: CaptionTrack[] = [];
                                for (const t of rawList) {
                                  const code = t?.languageCode;
                                  const trackId = `${code}:${t?.kind || 'std'}`;
                                  if (!code || seen.has(trackId)) continue;
                                  seen.add(trackId);
                                  parsed.push({
                                    id: trackId,
                                    languageCode: code,
                                    label: t.displayName || t.languageName || t.name || code.toUpperCase(),
                                    raw: t,
                                  });
                                }
                                if (parsed.length > 0) setCaptionTracks(parsed);
                              }
                            }
                          }}
                          className={`inline-flex items-center space-x-1 font-mono font-bold text-[11px] px-2 py-1 rounded-md transition-colors cursor-pointer ${
                            selectedCaptionId !== 'off'
                              ? 'bg-emerald-400 text-emerald-950 shadow-sm'
                              : 'bg-white/15 hover:bg-white/25 text-[#FAF9F5]'
                          }`}
                          title="Captions (CC)"
                        >
                          <Captions className={`w-3.5 h-3.5 ${selectedCaptionId !== 'off' ? 'text-emerald-950' : 'text-emerald-300'}`} />
                          <span>CC</span>
                        </button>

                        {showCaptionsMenu && (
                          <div className="absolute bottom-9 right-0 bg-[#FAF9F5] border border-emerald-950/20 rounded-xl shadow-xl py-1 w-48 text-left z-40 font-mono text-xs text-emerald-950">
                            <div className="px-3 py-1 text-[9px] uppercase tracking-wider text-emerald-900/60 border-b border-emerald-950/10 font-bold">
                              Captions (CC)
                            </div>
                            <div className="max-h-36 overflow-y-auto">
                              <div
                                onClick={() => selectCaption('off', 'off')}
                                className={`py-1.5 px-3 hover:bg-emerald-100 cursor-pointer ${
                                  selectedCaptionId === 'off'
                                    ? 'text-emerald-900 font-bold bg-emerald-100/80'
                                    : 'text-emerald-950/80'
                                }`}
                              >
                                Off
                              </div>
                              {captionTracks.length > 0 ? (
                                captionTracks.map((track) => (
                                  <div
                                    key={track.id}
                                    onClick={() => selectCaption(track.id, track.languageCode, track.raw)}
                                    className={`py-1.5 px-3 hover:bg-emerald-100 cursor-pointer truncate ${
                                      selectedCaptionId === track.id
                                        ? 'text-emerald-900 font-bold bg-emerald-100/80'
                                        : 'text-emerald-950/80'
                                    }`}
                                    title={track.label}
                                  >
                                    {track.label}
                                  </div>
                                ))
                              ) : (
                                <div
                                  onClick={() => selectCaption('en:auto', 'en')}
                                  className={`py-1.5 px-3 hover:bg-emerald-100 cursor-pointer ${
                                    selectedCaptionId === 'en:auto'
                                      ? 'text-emerald-900 font-bold bg-emerald-100/80'
                                      : 'text-emerald-950/80'
                                  }`}
                                >
                                  English (Auto)
                                </div>
                              )}
                            </div>
                            <div className="border-t border-emerald-950/10 px-2.5 py-1.5">
                              <div className="text-[9px] uppercase tracking-wider text-emerald-900/60 font-bold mb-1">
                                Text Size
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                {CAPTION_SIZES.map((sz) => (
                                  <button
                                    key={sz.label}
                                    type="button"
                                    onClick={() => selectCaptionSize(sz.value)}
                                    className={`py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                                      captionFontSize === sz.value
                                        ? 'bg-emerald-900 text-[#FAF9F5]'
                                        : 'bg-emerald-950/5 text-emerald-950/75 hover:bg-emerald-100'
                                    }`}
                                  >
                                    {sz.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {youtubeId && (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setShowQualityMenu(!showQualityMenu);
                            setShowSpeedMenu(false);
                            setShowCaptionsMenu(false);
                          }}
                          className="inline-flex items-center space-x-1 font-mono font-bold text-[11px] px-2 py-1 rounded-md bg-white/15 hover:bg-white/25 text-[#FAF9F5] transition-colors cursor-pointer"
                          title="Video Quality"
                        >
                          <SlidersHorizontal className="w-3 h-3 text-emerald-300" />
                          <span>
                            {selectedQuality === 'default'
                              ? activeQuality && activeQuality !== 'default'
                                ? `Auto (${formatQualityLabel(activeQuality)})`
                                : 'Auto'
                              : formatQualityLabel(selectedQuality)}
                          </span>
                        </button>

                        {showQualityMenu && (
                          <div className="absolute bottom-9 right-0 bg-[#FAF9F5] border border-emerald-950/20 rounded-xl shadow-xl py-1 w-28 text-center z-40 font-mono text-xs text-emerald-950">
                            <div className="px-2 py-1 text-[9px] uppercase tracking-wider text-emerald-900/60 border-b border-emerald-950/10 font-bold">
                              Quality
                            </div>
                            {availableQualities.map((q) => (
                              <div
                                key={q}
                                onClick={() => selectQuality(q)}
                                className={`py-1.5 px-2 hover:bg-emerald-100 cursor-pointer ${
                                  selectedQuality === q
                                    ? 'text-emerald-900 font-bold bg-emerald-100/80'
                                    : 'text-emerald-950/80'
                                }`}
                              >
                                {q === 'default' && activeQuality && activeQuality !== 'default'
                                  ? `Auto (${formatQualityLabel(activeQuality)})`
                                  : formatQualityLabel(q)}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowSpeedMenu(!showSpeedMenu);
                          setShowQualityMenu(false);
                          setShowCaptionsMenu(false);
                        }}
                        className="font-mono font-bold text-[11px] px-2 py-1 rounded-md bg-white/15 hover:bg-white/25 text-[#FAF9F5] transition-colors cursor-pointer"
                        title="Playback Speed"
                      >
                        {playbackSpeed}x
                      </button>

                      {showSpeedMenu && (
                        <div className="absolute bottom-9 right-0 bg-[#FAF9F5] border border-emerald-950/20 rounded-xl shadow-xl py-1 w-20 text-center z-40 font-mono text-xs text-emerald-950">
                          {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                            <div
                              key={spd}
                              onClick={() => setSpeed(spd)}
                              className={`py-1 hover:bg-emerald-100 cursor-pointer ${
                                playbackSpeed === spd ? 'text-emerald-900 font-bold bg-emerald-100/80' : 'text-emerald-950/80'
                              }`}
                            >
                              {spd}x
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#FAF9F5] hover:bg-emerald-50 text-emerald-950 font-mono text-[11px] font-bold transition-colors cursor-pointer shadow-sm"
                      title={inAnyFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                    >
                      {inAnyFullscreen ? (
                        <>
                          <Minimize className="w-3.5 h-3.5 text-emerald-900" />
                          <span className="hidden sm:inline">Exit</span>
                        </>
                      ) : (
                        <>
                          <Maximize className="w-3.5 h-3.5 text-emerald-900" />
                          <span className="hidden sm:inline">Fullscreen</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Under-Video Details & Invariants */}
          <div className="p-4 md:p-6 bg-[#FAF9F5] space-y-4">
            {purchase && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-emerald-950 text-[#FAF9F5] p-3.5 rounded-xl gap-2 shadow-sm">
                <div className="flex items-center space-x-2 text-xs">
                  <ShieldCheck className="w-4 h-4 text-emerald-300 flex-shrink-0" />
                  <span className="text-emerald-100">
                    Paid via Razorpay: <span className="font-mono text-white font-bold">₹9.00</span> • Linked to{' '}
                    <span className="font-mono text-emerald-200">{purchase.userEmail}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onViewReceipt(purchase)}
                  className="text-xs font-mono font-bold text-emerald-300 hover:text-white underline flex items-center space-x-1 cursor-pointer self-start sm:self-auto"
                >
                  <span>Txn: {purchase.razorpayPaymentId.substring(0, 14)}...</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="md:col-span-2 space-y-3">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-emerald-800 font-mono">
                  <span className="font-bold text-emerald-950">Speaker: {video.speaker}</span>
                  {video.speakerRole && (
                    <>
                      <span className="text-emerald-950/30">•</span>
                      <span>{video.speakerRole}</span>
                    </>
                  )}
                </div>

                <p className="text-sm text-emerald-950/80 leading-relaxed font-sans">
                  {video.description}
                </p>

                {/* Key takeaways if present */}
                {video.keyTakeaways && video.keyTakeaways.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <h4 className="text-xs font-mono uppercase font-bold text-emerald-900 tracking-wider">
                      Core Technical Takeaways:
                    </h4>
                    <ul className="space-y-1">
                      {video.keyTakeaways.map((takeaway, idx) => (
                        <li key={idx} className="flex items-start space-x-2 text-xs text-emerald-950/80 font-sans">
                          <span className="text-emerald-700 font-bold">•</span>
                          <span>{takeaway}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Tags & Meta */}
              <div className="space-y-3 bg-white border border-emerald-950/10 p-4 rounded-xl shadow-sm">
                <h4 className="text-xs font-mono font-bold text-emerald-950 uppercase tracking-wider">
                  Session Recording Details
                </h4>
                <div className="space-y-1.5 text-xs text-emerald-900/75 font-sans">
                  {video.category && (
                    <div className="flex justify-between gap-2">
                      <span>Category:</span>
                      <span className="font-semibold text-emerald-950">{video.category}</span>
                    </div>
                  )}
                  {video.duration && (
                    <div className="flex justify-between gap-2">
                      <span>Duration:</span>
                      <span className="font-semibold text-emerald-950">{video.duration}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span>Access Status:</span>
                    <span className="font-bold text-emerald-800">
                      {isOrganizerPreview && !purchase ? 'Organizer Preview' : 'Full Video Unlocked'}
                    </span>
                  </div>
                </div>

                {video.tags && video.tags.length > 0 && (
                  <div className="pt-2 border-t border-emerald-950/10 flex flex-wrap gap-1.5">
                    {video.tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[10px] font-mono font-medium bg-emerald-100/80 text-emerald-900 px-2 py-0.5 rounded-full border border-emerald-800/15"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
};

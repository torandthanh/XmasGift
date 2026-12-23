/**
 * YouTubeMusic — plays a Christmas song from YouTube once the gift is open.
 *
 * The player is created early (from the Start button, a user gesture) so that
 * browsers allow it to start with sound later. If a browser still blocks it
 * (often iOS Safari), the small player stays visible and the user can tap it.
 */

/** The song played after the gift opens. Paste another YouTube link here to change it. */
export const XMAS_SONG = {
  url: 'https://www.youtube.com/watch?v=aAkMkVFwAoo',
  title: 'All I Want for Christmas Is You — Mariah Carey',
};

export type SongState = 'idle' | 'loading' | 'playing' | 'paused' | 'blocked' | 'error';

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  mute(): void;
  unMute(): void;
  getPlayerState(): number;
  destroy(): void;
}

declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, opts: unknown) => YTPlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_PLAYING = 1;
const YT_PAUSED = 2;
const YT_ENDED = 0;

let apiPromise: Promise<void> | null = null;
function loadApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  apiPromise ??= new Promise<void>((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      apiPromise = null;
      s.remove();
      reject(new Error('YouTube API failed to load'));
    };
    document.head.appendChild(s);
  });
  return apiPromise;
}

/** Accepts a youtube.com / youtu.be / embed / shorts link, or a bare 11-character id. */
export function videoIdFrom(url: string): string | null {
  const m = url.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([\w-]{11})/);
  if (m) return m[1];
  return /^[\w-]{11}$/.test(url) ? url : null;
}

export class YouTubeMusic {
  private host: HTMLDivElement;
  private caption: HTMLDivElement;
  private player: YTPlayer | null = null;
  private ready: Promise<void> | null = null;
  private wantPlay = false;
  private blockTimer = 0;
  private muted = false;
  private videoId: string | null;
  state: SongState = 'idle';
  onState: (s: SongState) => void = () => {};

  constructor(private song = XMAS_SONG) {
    this.videoId = videoIdFrom(song.url);
    this.host = document.createElement('div');
    this.host.className = 'song-player';
    this.host.setAttribute('aria-live', 'polite');
    const frame = document.createElement('div');
    frame.className = 'song-frame';
    frame.appendChild(document.createElement('div')); // replaced by the YouTube iframe
    this.caption = document.createElement('div');
    this.caption.className = 'song-caption';
    this.host.append(frame, this.caption);
    document.body.appendChild(this.host);
  }

  /** Loads the YouTube player ahead of time. Call it from a user gesture. */
  prepare(): Promise<void> {
    if (!this.videoId) return Promise.reject(new Error('Invalid YouTube link: ' + this.song.url));
    this.ready ??= loadApi()
      .then(
        () =>
          new Promise<void>((resolve, reject) => {
            const slot = this.host.querySelector('.song-frame > div') as HTMLElement;
            this.player = new window.YT!.Player(slot, {
              videoId: this.videoId,
              width: '100%',
              height: '100%',
              playerVars: { playsinline: 1, rel: 0, controls: 1 },
              events: {
                onReady: () => {
                  if (this.muted) this.player!.mute();
                  resolve();
                },
                onStateChange: (e: { data: number }) => this.onPlayerState(e.data),
                onError: () => {
                  clearTimeout(this.blockTimer);
                  this.set('error');
                  reject(new Error('YouTube player error'));
                },
              },
            });
          }),
      )
      .catch((e) => {
        this.ready = null;
        throw e;
      });
    return this.ready;
  }

  /** Shows the player and starts the song. */
  play() {
    this.wantPlay = true;
    this.host.classList.add('show');
    this.set('loading');
    this.prepare()
      .then(() => {
        if (!this.wantPlay || !this.player) return;
        if (this.muted) this.player.mute();
        else this.player.unMute();
        this.player.playVideo();
        clearTimeout(this.blockTimer);
        // the browser refused to start it with sound: let the user tap the player
        this.blockTimer = window.setTimeout(() => {
          if (this.wantPlay && this.player?.getPlayerState() !== YT_PLAYING) this.set('blocked');
        }, 3000);
      })
      .catch(() => this.set('error'));
  }

  /** Stops the song and hides the player. */
  stop() {
    this.wantPlay = false;
    clearTimeout(this.blockTimer);
    this.host.classList.remove('show');
    try {
      this.player?.stopVideo();
    } catch {
      /* player not ready yet */
    }
    this.set('idle');
  }

  setMuted(m: boolean) {
    this.muted = m;
    try {
      if (m) this.player?.mute();
      else this.player?.unMute();
    } catch {
      /* player not ready yet */
    }
  }

  dispose() {
    clearTimeout(this.blockTimer);
    try {
      this.player?.destroy();
    } catch {
      /* ignore */
    }
    this.host.remove();
  }

  private onPlayerState(s: number) {
    if (!this.wantPlay) return;
    if (s === YT_PLAYING) {
      clearTimeout(this.blockTimer);
      this.set('playing');
    } else if (s === YT_PAUSED) {
      this.set('paused');
    } else if (s === YT_ENDED) {
      this.player?.seekTo(0, true); // loop the song while the final screen is up
      this.player?.playVideo();
    }
  }

  private set(s: SongState) {
    this.state = s;
    const watch = `https://www.youtube.com/watch?v=${this.videoId ?? ''}`;
    const text: Record<SongState, string> = {
      idle: '',
      loading: 'Đang tải nhạc…',
      playing: `♪ Đang phát: ${this.song.title}`,
      paused: `Đã tạm dừng: ${this.song.title}`,
      blocked: 'Chạm vào video để phát nhạc ♪',
      error: 'Không phát được nhạc ở đây.',
    };
    this.caption.textContent = text[s];
    if (s === 'error' && this.videoId) {
      const a = document.createElement('a');
      a.href = watch;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = ' Mở trên YouTube';
      this.caption.appendChild(a);
    }
    this.onState(s);
  }
}

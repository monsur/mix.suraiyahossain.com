import { TrackData } from "./Types";
import { useState, useRef, useEffect, useCallback } from "react";
import * as Sentry from "@sentry/react";
import NextIcon from "./assets/nexttrack.svg?react";
import PrevIcon from "./assets/prevtrack.svg?react";
import PlayIcon from "./assets/play.svg?react";
import PauseIcon from "./assets/pause.svg?react";
import "./Player.css";
import Logger from "./Logger";

function Player(props: {
  tracks: TrackData[];
  currentTrackPos: number;
  setCurrentTrackPos: (pos: number) => void;
  textColor: string;
}) {
  const currentTrack = props.tracks[props.currentTrackPos];
  const [isPlaying, setIsPlaying] = useState(false);
  // Always-current copy of isPlaying, readable from audio event handlers.
  const isPlayingRef = useRef(false);
  // The URL most recently assigned to the audio element. Re-assigning the same
  // src restarts the load, so we only ever assign when it actually changes.
  const loadedSrcRef = useRef("");

  const audioRef = useRef<HTMLAudioElement>(null as unknown as HTMLAudioElement);
  if (audioRef.current === null) {
    audioRef.current = new Audio();
  }

  const updatePlaying = useCallback((value: boolean) => {
    isPlayingRef.current = value;
    setIsPlaying(value);
  }, []);

  const play = useCallback(
    (track: TrackData): void => {
      audioRef.current.play().catch((e) => {
        if ("name" in e && e.name === "AbortError") {
          // Ignore the error, since this is most likely due to the source
          // changing or pause() being called before play() completed.
          return;
        }
        // Playback could not start (blocked by autoplay policy, bad source...),
        // so don't keep showing the "playing" state.
        updatePlaying(false);
        Logger.error("Player", "play-error", e.message, track.year);
        Sentry.captureException(e, {
          tags: {
            component: "Player",
            errorType: "play-failed",
          },
          extra: {
            trackUrl: track.url,
            trackTitle: track.title,
            year: track.year,
          },
        });
        // Don't re-throw: the error is already reported above, and re-throwing
        // from a .catch() handler only creates an unhandled promise rejection.
      });
    },
    [updatePlaying]
  );

  // Attach audio event handlers in an effect (not during render) so they
  // always see the latest props.
  const { currentTrackPos, setCurrentTrackPos, tracks } = props;
  useEffect(() => {
    const audio = audioRef.current;
    audio.onended = () => {
      const nextPos = currentTrackPos + 1;
      if (nextPos < tracks.length) {
        // Start the next track right here, synchronously inside the media
        // event. Waiting for React to render and run an effect first adds a gap
        // and, on mobile browsers (background tabs, locked screens, iOS), can
        // lose the permission to start playback. The track-change effect below
        // sees the src is already loaded and does not repeat this.
        const next = tracks[nextPos];
        if (loadedSrcRef.current !== next.url) {
          audio.src = next.url;
          loadedSrcRef.current = next.url;
        }
        if (isPlayingRef.current) {
          play(next);
        }
        setCurrentTrackPos(nextPos);
      } else {
        // End of the playlist: stop right now rather than waiting for the
        // render + effect, so a "play" event still in flight sees a paused
        // element and is ignored (see onplay below).
        audio.pause();
        updatePlaying(false);
        setCurrentTrackPos(0);
      }
    };
    return () => {
      audio.onended = null;
    };
  }, [currentTrackPos, setCurrentTrackPos, tracks, play, updatePlaying]);

  // Keep the UI in sync when playback is started or stopped by something other
  // than our own buttons: media keys, the lock screen, headphones unplugged,
  // an OS interruption such as a phone call, or another tab taking audio focus.
  useEffect(() => {
    const audio = audioRef.current;
    audio.onplay = () => {
      // Ignore stale events: a "play" queued before we paused (e.g. the last
      // track ending right after the user pressed play) arrives late and must
      // not flip us back to "playing".
      if (!audio.paused) {
        updatePlaying(true);
      }
    };
    audio.onpause = () => {
      // Ignore the pause that accompanies a track reaching its natural end
      // (the ended handler decides what happens next), and stale events that
      // arrive after playback has already been restarted.
      if (audio.paused && !audio.ended) {
        updatePlaying(false);
      }
    };
    return () => {
      audio.onplay = null;
      audio.onpause = null;
    };
  }, [updatePlaying]);

  // Handle audio errors
  useEffect(() => {
    const audio = audioRef.current;
    audio.onerror = () => {
      const error = new Error(`Audio playback error: ${currentTrack.url}`);
      Logger.error("Player", "audio-error", error.message, currentTrack.year);
      Sentry.captureException(error, {
        tags: {
          component: "Player",
          errorType: "audio-playback",
        },
        extra: {
          trackUrl: currentTrack.url,
          trackTitle: currentTrack.title,
          trackArtist: currentTrack.artist,
          year: currentTrack.year,
        },
      });
    };
    return () => {
      audio.onerror = null;
    };
  }, [currentTrack]);

  function handleNext(): void {
    let pos = props.currentTrackPos;
    if (pos < props.tracks.length - 1) {
      pos++;
    }
    props.setCurrentTrackPos(pos);
    Logger.log("Player", "click", "next", currentTrack.year);
  }

  function handlePrev(): void {
    let pos = props.currentTrackPos;
    if (pos > 0) {
      pos--;
    } else {
      // Already at the first track, reset time to zero.
      audioRef.current.currentTime = 0;
    }
    props.setCurrentTrackPos(pos);
    Logger.log("Player", "click", "prev", currentTrack.year);
  }

  function handlePlayPause(val: boolean): void {
    updatePlaying(val);
    const label = val ? "play" : "pause";
    Logger.log("Player", "click", label, currentTrack.year);
  }

  function pause(): void {
    audioRef.current.pause();
  }

  useEffect(() => {
    if (isPlaying) {
      play(currentTrack);
    } else {
      pause();
    }
    // Only react to play/pause changes here. Track changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying]);

  useEffect(() => {
    const audio = audioRef.current;
    const url = currentTrack.url;
    const changed = loadedSrcRef.current !== url;
    if (changed) {
      audio.src = url;
      loadedSrcRef.current = url;
    }
    Logger.log("Player", "track", url, currentTrack.year);

    // Keep playing across track changes. Skip if the ended handler already
    // started this track (src unchanged and audio is running).
    if (isPlayingRef.current && (changed || audio.paused)) {
      play(currentTrack);
    }
  }, [currentTrack, play]);

  useEffect(() => {
    // Pause on unmount only. (With no dependency array, this cleanup would run
    // before every re-render and silently pause playback.)
    return () => {
      audioRef.current.pause();
    };
  }, []);

  const iconStyle = { width: "50px", fill: props.textColor };

  return (
    <div className="Player">
      <button
        type="button"
        className="iconButton"
        aria-label="Previous track"
        onClick={handlePrev}
      >
        <PrevIcon style={iconStyle} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="iconButton playPause"
        aria-label={isPlaying ? "Pause" : "Play"}
        onClick={() => handlePlayPause(!isPlaying)}
      >
        {isPlaying ? (
          <PauseIcon style={iconStyle} aria-hidden="true" />
        ) : (
          <PlayIcon style={iconStyle} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        className="iconButton"
        aria-label="Next track"
        onClick={handleNext}
      >
        <NextIcon style={iconStyle} aria-hidden="true" />
      </button>
    </div>
  );
}

export default Player;

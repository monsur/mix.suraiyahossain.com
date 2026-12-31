import "./AlbumArtSmall.css";
import { TrackData } from "./Types";
import { useState } from "react";
import Logger from "./Logger";

function AlbumArtSmall(props: { track: TrackData; width: number }) {
  const [showFront, setShowFront] = useState(true);

  function handleClick(): void {
    const next = !showFront;
    setShowFront(next);
    const src = next ? props.track.albumArtFront : props.track.albumArtBack;
    Logger.log("AlbumArtSmall", "click", src, props.track.year);
  }

  return (
    <div className="AlbumArtSmall">
      <button
        type="button"
        className="iconButton"
        aria-label="Flip album art"
        onClick={handleClick}
      >
        <img
          src={showFront ? props.track.albumArtFront : props.track.albumArtBack}
          width={props.width}
          height={props.width}
          alt="album art"
        />
      </button>
    </div>
  );
}

export default AlbumArtSmall;

import { TrackData } from "./Types";
import "./Links.css";
import Logger from "./Logger";
import DownloadIcon from "./assets/download.svg?react";
import SpotifyIcon from "./assets/spotify.svg?react";

function Links(props: { track: TrackData; textColor: string }) {
  const iconStyle = {
    width: "24px",
    fill: props.textColor,
    paddingRight: "20px",
  };

  return (
    <div className="Links">
      <a
        href={props.track.downloadUrl}
        aria-label="Download this mix"
        onClick={() => Logger.log("links", "action", "download", props.track.year)}
      >
        <DownloadIcon style={iconStyle} aria-hidden="true" />
      </a>
      <a
        href={props.track.spotify}
        aria-label="Listen on Spotify"
        onClick={() => Logger.log("links", "action", "spotify", props.track.year)}
      >
        <SpotifyIcon style={iconStyle} aria-hidden="true" />
      </a>
    </div>
  );
}

export default Links;

import React from "react";
import { TrackData } from "./Types";
import AlbumArtSmall from "./AlbumArtSmall";
import AlbumArtLarge from "./AlbumArtLarge";

function AlbumArt(props: { track: TrackData }) {
  const [width, setWidth] = React.useState(window.innerWidth);
  const breakpoint = 505;

  React.useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    // The initial width was read during render, before this listener existed.
    // Re-sync in case the window was resized in between (the event would have
    // been missed, leaving the wrong layout until the next resize).
    onResize();
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return width < breakpoint ? (
    <AlbumArtSmall track={props.track} width={width} />
  ) : (
    <AlbumArtLarge track={props.track} width={width} />
  );
}

export default AlbumArt;

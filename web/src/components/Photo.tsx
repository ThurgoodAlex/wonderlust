import { useState } from 'react';
import type { PlacePhoto } from '@wonderlust/engine';

/** The Commons page of a photo, which holds its full license. */
function commonsUrl(file: string): string {
  return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(' ', '_'))}`;
}

/**
 * A place's Commons photo with the credit its license asks for. Shows nothing when the photo
 * won't load, e.g. offline before it was ever seen.
 */
export function Photo(props: {
  readonly photo: PlacePhoto;
  readonly alt: string;
  readonly className: string;
  /** Show the credit over the photo; off where it is shown beside the photo instead. */
  readonly credit?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  const { photo } = props;
  return (
    <figure className={`relative overflow-hidden bg-steel ${props.className}`}>
      <img
        src={photo.url}
        alt={props.alt}
        loading="lazy"
        decoding="async"
        // CORS lets the service worker keep a real (not opaque) copy for offline use.
        crossOrigin="anonymous"
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover"
        onError={() => setFailed(true)}
      />
      {props.credit !== false && (
        <figcaption className="absolute right-0 bottom-0 max-w-full truncate rounded-tl-[8px] bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white">
          <PhotoCredit photo={photo} />
        </figcaption>
      )}
    </figure>
  );
}

/** "Photo: author, license", linked to the photo's Commons page. */
export function PhotoCredit({ photo }: { readonly photo: PlacePhoto }) {
  return (
    <a
      className="underline-offset-2 hover:underline"
      href={commonsUrl(photo.file)}
      target="_blank"
      rel="noreferrer"
      title="Photo from Wikimedia Commons"
      onClick={(event) => event.stopPropagation()}
    >
      Photo: {photo.credit}, {photo.license}
    </a>
  );
}

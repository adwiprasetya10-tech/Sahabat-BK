import React, { useEffect, useMemo, useState } from 'react';
import { getImageCandidateUrls, makeInitialsAvatarDataUri } from '../utils/imageUrlUtils';

interface ResilientImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  alt: string;
  fallbackName?: string;
  fallbackBg?: string;
  hideOnError?: boolean;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  fallbackName,
  fallbackBg,
  hideOnError = false,
  onError,
  ...rest
}) => {
  const candidates = useMemo(() => getImageCandidateUrls(src), [src]);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [src]);

  const activeSrc = idx < candidates.length ? candidates[idx] : null;

  if (!activeSrc) {
    if (hideOnError) return null;
    const avatarUri = makeInitialsAvatarDataUri(fallbackName || alt, fallbackBg);
    return <img src={avatarUri} alt={alt} {...rest} />;
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={(e) => {
        if (idx + 1 < candidates.length) {
          setIdx((prev) => prev + 1);
        } else {
          setIdx(candidates.length);
        }
        onError?.(e);
      }}
      {...rest}
    />
  );
};

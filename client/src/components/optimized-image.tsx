import type { ImgHTMLAttributes } from "react";
import { imageSize, optimizedImageSource, responsiveImageSources } from "@shared/images";

export function OptimizedImage({
  src = "", fetchPriority, width, height, sizes = "100vw", ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
  const srcSet = responsiveImageSources(src);
  const size = imageSize(src);
  return (
    <img
      {...props}
      sizes={srcSet ? sizes : undefined}
      srcSet={srcSet}
      src={optimizedImageSource(src)}
      width={width ?? size?.[0]}
      height={height ?? size?.[1]}
      decoding="async"
      {...(fetchPriority ? { fetchpriority: fetchPriority } : {})}
    />
  );
}

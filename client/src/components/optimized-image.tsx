import type { ImgHTMLAttributes } from "react";
import { optimizedImageSource, responsiveImageSources } from "@shared/images";

export function OptimizedImage({
  src = "", fetchPriority, width, height, sizes = "100vw", ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
  const srcSet = responsiveImageSources(src);
  return (
    <img
      {...props}
      src={optimizedImageSource(src)}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      width={width ?? (srcSet ? 1408 : undefined)}
      height={height ?? (srcSet ? 768 : undefined)}
      decoding="async"
      {...(fetchPriority ? { fetchpriority: fetchPriority } : {})}
    />
  );
}

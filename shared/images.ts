const optimizedNames = new Set([
  "hero-main", "hero-spaces", "hero-formations", "section-accueil",
  "section-beauty-products", "section-cabin", "section-formation",
  "section-location", "section-studio",
]);

export function optimizedImageSource(src: string) {
  const match = /^\/images\/([^/]+)\.(?:png|webp)$/.exec(src);
  return match && optimizedNames.has(match[1]) ? `/images/${match[1]}.webp` : src;
}

export function responsiveImageSources(src: string) {
  const optimized = optimizedImageSource(src);
  const match = /^\/images\/([^/]+)\.webp$/.exec(optimized);
  return match && optimizedNames.has(match[1])
    ? `/images/${match[1]}-640.webp 640w, ${optimized} 1408w`
    : undefined;
}

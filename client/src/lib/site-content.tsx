import { useQuery } from "@tanstack/react-query";

type ContentItem = { id: number; section: string; key: string; value: string; label: string };

export function useSiteContent() {
  const { data = [] } = useQuery<ContentItem[]>({
    queryKey: ["/api/content"],
    staleTime: 5 * 60 * 1000,
  });

  const map: Record<string, Record<string, string>> = {};
  for (const item of data) {
    if (!map[item.section]) map[item.section] = {};
    map[item.section][item.key] = item.value;
  }

  function c(section: string, key: string, fallback = ""): string {
    return map[section]?.[key] || fallback;
  }

  function img(key: string, staticPath: string): string {
    const stored = map["images"]?.[key];
    return stored && stored.length > 0 ? stored : staticPath;
  }

  return { c, img };
}

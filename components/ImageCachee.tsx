import { useEffect, useState } from "react";
import { Image, ImageStyle, StyleProp } from "react-native";
import { estImageLocale } from "@/lib/storage/images";
import { imageDepuisCache, telechargerEnCache } from "@/lib/storage/cacheImages";

export function ImageCachee({ uri, style, ...props }: { uri: string; style?: StyleProp<ImageStyle> } & Omit<React.ComponentProps<typeof Image>, "source" | "style">) {
  const [source, setSource] = useState(uri);

  useEffect(() => {
    let actif = true;
    (async () => {
      if (!uri || estImageLocale(uri)) {
        setSource(uri);
        return;
      }
      const cache = await imageDepuisCache(uri);
      if (cache) {
        if (actif) setSource(cache);
        return;
      }

      if (actif) setSource(uri);
      const chemin = await telechargerEnCache(uri);
      if (actif && chemin) setSource(chemin);
    })();
    return () => {
      actif = false;
    };
  }, [uri]);

  return <Image {...props} source={{ uri: source }} style={style} />;
}

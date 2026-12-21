import { ReactNode, useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  GestureResponderEvent,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  ViewStyle,
} from "react-native";

export function Apparition({
  children,
  delai = 0,
  duree = 460,
  depuis = 16,
  fondu = true,
  style,
}: {
  children: ReactNode;
  delai?: number;
  duree?: number;
  depuis?: number;
  /** false : pas de fondu (opacité). À utiliser pour les cartes avec ombre : sur Android, l'ombre d'un élément en fondu
   *  apparaît comme un carré avant le contenu. On glisse alors doucement (montée + léger zoom) sans toucher à l'opacité. */
  fondu?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const progression = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progression, {
      toValue: 1,
      duration: duree,
      delay: delai,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [progression, delai, duree]);
  return (
    <Animated.View
      style={[
        style,
        {
          ...(fondu ? { opacity: progression } : null),
          transform: [
            { translateY: progression.interpolate({ inputRange: [0, 1], outputRange: [depuis, 0] }) },
            ...(fondu ? [] : [{ scale: progression.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }]),
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const CLES_PLACE = new Set([
  "flex", "flexGrow", "flexShrink", "flexBasis", "alignSelf", "width", "height", "minWidth", "maxWidth", "minHeight", "maxHeight",
  "margin", "marginTop", "marginBottom", "marginLeft", "marginRight", "marginHorizontal", "marginVertical",
  "position", "top", "bottom", "left", "right", "zIndex",
]);

export function PressableAnime({
  children,
  style,
  onPressIn,
  onPressOut,
  echelle = 0.96,
  ...props
}: PressableProps & { style?: StyleProp<ViewStyle>; echelle?: number; children?: ReactNode }) {
  const scale = useRef(new Animated.Value(1)).current;
  function vers(valeur: number) {
    Animated.spring(scale, { toValue: valeur, useNativeDriver: true, speed: 40, bounciness: valeur === 1 ? 10 : 0 }).start();
  }
  const plat = (StyleSheet.flatten(style) ?? {}) as Record<string, any>;
  const place: Record<string, any> = {};
  const visuel: Record<string, any> = {};
  for (const k of Object.keys(plat)) (CLES_PLACE.has(k) ? place : visuel)[k] = plat[k];

  const remplit = "flex" in place || "flexGrow" in place || "height" in place || "width" in place;
  return (
    <Animated.View style={[place, { transform: [{ scale }] }]}>
      <Pressable
        {...props}

        style={[visuel, remplit && { flexGrow: 1 }]}
        onPressIn={(e: GestureResponderEvent) => {
          vers(echelle);
          onPressIn?.(e);
        }}
        onPressOut={(e: GestureResponderEvent) => {
          vers(1);
          onPressOut?.(e);
        }}
      >
        {children as ReactNode}
      </Pressable>
    </Animated.View>
  );
}

export function usePulsation(actif = true, duree = 1400, min = 0, max = 1) {
  const valeur = useRef(new Animated.Value(min)).current;
  useEffect(() => {
    if (!actif) {
      valeur.setValue(min);
      return;
    }
    const boucle = Animated.loop(
      Animated.sequence([
        Animated.timing(valeur, { toValue: max, duration: duree, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(valeur, { toValue: min, duration: duree, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    boucle.start();
    return () => boucle.stop();
  }, [actif, duree, min, max, valeur]);
  return valeur;
}

export function useBalayage(duree = 2200, pause = 1400) {
  const valeur = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const boucle = Animated.loop(
      Animated.sequence([
        Animated.timing(valeur, { toValue: 1, duration: duree, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.delay(pause),
        Animated.timing(valeur, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    boucle.start();
    return () => boucle.stop();
  }, [valeur, duree, pause]);
  return valeur;
}

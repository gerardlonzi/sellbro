import { useEffect, useRef, useState } from "react";
import { Animated, Easing, ImageBackground, Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { Text } from "@/components/Texte";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { Annonce, useAnnonces } from "@/lib/annonces/annonces";
import { usePlanActuel } from "@/lib/plan/usePlanActuel";

type Habillage = { couleurs: [string, string]; decor: string; icone: string; puceFond: string; puceTexte: string };

const THEMES: Record<string, Habillage> = {
  noel: { couleurs: ["#C62828", "#14532D"], decor: "❄️🎄⭐❄️🎁", icone: "🎄", puceFond: "#FFD54A", puceTexte: "#4A2F00" },
  promo: { couleurs: ["#FF8A3D", "#E5484D"], decor: "✨🔥✨", icone: "tag", puceFond: "#FFE066", puceTexte: "#5A2A00" },
  nouvel_an: { couleurs: ["#1F1147", "#6D28D9"], decor: "🎆✨🥂✨", icone: "🎆", puceFond: "#FDE68A", puceTexte: "#2E1065" },
  ete: { couleurs: ["#00B4DB", "#0083B0"], decor: "☀️🌴🌊", icone: "sun", puceFond: "#FFF3B0", puceTexte: "#044A5E" },
  info: { couleurs: ["#25AF93", "#14917A"], decor: "", icone: "bell", puceFond: "#FFF3B0", puceTexte: "#0B4F42" },
};

const POSITIONS = [
  { top: 2, left: "42%" }, { top: 24, left: "58%" }, { top: 4, left: "70%" }, { top: 28, left: "36%" }, { top: 22, left: "80%" },
] as const;

function Decor({ texte }: { texte: string }) {
  const emojis = Array.from(texte.replace(/\s/g, "")).slice(0, 5);
  const flotte = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const boucle = Animated.loop(
      Animated.sequence([
        Animated.timing(flotte, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(flotte, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    boucle.start();
    return () => boucle.stop();
  }, [flotte]);
  return (
    <>
      {emojis.map((e, i) => (
        <Animated.Text
          key={i}
          pointerEvents="none"
          style={{
            position: "absolute",
            ...(POSITIONS[i % POSITIONS.length] as any),
            fontSize: 10 + (i % 3) * 3,
            opacity: 0.35,
            transform: [{ translateY: flotte.interpolate({ inputRange: [0, 1], outputRange: [i % 2 ? -4 : 4, i % 2 ? 4 : -4] }) }],
          }}
        >
          {e}
        </Animated.Text>
      ))}
    </>
  );
}

function Carte({ a, titre, message, bouton, fermer }: { a: Annonce; titre: string; message: string; bouton: string; fermer: () => void }) {
  const { colors } = useTheme();
  const base = THEMES[a.theme] ?? THEMES.promo;
  const couleurs: [string, string] =
    a.couleur_debut && a.couleur_fin ? [a.couleur_debut, a.couleur_fin] : a.couleur_debut ? [a.couleur_debut, a.couleur_debut] : base.couleurs;
  const texte = a.couleur_texte || "#FFFFFF";
  const icone = a.icone || base.icone;
  const estFeather = !!(Feather.glyphMap as any)[icone];
  const decor = a.decor ?? base.decor;

  function agir() {
    try {
      if (a.action === "premium") router.push("/premium" as any);
      else if (a.action === "route" && a.lien) router.push(a.lien as any);
      else if (a.action === "url" && a.lien) Linking.openURL(a.lien);
    } catch {}
  }

  const cliquable = a.action !== "aucune";

  const contenu = (
    <>
      {decor ? <Decor texte={decor} /> : null}
      <View style={s.ligne}>
        <View style={s.rond}>
          {estFeather ? <Feather name={icone as any} size={13} color={texte} /> : <Text style={{ fontSize: 14 }}>{icone}</Text>}
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
            <Text style={{ flexShrink: 1, color: texte, fontSize: 12, fontWeight: "800", letterSpacing: -0.2 }}>{titre}</Text>
            {a.reduction_pct ? (
              <View style={[s.pastille, { backgroundColor: base.puceFond }]}>
                <Text style={{ color: base.puceTexte, fontSize: 9, fontWeight: "900" }}>-{Number(a.reduction_pct)}%</Text>
              </View>
            ) : null}
          </View>
          {message ? <Text style={{ color: texte, opacity: 0.92, fontSize: 9.5, lineHeight: 15, marginTop: 1 }}>{message}</Text> : null}
        </View>
        {bouton && cliquable ? (
          <Pressable onPress={agir} style={s.bouton}>
<Text style={{ color: "#000000", fontSize: 9, fontWeight: "800" }}>{bouton}</Text>
          </Pressable>
        ) : null}
        {a.fermable !== false ? (
          <Pressable onPress={fermer} hitSlop={12} style={s.fermer} accessibilityLabel="Fermer">
            <Feather name="x" size={11} color={texte} />
          </Pressable>
        ) : null}
      </View>
    </>
  );

  const enveloppe = (enfants: React.ReactNode) =>
    a.image_url ? (
      <ImageBackground source={{ uri: a.image_url }} resizeMode="cover" style={s.carte} imageStyle={{ borderRadius: 16 }}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.28)", borderRadius: 16 }]} />
        {enfants}
      </ImageBackground>
    ) : (
      <LinearGradient colors={couleurs} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.carte}>
        {enfants}
      </LinearGradient>
    );

  return cliquable && !bouton ? <Pressable onPress={agir}>{enveloppe(contenu)}</Pressable> : enveloppe(contenu);
}

/** Bandeau d'annonces / promotions piloté depuis la table Supabase `annonces`. */
export function BandeauAnnonce({ emplacement = "accueil" }: { emplacement?: string }) {
  const { colors } = useTheme();
  const { planId, pret } = usePlanActuel();
  const { annonces, fermer } = useAnnonces(emplacement, pret ? planId : undefined);
  const [largeur, setLargeur] = useState(0);
  const [page, setPage] = useState(0);

  if (annonces.length === 0) return null;

  return (
    <View onLayout={(e) => setLargeur(e.nativeEvent.layout.width)} style={{ marginBottom: 10 }}>
      {annonces.length === 1 ? (
        <Carte a={annonces[0].annonce} titre={annonces[0].titre} message={annonces[0].message} bouton={annonces[0].bouton} fermer={() => fermer(annonces[0].annonce)} />
      ) : (
        <>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, largeur)))}
          >
            {annonces.map((x) => (
              <View key={x.annonce.id} style={{ width: largeur || undefined }}>
                <Carte a={x.annonce} titre={x.titre} message={x.message} bouton={x.bouton} fermer={() => fermer(x.annonce)} />
              </View>
            ))}
          </ScrollView>
          <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 6 }}>
            {annonces.map((_, i) => (
              <View key={i} style={{ width: i === page ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === page ? colors.accent : colors.border }} />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  carte: { borderRadius: 16, paddingHorizontal: 10, paddingVertical: 9, overflow: "hidden" },
  ligne: { flexDirection: "row", alignItems: "center", gap: 9 },
  rond: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.22)" },
  pastille: { paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 8 },
  bouton: { backgroundColor: "#FFFFFF", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
    fermer: { width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(0,0,0,0.22)", alignItems: "center", justifyContent: "center" },
});
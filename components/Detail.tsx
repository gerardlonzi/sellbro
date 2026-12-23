import { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "@/components/Texte";
import { ombre } from "@/components/UI";
import { useTheme } from "@/lib/theme/ThemeProvider";

/** Carte d'un bloc de détails, avec un titre optionnel. */
export function BlocDetail({ titre, children }: { titre?: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ marginBottom: 14 }}>
      {titre ? <Text style={[s.titreBloc, { color: colors.textMuted }]}>{titre}</Text> : null}
      <View style={[s.bloc, { backgroundColor: colors.surface, borderColor: colors.border }, ombre(colors, 1)]}>{children}</View>
    </View>
  );
}

/** Une ligne « icône + libellé + valeur », appuyable si onPress est fourni. */
export function LigneDetail({
  icone,
  libelle,
  valeur,
  onPress,
  danger,
  dernier,
}: {
  icone: keyof typeof Feather.glyphMap;
  libelle: string;
  valeur: string;
  onPress?: () => void;
  danger?: boolean;
  dernier?: boolean;
}) {
  const { colors } = useTheme();
  const contenu = (
    <View style={[s.ligne, !dernier && { borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: colors.border }]}>
      <View style={[s.puce, { backgroundColor: danger ? colors.dangerBg : colors.accentBg }]}>
        <Feather name={icone} size={15} color={danger ? colors.danger : colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>{libelle}</Text>
        <Text style={{ color: danger ? colors.danger : colors.textPrimary, fontSize: 14.5, fontWeight: "700", marginTop: 1 }}>{valeur}</Text>
      </View>
      {onPress ? <Feather name="chevron-right" size={18} color={colors.textMuted} /> : null}
    </View>
  );
  return onPress ? <Pressable onPress={onPress}>{contenu}</Pressable> : contenu;
}

/** Bandeau en haut de page : grand montant + sous-titre + pastilles. */
export function HeroDetail({
  couleurs,
  icone,
  etiquette,
  valeur,
  sousTitre,
  pastilles,
}: {
  couleurs: [string, string];
  icone: keyof typeof Feather.glyphMap;
  etiquette: string;
  valeur: string;
  sousTitre?: string;
  pastilles?: string[];
}) {
  return (
    <LinearGradient colors={couleurs} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
      <View style={s.heroIcone}>
        <Feather name={icone} size={22} color="#fff" />
      </View>
      <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 12.5, fontWeight: "700", marginTop: 12 }}>{etiquette}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: "#fff", fontSize: 32, fontWeight: "800", marginTop: 2 }}>{valeur}</Text>
      {sousTitre ? <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 12.5, marginTop: 4 }}>{sousTitre}</Text> : null}
      {pastilles && pastilles.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
          {pastilles.map((p, i) => (
            <View key={i} style={s.pastille}>
              <Text style={{ color: "#fff", fontSize: 11.5, fontWeight: "700" }}>{p}</Text>
            </View>
          ))}
        </View>
      )}
    </LinearGradient>
  );
}

export function BoutonSupprimer({ libelle, onPress }: { libelle: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={[s.supprimer, { borderColor: colors.danger }]}>
      <Feather name="trash-2" size={16} color={colors.danger} />
      <Text style={{ color: colors.danger, fontSize: 14, fontWeight: "800" }}>{libelle}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  titreBloc: { fontSize: 11, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 7, marginLeft: 4 },
  bloc: { borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 18, paddingHorizontal: 14, overflow: "hidden" },
  ligne: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  puce: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  hero: { borderRadius: 22, padding: 18, marginBottom: 16 },
  heroIcone: { width: 42, height: 42, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" },
  pastille: { backgroundColor: "rgba(255,255,255,0.2)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  supprimer: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderRadius: 14, paddingVertical: 13, marginTop: 6 },
});

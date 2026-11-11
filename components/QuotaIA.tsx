import { View, StyleSheet } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "@/components/Texte";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useLangue, t } from "@/lib/i18n";
import { useUsageIA } from "@/lib/plan/usageIA";

function Jauge({ icone, libelle, utilises, quota }: { icone: keyof typeof Feather.glyphMap; libelle: string; utilises: number; quota: number }) {
  const { colors } = useTheme();
  const restant = Math.max(quota - utilises, 0);
  const ratio = quota > 0 ? Math.min(utilises / quota, 1) : 0;
  const atteint = quota > 0 && restant === 0;
  const couleur = atteint ? colors.danger : ratio > 0.85 ? colors.warning : colors.accent;
  return (
    <View style={styles.jauge}>
      <View style={styles.ligne}>
        <Feather name={icone} size={13} color={couleur} />
        <Text style={{ color: colors.textSecondary, fontSize: 12, flex: 1 }} numberOfLines={1}>{libelle}</Text>
        <Text style={{ color: atteint ? colors.danger : colors.textPrimary, fontSize: 12, fontWeight: "700" }}>
          {restant}/{quota}
        </Text>
      </View>
      <View style={[styles.piste, { backgroundColor: colors.border }]}>
        <View style={[styles.rempli, { width: `${ratio * 100}%`, backgroundColor: couleur }]} />
      </View>
    </View>
  );
}

export function QuotaIA() {
  const usage = useUsageIA();
  const { langue } = useLangue();
  const { colors } = useTheme();
  if (!usage || (usage.quotaScan <= 0 && usage.quotaVocal <= 0)) return null;
  const atteint =
    (usage.quotaScan > 0 && usage.scansUtilises >= usage.quotaScan) ||
    (usage.quotaVocal > 0 && usage.vocauxUtilises >= usage.quotaVocal);
  return (
    <View style={[styles.conteneur, { backgroundColor: colors.surface }]}>
      <Text style={[styles.titre, { color: colors.textMuted }]}>{t("quota_restants_mois", langue)}</Text>
      {usage.quotaScan > 0 && <Jauge icone="camera" libelle={t("quota_scans", langue)} utilises={usage.scansUtilises} quota={usage.quotaScan} />}
      {usage.quotaVocal > 0 && <Jauge icone="mic" libelle={t("quota_vocaux", langue)} utilises={usage.vocauxUtilises} quota={usage.quotaVocal} />}
      {atteint && <AlerteQuota />}
    </View>
  );
}

function AlerteQuota() {
  const { colors } = useTheme();
  const { langue } = useLangue();
  return (
    <Text style={{ color: colors.danger, fontSize: 11.5, marginTop: 8 }}>{t("quota_atteint", langue)}</Text>
  );
}

const styles = StyleSheet.create({
  conteneur: { borderRadius: 16, padding: 14, marginBottom: 16 },
  titre: { fontSize: 11, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 8 },
  jauge: { marginBottom: 8 },
  ligne: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 5 },
  piste: { height: 5, borderRadius: 3, overflow: "hidden" },
  rempli: { height: 5, borderRadius: 3 },
});

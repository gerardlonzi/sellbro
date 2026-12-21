import { View, Pressable, StyleSheet } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text, TextInput } from "@/components/Texte";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useLangue } from "@/lib/i18n";
import { useCurrency } from "@/lib/currency/CurrencyProvider";
import type { ChampsDetail } from "@/lib/produits/detail";

/** « Vendre aussi à l'unité » : simple interrupteur, les champs n'apparaissent que si on l'active. */
export function BlocDetail({ valeur, onChange, prixVente, prixAchat }: { valeur: ChampsDetail | null; onChange: (v: ChampsDetail | null) => void; prixVente: number; prixAchat: number }) {
  const { colors } = useTheme(); const { langue } = useLangue(); const { formater } = useCurrency(); const fr = langue === "fr";
  const actif = valeur != null;
  const n = Number(valeur?.unites_par_lot) || 0;
  const suggestion = n >= 2 && prixVente > 0 ? Math.ceil(prixVente / n) : 0;
  const pd = Number(valeur?.prix_detail);
  const coutUnite = n >= 2 && prixAchat > 0 ? prixAchat / n : null;
  const perte = coutUnite != null && Number.isFinite(pd) && valeur?.prix_detail !== "" && pd < coutUnite;
  const maj = (k: keyof ChampsDetail, v: string) => onChange({ ...(valeur ?? {}), [k]: v });
  const champ = { backgroundColor: colors.surface, borderColor: colors.border, color: colors.textPrimary };
  return (
    <View style={[s.boite, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Pressable onPress={() => onChange(actif ? null : { unites_par_lot: "", unite_gros: "", unite_detail: "", prix_detail: "" })} style={s.entete}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 14 }}>{fr ? "Vendre aussi à l'unité" : "Also sell by the unit"}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>{fr ? "Ex. un casier de 12 bouteilles, un carton de 24 sachets." : "E.g. a crate of 12 bottles, a carton of 24 sachets."}</Text>
        </View>
        <Feather name={actif ? "toggle-right" : "toggle-left"} size={30} color={actif ? colors.accent : colors.textMuted} />
      </Pressable>
      {actif && (
        <View style={{ marginTop: 12, gap: 10 }}>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={[s.label, { color: colors.textSecondary }]}>{fr ? "Unités par lot" : "Units per pack"}</Text>
              <TextInput value={valeur?.unites_par_lot ?? ""} onChangeText={(v) => maj("unites_par_lot", v.replace(/[^0-9]/g, ""))} keyboardType="numeric" placeholder="12" placeholderTextColor={colors.textMuted} style={[s.input, champ]} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.label, { color: colors.textSecondary }]}>{fr ? "Nom du lot" : "Pack name"}</Text>
              <TextInput value={valeur?.unite_gros ?? ""} onChangeText={(v) => maj("unite_gros", v)} placeholder={fr ? "casier" : "crate"} placeholderTextColor={colors.textMuted} style={[s.input, champ]} />
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={[s.label, { color: colors.textSecondary }]}>{fr ? "Nom de l'unité" : "Unit name"}</Text>
              <TextInput value={valeur?.unite_detail ?? ""} onChangeText={(v) => maj("unite_detail", v)} placeholder={fr ? "bouteille" : "bottle"} placeholderTextColor={colors.textMuted} style={[s.input, champ]} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.label, { color: colors.textSecondary }]}>{fr ? "Prix à l'unité" : "Price per unit"}</Text>
              <TextInput value={valeur?.prix_detail ?? ""} onChangeText={(v) => maj("prix_detail", v.replace(/[^0-9]/g, ""))} keyboardType="numeric" placeholder={suggestion ? String(suggestion) : "1000"} placeholderTextColor={colors.textMuted} style={[s.input, champ]} />
            </View>
          </View>
          {suggestion > 0 && !valeur?.prix_detail && (
            <Pressable onPress={() => maj("prix_detail", String(suggestion))}><Text style={{ color: colors.accent, fontSize: 12.5, fontWeight: "600" }}>{fr ? `Utiliser ${formater(suggestion)} (prix du lot ÷ ${n})` : `Use ${formater(suggestion)} (pack price ÷ ${n})`}</Text></Pressable>
          )}
          {n >= 2 && pd >= prixVente && prixVente > 0 && (
            <Text style={{ color: colors.danger, fontSize: 12.5, fontWeight: "600" }}>{fr ? "Le prix à l'unité doit être inférieur au prix du lot." : "The unit price must be lower than the pack price."}</Text>
          )}
          {perte && <Text style={{ color: colors.danger, fontSize: 12.5, fontWeight: "700" }}>{fr ? `À l'unité, vous perdriez ${formater(coutUnite! - pd)} par ${valeur?.unite_detail || "unité"}.` : `Selling by the unit you'd lose ${formater(coutUnite! - pd)} per ${valeur?.unite_detail || "unit"}.`}</Text>}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  boite: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14 },
  entete: { flexDirection: "row", alignItems: "center", gap: 10 },
  label: { fontSize: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
});

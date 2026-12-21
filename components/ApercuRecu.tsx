import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "@/components/Texte";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useLangue } from "@/lib/i18n";
import { useCurrency } from "@/lib/currency/CurrencyProvider";

export type LigneRecu = { nom: string; quantite: number; prixUnitaire: number };

/** Aperçu du reçu dans l'application, avant (ou après) l'envoi. Même contenu que le PDF. */
export function ApercuRecu({ visible, onFermer, boutique, client, telephone, lignes, total, titre }: {
  visible: boolean; onFermer: () => void; boutique?: string | null; client?: string | null; telephone?: string | null;
  lignes: LigneRecu[]; total: number; titre?: string;
}) {
  const { colors } = useTheme(); const { langue } = useLangue(); const { formater } = useCurrency(); const fr = langue === "fr";
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onFermer}>
      <Pressable style={s.fond} onPress={onFermer}>
        <Pressable onPress={() => {}} style={[s.feuille, { backgroundColor: colors.surface }]}>
          <View style={s.tete}>
            <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: "700" }}>{titre ?? (fr ? "Aperçu du reçu" : "Receipt preview")}</Text>
            <Pressable onPress={onFermer} hitSlop={10}><Feather name="x" size={22} color={colors.textPrimary} /></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <View style={[s.ticket, { borderColor: colors.border, backgroundColor: "#FFFFFF" }]}>
              <Text style={s.boutique}>{boutique || "CIKAP"}</Text>
              <Text style={s.sep}>- - - - - - - - - - - - - - - - - -</Text>
              <View style={s.ligne}><Text style={s.t}>{fr ? "REÇU" : "RECEIPT"}</Text><Text style={s.t}>{new Date().toLocaleDateString(fr ? "fr-FR" : "en-US")}</Text></View>
              {client ? <View style={s.ligne}><Text style={s.t}>{fr ? "Client" : "Customer"}</Text><Text style={s.t}>{client}</Text></View> : null}
              {telephone ? <View style={s.ligne}><Text style={s.t}>{fr ? "Téléphone" : "Phone"}</Text><Text style={s.t}>{telephone}</Text></View> : null}
              <Text style={s.sep}>- - - - - - - - - - - - - - - - - -</Text>
              {lignes.map((l, i) => (
                <View key={i} style={s.ligne}>
                  <View style={{ flex: 1, paddingRight: 8 }}><Text style={s.t}>{l.nom}</Text><Text style={s.d}>{l.quantite} × {formater(l.prixUnitaire)}</Text></View>
                  <Text style={s.t}>{formater(l.quantite * l.prixUnitaire)}</Text>
                </View>
              ))}
              <Text style={s.sep}>- - - - - - - - - - - - - - - - - -</Text>
              <View style={s.ligne}><Text style={[s.t, { fontWeight: "800" }]}>Total</Text><Text style={[s.t, { fontWeight: "800" }]}>{formater(total)}</Text></View>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  fond: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  feuille: { maxHeight: "85%", borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingBottom: 20 },
  tete: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 18, paddingBottom: 6 },
  ticket: { borderWidth: 1, borderRadius: 10, padding: 16 },
  boutique: { color: "#1a1a1a", fontSize: 17, fontWeight: "800", textAlign: "center", textTransform: "uppercase" },
  sep: { color: "#777", textAlign: "center", marginVertical: 6, fontSize: 12 },
  ligne: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  t: { color: "#1a1a1a", fontSize: 13 },
  d: { color: "#777", fontSize: 11 },
});

import { useEffect, useRef, useState } from "react";
import { Animated, Modal, Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "@/components/Texte";
import { PressableAnime } from "@/components/anim";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { BoutonDialogue, EtatDialogue, fermerDialogue, sAbonnerDialogue } from "@/lib/dialogue";

const INITIAL: EtatDialogue = { visible: false, titre: "", message: "", boutons: [], options: {} };

export function DialoguePopup() {
  const { colors } = useTheme();
  const [etat, setEtat] = useState<EtatDialogue>(INITIAL);
  const entree = useRef(new Animated.Value(0)).current;

  useEffect(() => sAbonnerDialogue(setEtat), []);
  useEffect(() => {
    if (etat.visible) {
      entree.setValue(0);
      Animated.spring(entree, { toValue: 1, useNativeDriver: true, damping: 16, stiffness: 190 }).start();
    }
  }, [etat.visible, etat.titre, etat.message]);

  const destructif = etat.boutons.some((b) => b.style === "destructive");
  const teinte = etat.options.teinte ?? (destructif ? "danger" : "accent");
  const palette = {
    accent: { fg: colors.accent, bg: colors.accentBg },
    danger: { fg: colors.danger, bg: colors.dangerBg },
    warning: { fg: colors.warning, bg: colors.warningBg },
    info: { fg: colors.info, bg: colors.infoBg },
    success: { fg: colors.success, bg: colors.successBg },
  }[teinte];
  const icone = etat.options.icone ?? (destructif ? "trash-2" : teinte === "warning" ? "alert-triangle" : teinte === "success" ? "check-circle" : "info");

  const annuler = etat.boutons.find((b) => b.style === "cancel");
  const autres = etat.boutons.filter((b) => b.style !== "cancel");

  function appuyer(b: BoutonDialogue) {
    fermerDialogue();
    setTimeout(() => {
      try {
        const r = b.onPress?.();
        if (r && typeof (r as Promise<void>).catch === "function") (r as Promise<void>).catch(() => {});
      } catch {}
    }, 60);
  }

  function fond() {
    if (etat.options.fermable === false) return;
    if (annuler) appuyer(annuler);
    else fermerDialogue();
  }

  const empile = etat.boutons.length > 2;

  return (
    <Modal visible={etat.visible} transparent animationType="fade" statusBarTranslucent onRequestClose={fond}>
      <Pressable style={[s.fond, { backgroundColor: colors.overlay }]} onPress={fond}>
        <Animated.View
          style={{ width: "100%", maxWidth: 400, opacity: entree, transform: [{ scale: entree.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }}
        >
          <Pressable onPress={() => {}} style={[s.carte, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[s.rond, { backgroundColor: palette.bg }]}>
              <Feather name={icone as any} size={24} color={palette.fg} />
            </View>
            {etat.titre ? <Text style={[s.titre, { color: colors.textPrimary }]}>{etat.titre}</Text> : null}
            {etat.message ? <Text style={[s.message, { color: colors.textSecondary }]}>{etat.message}</Text> : null}

            {etat.options.liste && etat.options.liste.length > 0 && (
              <View style={s.liste}>
                {etat.options.liste.slice(0, 8).map((n, i) => (
                  <View key={i} style={[s.puce, { backgroundColor: colors.accentBg }]}>
                    <Text numberOfLines={1} style={{ color: colors.accent, fontSize: 12.5, fontWeight: "700" }}>{n}</Text>
                  </View>
                ))}
                {etat.options.liste.length > 8 && (
                  <Text style={{ color: colors.textMuted, fontSize: 12.5, alignSelf: "center" }}>+{etat.options.liste.length - 8}</Text>
                )}
              </View>
            )}

            <View style={[s.boutons, empile && { flexDirection: "column" }]}>
              {empile ? (
                <>
                  {autres.map((b, i) => (
                    <Bouton key={i} b={b} principal={i === autres.length - 1} palette={palette} colors={colors} plein onPress={() => appuyer(b)} />
                  ))}
                  {annuler && <Bouton b={annuler} principal={false} palette={palette} colors={colors} plein onPress={() => appuyer(annuler)} />}
                </>
              ) : (
                <>
                  {annuler && <Bouton b={annuler} principal={false} palette={palette} colors={colors} onPress={() => appuyer(annuler)} />}
                  {autres.map((b, i) => (
                    <Bouton key={i} b={b} principal={i === autres.length - 1} palette={palette} colors={colors} onPress={() => appuyer(b)} />
                  ))}
                </>
              )}
            </View>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

function Bouton({ b, principal, palette, colors, plein, onPress }: { b: BoutonDialogue; principal: boolean; palette: { fg: string; bg: string }; colors: any; plein?: boolean; onPress: () => void }) {
  const danger = b.style === "destructive";
  const fill = principal || danger;
  const fondBouton = danger ? colors.danger : principal ? colors.accent : "transparent";
  return (
    <PressableAnime
      onPress={onPress}
      style={[
        s.bouton,
        plein ? { alignSelf: "stretch" } : { flex: 1 },
        { backgroundColor: fondBouton, borderColor: fill ? fondBouton : colors.border, borderWidth: 1 },
      ]}
    >
      <Text style={{ color: fill ? "#fff" : colors.textPrimary, fontSize: 14.5, fontWeight: "800", textAlign: "center" }}>{b.text}</Text>
    </PressableAnime>
  );
}

const s = StyleSheet.create({
  fond: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  carte: { borderRadius: 24, borderWidth: 1, padding: 22, alignItems: "center", gap: 10 },
  rond: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", marginBottom: 2 },
  titre: { fontSize: 18, fontWeight: "800", textAlign: "center" },
  message: { fontSize: 14, lineHeight: 20, textAlign: "center" },
  liste: { flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "center", marginTop: 2 },
  puce: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, maxWidth: 200 },
  boutons: { flexDirection: "row", gap: 10, marginTop: 12, alignSelf: "stretch" },
  bouton: { minHeight: 46, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
});

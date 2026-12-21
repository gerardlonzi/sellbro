import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { sAbonnerSync, EtatSync } from "@/lib/sync/syncStatus";

/** La synchronisation se fait en silence : plus de pastille qui tourne en bas de l'écran. */
export function SyncBanner() {
  return null;
}

/** Silencieux : rien pendant la synchronisation ni après un succès. Seule une erreur persistante est signalée. */
export function IndicateurSync() {
  const { colors } = useTheme();
  const [etat, setEtat] = useState<EtatSync>("idle");
  useEffect(() => sAbonnerSync(setEtat), []);
  if (etat !== "error") return null;
  return <Feather name="cloud-off" size={18} color={colors.danger} style={{ marginRight: 10 }} />;
}

const styles = StyleSheet.create({
  miniCoche: {
    position: "absolute",
    top: -3,
    right: -4,
    width: 11,
    height: 11,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },

  conteneur: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 76,
    alignItems: "center",
  },
  pastille: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
});

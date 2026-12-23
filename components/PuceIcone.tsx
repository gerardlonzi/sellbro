import { View, StyleSheet } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { ThemeColors } from "@/lib/theme/colors";

export type TonPuce = "violet" | "lilas" | "bleu" | "vert" | "ambre" | "rose";

const TONS: Record<TonPuce, { trait: keyof ThemeColors; fond: keyof ThemeColors }> = {
  violet: { trait: "puceViolet", fond: "puceVioletBg" },
  lilas: { trait: "puceLilas", fond: "puceLilasBg" },
  bleu: { trait: "puceBleu", fond: "puceBleuBg" },
  vert: { trait: "puceVert", fond: "puceVertBg" },
  ambre: { trait: "puceAmbre", fond: "puceAmbreBg" },
  rose: { trait: "puceRose", fond: "puceRoseBg" },
};

export function PuceIcone({
  icone,
  ton = "violet",
  taille = 32,
  tailleIcone,
}: {
  icone: keyof typeof Feather.glyphMap;
  ton?: TonPuce;

  taille?: number;

  tailleIcone?: number;
}) {
  const { colors } = useTheme();
  const { trait, fond } = TONS[ton];

  return (
    <View
      style={[
        styles.puce,
        {
          width: taille,
          height: taille,

          borderRadius: Math.round(taille * 0.32),
          backgroundColor: colors[fond],
        },
      ]}
    >
      <Feather name={icone} size={tailleIcone ?? Math.round(taille * 0.5)} color={colors[trait]} />
    </View>
  );
}

const ORDRE_TONS: TonPuce[] = ["violet", "lilas", "bleu", "vert", "ambre", "rose"];

export function tonPourIcone(icone: string): TonPuce {
  let somme = 0;
  for (let i = 0; i < icone.length; i++) somme += icone.charCodeAt(i);
  return ORDRE_TONS[somme % ORDRE_TONS.length];
}

const styles = StyleSheet.create({
  puce: { alignItems: "center", justifyContent: "center" },
});

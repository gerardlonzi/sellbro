import { forwardRef } from "react";
import {
  Text as RNText,
  TextInput as RNTextInput,
  StyleSheet,
  TextProps,
  TextInputProps,
} from "react-native";
import { familleDepuisPoids } from "@/lib/theme/typography";
import { useTheme } from "@/lib/theme/ThemeProvider";

function styleAvecPolice(style: any) {
  const plat = StyleSheet.flatten(style) ?? {};
  if (plat.fontFamily) return style;
  const { fontWeight, ...reste } = plat as any;
  return [reste, { fontFamily: familleDepuisPoids(fontWeight), fontWeight: undefined }];
}

export const Text = forwardRef<RNText, TextProps>(function Text({ style, ...props }, ref) {
  return <RNText ref={ref} {...props} style={styleAvecPolice(style)} />;
});

/** Champ de saisie : en mode clair, fond BLANC (token `champ`) et bordure marquée, pour ne pas se confondre avec le fond de page ni les cartes. */
export const TextInput = forwardRef<RNTextInput, TextInputProps>(function TextInput({ style, ...props }, ref) {
  const { colors, isDark } = useTheme();
  const plat = (StyleSheet.flatten(style) ?? {}) as any;
  const fond = plat.backgroundColor;
  const confondu = fond === undefined || fond === colors.background || fond === colors.surface;
  const extra: any = {};
  if (!isDark && confondu && (plat.borderWidth ?? 0) > 0) {
    extra.backgroundColor = colors.champ;
    extra.borderColor = colors.champBordure;
  }
  return <RNTextInput ref={ref} {...props} style={[styleAvecPolice(style), extra]} />;
});
export type TextInput = RNTextInput;

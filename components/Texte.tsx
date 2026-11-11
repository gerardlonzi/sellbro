import { forwardRef } from "react";
import {
  Text as RNText,
  TextInput as RNTextInput,
  StyleSheet,
  TextProps,
  TextInputProps,
} from "react-native";
import { familleDepuisPoids } from "@/lib/theme/typography";

function styleAvecPolice(style: any) {
  const plat = StyleSheet.flatten(style) ?? {};
  if (plat.fontFamily) return style;
  const { fontWeight, ...reste } = plat as any;
  return [reste, { fontFamily: familleDepuisPoids(fontWeight), fontWeight: undefined }];
}

export const Text = forwardRef<RNText, TextProps>(function Text({ style, ...props }, ref) {
  return <RNText ref={ref} {...props} style={styleAvecPolice(style)} />;
});

export const TextInput = forwardRef<RNTextInput, TextInputProps>(function TextInput({ style, ...props }, ref) {
  return <RNTextInput ref={ref} {...props} style={styleAvecPolice(style)} />;
});
export type TextInput = RNTextInput;

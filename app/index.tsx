import { useEffect, useState } from "react";
import { View, ActivityIndicator } from "react-native";
import { Redirect } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { CLE_EMAIL_EN_ATTENTE } from "@/lib/auth/emailVerification";

export default function Index() {
  const { colors } = useTheme();
  const [destination, setDestination] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      
      
      
      const emailEnAttente = await AsyncStorage.getItem(CLE_EMAIL_EN_ATTENTE);
      if (emailEnAttente) {
        setDestination(`/(auth)/verification-otp?email=${encodeURIComponent(emailEnAttente)}`);
        return;
      }

      
      const termine = await AsyncStorage.getItem("onboarding_termine");
      setDestination(termine === "true" ? "/(tabs)/accueil" : "/onboarding/demarrage");
    })();
  }, []);

  if (!destination) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  
  
  
  return <Redirect href={destination as any} />;
}
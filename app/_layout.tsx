import React, { useEffect, useState } from "react";
import { purgerHistoriqueLocal } from "@/lib/maintenance/purgeLocale";
import { View, StyleSheet, InteractionManager } from "react-native";
import { Stack, router } from "expo-router";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { POLICES_A_CHARGER } from "@/lib/theme/typography";
import { SplashAnime } from "@/components/SplashAnime";

import { ThemeProvider, useTheme } from "@/lib/theme/ThemeProvider";
import { ToastProvider } from "@/lib/toast/ToastProvider";
import { CurrencyProvider } from "@/lib/currency/CurrencyProvider";
import { PaysProvider } from "@/lib/pays/PaysProvider";
import { CategoriesProvider } from "@/lib/categories/CategoriesProvider";
import { LangueProvider } from "@/lib/i18n";
import { useSynchronisation } from "@/lib/sync/useSynchronisation";
import { verifierAlertesEtNotifier } from "@/lib/notifications/notifications";
import { enregistrerTokenPush } from "@/lib/notifications/push";
import { PaywallPopup } from "@/components/PaywallPopup";
import { SyncBanner } from "@/components/SyncBanner";
import { supabase } from "@/lib/supabase/client";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { synchroniserSiNecessaire } from "@/lib/database/sync";
import { rafraichirPlan, reinitialiserPlan } from "@/lib/plan/planStore";
import { effacerCacheEssai } from "@/lib/trial/deviceTrial";
import { verifierAppareilMobile } from "@/lib/auth/appareils";

SplashScreen.preventAutoHideAsync().catch(() => {
});

function AppContent() {
  const { colors } = useTheme();

  useSynchronisation();

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((evenement, session) => {

      if (session?.user && (evenement === "SIGNED_IN" || evenement === "INITIAL_SESSION")) {
        setTimeout(async () => {

          await rafraichirPlan().catch(() => {});
          synchroniserSiNecessaire().catch(() => {});
          purgerHistoriqueLocal().catch(() => {});

          enregistrerTokenPush().catch(() => {});
          verifierAppareilMobile().then((r) => { if (!r.ok) router.replace("/appareils-limite" as any); }).catch(() => {});
        }, 0);
      } else if (evenement === "SIGNED_OUT") {

        reinitialiserPlan();
        effacerCacheEssai().catch(() => {});
        AsyncStorage.multiRemove(["abonnement_cache", "config_essai_cache", "prefs_meta_v1"]).catch(() => {});
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((reponse) => {
      const ecran = reponse.notification.request.content.data?.ecran;
      if (typeof ecran === "string" && ecran.startsWith("/")) {
        router.push(ecran as any);
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const tache = InteractionManager.runAfterInteractions(() => {
      verifierAlertesEtNotifier();
    });
    return () => tache.cancel();
  }, []);

  const [appReady, setAppReady] = useState(false);

  const [policesPretes, erreurPolices] = useFonts(POLICES_A_CHARGER);

  const [splashAnimeActif, setSplashAnimeActif] = useState(true);

  useEffect(() => {
    async function prepare() {
      try {
      } catch (error) {
        console.error("Erreur initialisation application :", error);
      } finally {
        setAppReady(true);
      }
    }

    prepare();
  }, []);

  useEffect(() => {
    if (appReady && (policesPretes || erreurPolices)) {
      SplashScreen.hideAsync().catch((error) => {
        console.log("Erreur fermeture splash :", error);
      });
    }
  }, [appReady, policesPretes, erreurPolices]);

  if (!appReady || !(policesPretes || erreurPolices)) {
    return (
      <View
        style={[
          styles.loadingContainer,
          {
            backgroundColor: colors.background,
          },
        ]}
      />
    );
  }

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.background,
        },
      ]}
    >
      <StatusBar style="auto" />

      <Stack
        screenOptions={{
          headerShown: false,

          contentStyle: {
            backgroundColor: colors.background,
          },

          animation: "slide_from_right",
          animationDuration: 300,
          gestureEnabled: true,
        }}
      >

        <Stack.Screen name="scan-facture/index" options={{ animation: "slide_from_bottom", animationDuration: 340 }} />
        <Stack.Screen name="vente/vocal" options={{ animation: "slide_from_bottom", animationDuration: 340 }} />
        <Stack.Screen name="premium/index" options={{ animation: "slide_from_bottom", animationDuration: 380 }} />
        <Stack.Screen name="(tabs)" options={{ animation: "fade", animationDuration: 260 }} />
      </Stack>

      <PaywallPopup />
      <SyncBanner />
      {splashAnimeActif && <SplashAnime onTermine={() => setSplashAnimeActif(false)} />}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ToastProvider>
          <LangueProvider>
            <PaysProvider>
              <CategoriesProvider>
                <CurrencyProvider>
                  <AppContent />
                </CurrencyProvider>
              </CategoriesProvider>
            </PaysProvider>
          </LangueProvider>
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },

  loadingContainer: {
    flex: 1,
  },
});
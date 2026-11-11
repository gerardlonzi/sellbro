import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase/client";

export const CLE_EMAIL_EN_ATTENTE = "boutika_email_en_attente";

export async function envoyerCodeEmail(email: string) {
  const { error } = await supabase.auth.signInWithOtp({ email });
  if (!error) {
    await AsyncStorage.setItem(CLE_EMAIL_EN_ATTENTE, email);
    await AsyncStorage.setItem("boutika_email", email);
  }
  return { error };
}

export async function verifierCodeEmail(email: string, code: string) {
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
  if (error) return { error };

  const user = data.user;
  if (user) {

    await reecrireProfilApresVerification(user.id);
  }
  await AsyncStorage.removeItem(CLE_EMAIL_EN_ATTENTE);
  return { error: null };
}

async function reecrireProfilApresVerification(userId: string) {
  try {
    const [nomBoutique, telephone, langue, devise, paysCode, email] = await Promise.all([
      AsyncStorage.getItem("boutika_nom_boutique"),
      AsyncStorage.getItem("boutika_telephone"),
      AsyncStorage.getItem("boutika_langue"),
      AsyncStorage.getItem("boutika_devise"),
      AsyncStorage.getItem("boutika_pays"),
      AsyncStorage.getItem("boutika_email"),
    ]);
    const patch: Record<string, unknown> = { id: userId, is_verified: true };
    if (email) patch.email = email;
    if (nomBoutique) patch.nom_boutique = nomBoutique;
    if (telephone) patch.telephone = telephone;
    if (langue) patch.langue = langue;
    if (devise) patch.devise = devise;
    if (paysCode) patch.pays_code = paysCode;
    const { error } = await supabase.from("profiles").upsert(patch, { onConflict: "id" });
    if (error) console.warn("Échec sauvegarde profil après vérification :", error.message);
  } catch (e) {
    console.warn("Échec sauvegarde profil après vérification :", e);
  }
}

export async function changerEmail(ancienEmail: string, nouvelEmail: string) {
  const { error } = await supabase.auth.signInWithOtp({ email: nouvelEmail });
  if (!error) {
    await AsyncStorage.setItem(CLE_EMAIL_EN_ATTENTE, nouvelEmail);
    await AsyncStorage.setItem("boutika_email", nouvelEmail);
    await supabase.rpc("supprimer_profil_non_verifie", { p_email: ancienEmail });
  }
  return { error };
}
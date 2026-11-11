import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase/client";
import { avecTimeout } from "@/lib/timeout";

const CLE = "boutika_user_id";

export async function obtenirUserId(): Promise<string | null> {
  try {
    const { data } = await avecTimeout(supabase.auth.getSession(), 3000);
    if (data.session?.user.id) {
      await AsyncStorage.setItem(CLE, data.session.user.id);
      return data.session.user.id;
    }
  } catch {
  }
  return AsyncStorage.getItem(CLE);
}

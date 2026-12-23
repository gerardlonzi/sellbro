export type BoutonDialogue = {
    text: string;
    style?: "default" | "cancel" | "destructive";
    onPress?: () => void | Promise<void>;
  };
  
  export type OptionsDialogue = {
    icone?: string;
    teinte?: "accent" | "danger" | "warning" | "info" | "success";
    /** Petite liste affichée sous le message (ex. noms de produits). */
    liste?: string[];
    /** Si faux, un clic hors du pop-up ne le ferme pas. */
    fermable?: boolean;
  };
  
  export type EtatDialogue = {
    visible: boolean;
    titre: string;
    message: string;
    boutons: BoutonDialogue[];
    options: OptionsDialogue;
  };
  
  type Ecouteur = (etat: EtatDialogue) => void;
  
  const VIDE: EtatDialogue = { visible: false, titre: "", message: "", boutons: [], options: {} };
  let etat: EtatDialogue = VIDE;
  let ecouteur: Ecouteur | null = null;
  const file: EtatDialogue[] = [];
  
  export function sAbonnerDialogue(cb: Ecouteur): () => void {
    ecouteur = cb;
    cb(etat);
    return () => {
      ecouteur = null;
    };
  }
  
  function publier(e: EtatDialogue) {
    etat = e;
    ecouteur?.(etat);
  }
  
  export function afficherDialogue(titre: string, message?: string, boutons?: BoutonDialogue[], options: OptionsDialogue = {}) {
    const e: EtatDialogue = {
      visible: true,
      titre,
      message: message ?? "",
      boutons: boutons && boutons.length > 0 ? boutons : [{ text: "OK" }],
      options,
    };
    if (etat.visible) file.push(e);
    else publier(e);
  }
  
  export function fermerDialogue() {
    const suivant = file.shift();
    if (suivant) publier(suivant);
    else publier({ ...etat, visible: false });
  }
  
  /** Même signature que Alert.alert de React Native : remplacement direct. */
  export const Alert = {
    alert: afficherDialogue,
  };
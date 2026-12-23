import { ResultatAnalyse } from "../types";

export interface DocumentAIProvider {
  analyzeDocument(input: {
    imageBase64: string;
    typeMime: string;

    contexte?: { candidatsProduits?: { id: string; nom: string }[] };
  }): Promise<ResultatAnalyse>;
}

export interface SpeechToTextProvider {
  transcrire(input: { audioUri: string }): Promise<string | null>;
}

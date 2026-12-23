import { ExtractedDocument } from "./types";

export type ScanEnCours = {
  document: ExtractedDocument;
  imageUri: string;
  scanId?: string;
  source?: "scan" | "vocal";
};

let scanEnCours: ScanEnCours | null = null;

export function definirScanEnCours(scan: ScanEnCours) {
  scanEnCours = scan;
}

export function lireScanEnCours(): ScanEnCours | null {
  return scanEnCours;
}

export function viderScanEnCours() {
  scanEnCours = null;
}

export function prendreScanEnCours() {
  const scan = scanEnCours;
  scanEnCours = null;
  return scan;
}

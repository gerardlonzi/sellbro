

let version = 0;
const abonnes = new Set<() => void>();

export function versionDonnees(): number {
  return version;
}

export function signalerModificationDonnees() {
  version += 1;
  abonnes.forEach((cb) => cb());
}

export function sAbonnerModifications(cb: () => void): () => void {
  abonnes.add(cb);
  return () => {
    abonnes.delete(cb);
  };
}
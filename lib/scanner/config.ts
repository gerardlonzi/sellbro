

export const CONFIG_SCANNER = {

  seuils: {

    auto: 0.9,

    confirmation: 0.7,
  },

  image: {
    largeurMax: 2000,
    compression: 0.8,
    tailleMaxOctets: 2 * 1024 * 1024, // au-delà on recompresse plus fort
  },

  fuzzy: {
    distanceMax: 0.45,
    nbCandidatsMax: 5,
  },

  analytics: {
    typeScan: "scan_facture",
  },
} as const;

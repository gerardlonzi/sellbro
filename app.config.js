module.exports = ({ config }) => ({
    ...config,
    ...(process.env.EAS_BUILD_PLATFORM === "ios"
      ? {
          locales: {
            fr: "./locales/fr.json",
            en: "./locales/en.json",
          },
        }
      : {}),
  });
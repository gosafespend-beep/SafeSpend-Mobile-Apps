// Expo Metro config wrapped with Sentry's serializer so release bundles carry a
// debug id — this is what lets Sentry match uploaded source maps to crashes and
// symbolicate stack traces. Extend `config` here if you add SVG transformers etc.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);

// Load each file when it is first used, not all of them at launch.
const { getTransformOptions } = config.transformer;
config.transformer.getTransformOptions = async (...args) => {
  const base = (await getTransformOptions?.(...args)) || {};
  return { ...base, transform: { ...base.transform, inlineRequires: true } };
};

module.exports = config;

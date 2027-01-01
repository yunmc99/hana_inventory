const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// The program that reads barcodes in a browser is served like a picture.
config.resolver.assetExts.push('wasm');
module.exports = config;

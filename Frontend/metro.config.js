// Let Metro bundle Blender exports (.glb/.gltf) as assets for React Three Fiber.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('glb', 'gltf');

module.exports = config;

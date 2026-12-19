import { Asset } from 'expo-asset';

/** Web: GLTFLoader needs a URL string, so resolve the bundled asset to its served path. */
export function modelSource(mod) {
  if (typeof mod === 'string') return mod;
  return Asset.fromModule(mod).uri;
}

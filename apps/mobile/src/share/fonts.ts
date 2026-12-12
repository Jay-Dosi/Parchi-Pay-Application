import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

export interface PrintFontsBase64 {
  monoRegular: string;
  monoBold: string;
  serifBold: string;
}

let cachedFonts: PrintFontsBase64 | null = null;

async function loadFontBase64(moduleAsset: number): Promise<string> {
  try {
    const asset = Asset.fromModule(moduleAsset);
    if (!asset.localUri) {
      await asset.downloadAsync();
    }
    if (!asset.localUri) return '';
    const file = new File(asset.localUri);
    return await file.base64();
  } catch {
    return '';
  }
}

/**
 * Load bundled Plex Mono and Noto Serif Devanagari TTFs as base64 once and cache in memory
 * so offline PDF rendering via expo-print embeds exact fonts with zero network access.
 */
export async function getPrintFontsBase64(): Promise<PrintFontsBase64> {
  if (cachedFonts) return cachedFonts;

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const monoRegMod = require('@expo-google-fonts/ibm-plex-mono/400Regular/IBMPlexMono_400Regular.ttf') as number;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const monoBoldMod = require('@expo-google-fonts/ibm-plex-mono/600SemiBold/IBMPlexMono_600SemiBold.ttf') as number;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const serifBoldMod = require('@expo-google-fonts/noto-serif-devanagari/600SemiBold/NotoSerifDevanagari_600SemiBold.ttf') as number;

  const [monoRegular, monoBold, serifBold] = await Promise.all([
    loadFontBase64(monoRegMod),
    loadFontBase64(monoBoldMod),
    loadFontBase64(serifBoldMod),
  ]);

  cachedFonts = { monoRegular, monoBold, serifBold };
  return cachedFonts;
}

import { Share } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function exportAndShareTextFile(
  filename: string,
  content: string,
  mimeType: string,
): Promise<string> {
  const file = new File(Paths.cache, filename);
  file.create({ intermediates: true, overwrite: true });
  await file.write(content);
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: filename });
  }
  return file.uri;
}

export async function shareLocalFile(
  uri: string,
  mimeType: string,
  dialogTitle?: string,
): Promise<boolean> {
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) return false;
  await Sharing.shareAsync(uri, { mimeType, dialogTitle });
  return true;
}

export async function shareTextAnywhere(title: string, message: string): Promise<boolean> {
  try {
    await Share.share({ title, message }, { dialogTitle: title });
    return true;
  } catch {
    return false;
  }
}

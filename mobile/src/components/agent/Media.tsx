import * as ImagePicker from 'expo-image-picker';
import { Image, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { RemoteImage } from '@/components/marketplace/RemoteImage';
import type { LocalImage } from '@/features/agent/types';
import { TextLine, s } from './shared';
export async function pickImages(limit: number): Promise<LocalImage[]> {
  if (limit < 1) throw new Error('Image limit reached.');
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: limit > 1, selectionLimit: limit, quality: 1 });
  if (picked.canceled) return [];
  return picked.assets.map(asset => {
    if (!asset.mimeType || !['image/jpeg', 'image/png', 'image/webp'].includes(asset.mimeType) || !asset.fileSize || asset.fileSize > 10 * 1024 * 1024) throw new Error('Select JPEG, PNG or WebP images, each up to 10 MB.');
    return { uri: asset.uri, type: asset.mimeType, size: asset.fileSize, name: asset.fileName ?? `image.${asset.mimeType.split('/')[1]}` };
  });
}
export function Photos({ photos, disabled, onChange, onError }: { photos: (string | LocalImage)[]; disabled: boolean; onChange: (photos: (string | LocalImage)[]) => void; onError: (message: string) => void }) {
  return <><Button label="Select listing photos" variant="outline" disabled={disabled} onPress={() => void pickImages(10 - photos.length).then(files => onChange([...photos, ...files])).catch(e => onError(e.message))} />{photos.map((photo, index) => <View key={typeof photo === 'string' ? photo : photo.uri} style={{ gap: 8 }}>
    {typeof photo === 'string' ? <RemoteImage uri={photo} style={{ width: '100%', height: 160 }} /> : <Image source={{ uri: photo.uri }} style={{ width: '100%', height: 160 }} />}
    <TextLine>{index === 0 ? 'Cover photo' : `Photo ${index + 1}`}</TextLine><View style={s.row}>
    <Button label="Move earlier" variant="outline" disabled={disabled || !index} onPress={() => { const next = [...photos]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; onChange(next); }} />
    <Button label="Make cover" variant="outline" disabled={disabled || !index} onPress={() => onChange([photo, ...photos.filter((_, i) => i !== index)])} />
    <Button label="Remove photo" variant="outline" disabled={disabled} onPress={() => onChange(photos.filter((_, i) => i !== index))} /></View></View>)}</>;
}

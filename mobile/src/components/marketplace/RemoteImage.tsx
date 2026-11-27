import { useState, type ReactNode } from 'react';
import { Image, StyleSheet, Text, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { mediaUrl } from '@/lib/api-client';
import { fonts, tw } from '@/theme/tokens';

interface RemoteImageProps {
  /** Absolute URL or backend-relative path (e.g. /api/v1/properties/images/x.jpg). */
  uri: string | null | undefined;
  style: StyleProp<ImageStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  resizeMode?: 'cover' | 'contain';
  /** Shown when there is no image (website: "No image available"). */
  emptyText?: string;
  /** Shown when the image fails to load (website: "Property image unavailable"). */
  failedText?: string;
  /** Custom fallback (e.g. an icon) instead of text. */
  fallback?: ReactNode;
}

/** Real backend images only; never substitutes stock photos. */
export function RemoteImage({ uri, style, containerStyle, accessibilityLabel, resizeMode = 'cover', emptyText, failedText, fallback }: RemoteImageProps) {
  const resolved = mediaUrl(uri);
  const [loadState, setLoadState] = useState({ resolved, failed: false });
  if (loadState.resolved !== resolved) {
    setLoadState({ resolved, failed: false });
  }
  const failed = loadState.resolved === resolved && loadState.failed;
  if (!resolved || failed) {
    return (
      <View style={[styles.fallback, containerStyle]}>
        {fallback ?? <Text style={styles.text}>{resolved ? failedText ?? emptyText ?? '' : emptyText ?? ''}</Text>}
      </View>
    );
  }
  return (
    <Image
      key={resolved}
      source={{ uri: resolved }}
      style={style}
      resizeMode={resizeMode}
      accessibilityLabel={accessibilityLabel}
      onError={() => setLoadState({ resolved, failed: true })}
    />
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: tw.slate200, paddingHorizontal: 6 },
  text: { fontFamily: fonts.regular, fontSize: 10, color: tw.slate400, textAlign: 'center' },
});

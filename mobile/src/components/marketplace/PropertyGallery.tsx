import { useRef, useState, type ComponentRef } from 'react';
import { Building2, ChevronLeft, ChevronRight, Eye, X } from 'lucide-react-native';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RemoteImage } from '@/components/marketplace/RemoteImage';
import { nextGalleryIndex, normalizeGalleryImages } from '@/features/property-details/presentation';
import { fonts, tw } from '@/theme/tokens';

export function PropertyGallery(props: {
  images: readonly string[] | undefined;
  title: string;
  purpose: string;
}) {
  const imageSignature = normalizeGalleryImages(props.images).join('\n');
  return <PropertyGalleryContent key={imageSignature} {...props} />;
}

function PropertyGalleryContent({ images, title, purpose }: {
  images: readonly string[] | undefined;
  title: string;
  purpose: string;
}) {
  const galleryImages = normalizeGalleryImages(images);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [pageWidth, setPageWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);

  const showImage = (index: number, animated = true) => {
    const bounded = Math.min(Math.max(index, 0), Math.max(galleryImages.length - 1, 0));
    setActiveIndex(bounded);
    if (pageWidth > 0) scrollRef.current?.scrollTo({ x: bounded * pageWidth, animated });
  };

  const move = (direction: number) => showImage(nextGalleryIndex(activeIndex, direction, galleryImages.length));
  const onLayout = (event: LayoutChangeEvent) => setPageWidth(event.nativeEvent.layout.width);
  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pageWidth <= 0) return;
    setActiveIndex(Math.min(Math.round(event.nativeEvent.contentOffset.x / pageWidth), galleryImages.length - 1));
  };

  if (galleryImages.length === 0) {
    return (
      <View style={styles.gallery}>
        <View accessibilityLabel="No property photos available" style={styles.empty}>
          <Building2 size={42} color={tw.slate400} />
          <Text style={styles.emptyText}>No property photo available</Text>
        </View>
        <Text style={styles.purposeBadge}>For {purpose}</Text>
      </View>
    );
  }

  const activeImage = galleryImages[activeIndex] ?? galleryImages[0];
  return (
    <>
      <View style={styles.gallery}>
        <View onLayout={onLayout} style={styles.hero}>
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onScrollEnd}
            accessibilityLabel={`${title} property photos`}
          >
            {galleryImages.map((image, index) => (
              <Pressable
                key={`${image}:${index}`}
                accessibilityRole="button"
                accessibilityLabel={`Open property photo ${index + 1} of ${galleryImages.length}`}
                onPress={() => {
                  showImage(index, false);
                  setViewerOpen(true);
                }}
                style={[styles.page, pageWidth > 0 ? { width: pageWidth } : null]}
              >
                <RemoteImage
                  uri={image}
                  style={styles.image}
                  containerStyle={styles.imageFallback}
                  accessibilityLabel={`${title}, photo ${index + 1}`}
                  failedText="Property image unavailable"
                />
              </Pressable>
            ))}
          </ScrollView>
          <View pointerEvents="none" style={styles.galleryShade}>
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="galleryShade" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#000000" stopOpacity={0} />
                  <Stop offset="1" stopColor="#000000" stopOpacity={0.7} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#galleryShade)" />
            </Svg>
          </View>
          <Text style={styles.countBadge}>{activeIndex + 1} / {galleryImages.length}</Text>
          <Text style={styles.purposeBadge}>For {purpose}</Text>
          <Pressable accessibilityRole="button" onPress={() => setViewerOpen(true)} style={styles.viewPhotos}>
            <Eye size={16} color={tw.slate800} />
            <Text style={styles.viewPhotosText}>View all photos</Text>
          </Pressable>
        </View>
      </View>

      <Modal
        visible={viewerOpen}
        animationType="fade"
        presentationStyle="fullScreen"
        statusBarTranslucent
        onRequestClose={() => setViewerOpen(false)}
      >
        <SafeAreaView accessibilityViewIsModal accessibilityLabel="Property image viewer" style={styles.viewer}>
          <View style={styles.viewerHeader}>
            <Text numberOfLines={1} style={styles.viewerTitle}>{title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close image viewer"
              hitSlop={8}
              onPress={() => setViewerOpen(false)}
              style={styles.viewerControl}
            >
              <X size={24} color="#ffffff" />
            </Pressable>
          </View>
          <View style={styles.viewerImageFrame}>
            <RemoteImage
              uri={activeImage}
              style={styles.viewerImage}
              containerStyle={styles.viewerFallback}
              resizeMode="contain"
              accessibilityLabel={`${title}, full-screen photo ${activeIndex + 1} of ${galleryImages.length}`}
              failedText="Property image unavailable"
            />
            {galleryImages.length > 1 ? (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel="Previous property photo" onPress={() => move(-1)} style={[styles.arrow, styles.arrowLeft]}>
                  <ChevronLeft size={28} color="#ffffff" />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Next property photo" onPress={() => move(1)} style={[styles.arrow, styles.arrowRight]}>
                  <ChevronRight size={28} color="#ffffff" />
                </Pressable>
              </>
            ) : null}
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.viewerCount}>{activeIndex + 1} of {galleryImages.length}</Text>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  gallery: { overflow: 'hidden', backgroundColor: '#ffffff' },
  hero: { aspectRatio: 4 / 3, overflow: 'hidden', backgroundColor: tw.slate200 },
  page: { height: '100%', minWidth: '100%', backgroundColor: tw.slate200 },
  image: { width: '100%', height: '100%' },
  imageFallback: { width: '100%', height: '100%' },
  galleryShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 112 },
  countBadge: { position: 'absolute', right: 12, top: 12, borderRadius: 999, backgroundColor: 'rgba(2,6,23,0.65)', paddingHorizontal: 12, paddingVertical: 6, fontFamily: fonts.semibold, fontSize: 12, color: '#ffffff' },
  purposeBadge: { position: 'absolute', left: 12, top: 12, borderRadius: 999, backgroundColor: tw.emerald700, paddingHorizontal: 12, paddingVertical: 6, fontFamily: fonts.bold, fontSize: 11, color: '#ffffff' },
  viewPhotos: { position: 'absolute', right: 12, bottom: 12, minHeight: 36, alignItems: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.95)' },
  viewPhotosText: { fontFamily: fonts.bold, fontSize: 12, color: tw.slate800 },
  empty: { aspectRatio: 4 / 3, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: tw.slate200 },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: tw.slate500 },
  viewer: { flex: 1, backgroundColor: '#000000' },
  viewerHeader: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12 },
  viewerTitle: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: '#ffffff' },
  viewerControl: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.12)' },
  viewerImageFrame: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  viewerImage: { width: '100%', height: '100%' },
  viewerFallback: { width: '100%', height: '100%', backgroundColor: '#000000' },
  arrow: { position: 'absolute', top: '50%', width: 48, height: 48, marginTop: -24, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(15,23,42,0.72)' },
  arrowLeft: { left: 12 },
  arrowRight: { right: 12 },
  viewerCount: { minHeight: 48, paddingTop: 12, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 12, color: '#ffffff' },
});

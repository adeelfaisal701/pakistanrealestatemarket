import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { tw } from '@/theme/tokens';

function chunk<T>(items: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let index = 0; index < items.length; index += size) pages.push(items.slice(index, index + size));
  return pages;
}

/**
 * Website PagedCarousel (phone layout): one page of `pageSize` items at a time,
 * swipeable, with compact arrows beside page dots; navigation wraps around.
 */
export function PagedCarousel<T>({
  items,
  pageSize,
  label,
  getKey,
  renderPage,
}: {
  items: T[];
  pageSize: number;
  label: string;
  getKey: (item: T) => string;
  renderPage: (pageItems: T[]) => ReactNode;
}) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const pages = chunk(items, pageSize);
  const pageCount = pages.length;

  const goTo = (target: number) => {
    if (!pageCount || !width) return;
    const next = ((target % pageCount) + pageCount) % pageCount;
    scrollRef.current?.scrollTo({ x: next * width, animated: true });
    setPage(next);
  };
  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    setPage(Math.min(pageCount - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.x / width))));
  };

  return (
    <View accessibilityLabel={label} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <ScrollView ref={scrollRef} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScrollEnd}>
        {pages.map((pageItems, index) => (
          <View
            key={pageItems.map(getKey).join('|')}
            style={{ width }}
            accessibilityLabel={`Page ${index + 1} of ${pageCount}`}
            importantForAccessibility={index === page ? 'auto' : 'no-hide-descendants'}
          >
            {renderPage(pageItems)}
          </View>
        ))}
      </ScrollView>
      {pageCount > 1 ? (
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Previous ${label.toLowerCase()}`} onPress={() => goTo(page - 1)} style={[styles.arrow, { marginRight: 8 }]} hitSlop={6}>
            <ChevronLeft size={16} color={tw.slate700} />
          </Pressable>
          {pages.map((_, index) => (
            <Pressable
              key={index}
              accessibilityRole="button"
              accessibilityLabel={`Show page ${index + 1} of ${pageCount}`}
              accessibilityState={{ selected: index === page }}
              onPress={() => goTo(index)}
              hitSlop={8}
              style={styles.dotHit}
            >
              <View style={[styles.dot, index === page ? styles.dotActive : null]} />
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" accessibilityLabel={`Next ${label.toLowerCase()}`} onPress={() => goTo(page + 1)} style={[styles.arrow, { marginLeft: 8 }]} hitSlop={6}>
            <ChevronRight size={16} color={tw.slate700} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 },
  arrow: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: tw.slate200, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', elevation: 2 },
  dotHit: { minWidth: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { height: 6, width: 6, borderRadius: 3, backgroundColor: tw.slate300 },
  dotActive: { width: 24, backgroundColor: tw.emerald600 },
});

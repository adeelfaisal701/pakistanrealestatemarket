import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bath, Bed, ChevronRight, Image as ImageIcon, MapPin, Maximize2 } from 'lucide-react-native';
import { PropertyContactActions } from '@/components/marketplace/PropertyContactActions';
import { RemoteImage } from '@/components/marketplace/RemoteImage';
import { PropertySaveControl } from '@/components/buyer/PropertySaveControl';
import { PromotionBadge } from '@/components/marketplace/PromotionBadge';
import { formatLandArea, formatPKR } from '@/features/marketplace/format';
import { propertyHref } from '@/features/marketplace/routes';
import { promotionPackageLabels, type MarketplaceProperty } from '@/types/marketplace';
import { marketplace as theme } from '@/theme/marketplace';
import { colors, fonts, tw } from '@/theme/tokens';

/** Shared native marketplace card used by Explore and Saved Properties. */
function PropertyListCardInner({ property, savedInList, showContacts }: { property: MarketplaceProperty; savedInList?: boolean; showContacts?: boolean }) {
  const router = useRouter();
  const place = [property.location.area, property.location.city].filter(Boolean).join(', ');
  const listedBy = property.agent?.agencyName || property.agent?.name;
  const open = () => router.push(propertyHref(property.id, property.title));

  return (
    <View style={[styles.card, showContacts && styles.browseCard]}>
      <View style={[styles.media, showContacts && styles.browseMedia]}>
        <Pressable accessible={false} onPress={open} style={StyleSheet.absoluteFill}>
          <RemoteImage
            uri={property.images?.[0]}
            style={StyleSheet.absoluteFill}
            containerStyle={StyleSheet.absoluteFill}
            accessibilityLabel={`${property.title} — ${property.propertyType} for ${property.purpose} in ${place}`}
            emptyText="No image available"
            failedText="Property image unavailable"
          />
        </Pressable>
        {!showContacts ? <View style={[styles.purpose, property.purpose === 'Sale' ? styles.purposeSale : styles.purposeRent]}>
          <Text style={styles.purposeText}>For {property.purpose}</Text>
        </View> : null}
        <PromotionBadge promotion={property.activePromotionPackage} />
        <PropertySaveControl propertyId={property.id} title={property.title} savedInList={savedInList} style={styles.save} />
        {showContacts ? (
          <View style={styles.galleryCount}><Text style={styles.galleryCountText}>{formatLandArea(property.areaSize, property.areaUnit)}</Text></View>
        ) : property.images.length > 0 ? (
          <View style={styles.galleryCount}>
            <ImageIcon size={13} color="#ffffff" />
            <Text style={styles.galleryCountText}>1 / {property.images.length}</Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.body, showContacts && styles.browseBody]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View details for ${property.title}`}
        onPress={open}
        style={({ pressed }) => [styles.details, pressed && { opacity: 0.78 }]}
      >
        {property.activePromotionPackage ? <Text style={styles.listingTag}>{promotionPackageLabels[property.activePromotionPackage]}</Text> :
          showContacts ? <Text style={styles.listingTag}>For {property.purpose}</Text> : null}
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.price}>{formatPKR(property.price)}</Text>
        <Text numberOfLines={2} style={styles.title}>{property.title}</Text>

        <View style={styles.location}>
          <MapPin size={15} color={colors.brand600} />
          <Text numberOfLines={1} style={styles.locationText}>{place}</Text>
        </View>

        <View style={styles.features}>
          {property.features?.bedrooms !== undefined ? (
            <View style={styles.feature}>
              <Bed size={15} color={colors.brand700} />
              <Text style={styles.featureText}>{property.features.bedrooms} Beds</Text>
            </View>
          ) : null}
          {property.features?.bathrooms !== undefined ? (
            <View style={styles.feature}>
              <Bath size={15} color={colors.brand700} />
              <Text style={styles.featureText}>{property.features.bathrooms} Baths</Text>
            </View>
          ) : null}
          <View style={styles.feature}>
            <Maximize2 size={15} color={colors.brand700} />
            <Text numberOfLines={1} style={styles.featureText}>{formatLandArea(property.areaSize, property.areaUnit)}</Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          {listedBy ? (
            <View style={styles.agentBadge}>
              <Text numberOfLines={1} style={styles.agentText}>Listed by: {listedBy}</Text>
            </View>
          ) : <View />}
          <View style={styles.openButton}>
            <ChevronRight size={20} color={colors.brand700} />
          </View>
        </View>
      </Pressable>
      {showContacts ? <PropertyContactActions property={property} compact /> : null}
      </View>
    </View>
  );
}

export const PropertyListCard = memo(PropertyListCardInner);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row', minHeight: 196, backgroundColor: colors.card, borderRadius: 16,
    borderWidth: 1, borderColor: colors.border, overflow: 'hidden', elevation: 2,
  },
  browseCard: { padding: 9, alignItems: 'stretch' },
  media: { width: '43%', minWidth: 132, backgroundColor: tw.slate200 },
  browseMedia: { width: '37%', minWidth: 100, borderRadius: 12, overflow: 'hidden' },
  purpose: { position: 'absolute', left: 9, top: 10, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, elevation: 2 },
  purposeSale: { backgroundColor: colors.brand600 },
  purposeRent: { backgroundColor: colors.care600 },
  purposeText: { fontFamily: fonts.bold, fontSize: 11, color: '#ffffff' },
  save: { position: 'absolute', right: 5, top: 5, width: 44, minWidth: 44, height: 44, minHeight: 44, borderRadius: 22 },
  galleryCount: { position: 'absolute', left: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, backgroundColor: 'rgba(7,27,43,0.78)', paddingHorizontal: 8, paddingVertical: 4 },
  galleryCountText: { fontFamily: fonts.semibold, fontSize: 10, color: '#ffffff' },
  body: { flex: 1, minWidth: 0, paddingHorizontal: 12, paddingVertical: 12, gap: 7 },
  browseBody: { paddingLeft: 10, paddingRight: 2, paddingVertical: 4 },
  details: { gap: 5, flexGrow: 1 },
  listingTag: { fontFamily: fonts.bold, textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 10, color: theme.primary },
  price: { fontFamily: fonts.extrabold, fontSize: 17, color: colors.brand700 },
  title: { minHeight: 36, fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.ink700 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  locationText: { flex: 1, fontFamily: fonts.medium, fontSize: 11, color: tw.slate600 },
  features: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 10, rowGap: 5 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  featureText: { fontFamily: fonts.medium, fontSize: 10, color: colors.ink700 },
  cardFooter: { marginTop: 'auto', minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  agentBadge: { flex: 1, minWidth: 0, borderRadius: 999, backgroundColor: colors.brand100, paddingHorizontal: 8, paddingVertical: 5 },
  agentText: { fontFamily: fonts.semibold, fontSize: 9, color: colors.brand700 },
  openButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand100 },
});

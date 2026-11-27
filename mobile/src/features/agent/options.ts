// Approved feature keys from properties.service.ts.
export const featureOptions = {
  "ROOM_COUNTS": [
    "attachedBathrooms",
    "tvLounges",
    "drawingRooms",
    "diningRooms",
    "powderRooms",
    "kitchens",
    "additionalKitchens",
    "serviceKitchens",
    "pantries",
    "studyRooms",
    "prayerRooms",
    "familyLounges",
    "guestRooms",
    "dressingRooms",
    "storeRooms",
    "laundryRooms",
    "servantQuarters",
    "servantBathrooms",
    "basementRooms",
    "lobbies",
    "receptionAreas",
    "homeOffices",
    "homeGyms",
    "homeTheatres",
    "steamRooms"
  ],
  "OUTDOOR_COUNTS": [
    "terraces",
    "balconies",
    "openTerraces",
    "roofAccess",
    "lawnGardens",
    "frontYards",
    "backyards",
    "courtyardsPatios",
    "verandas",
    "carPorches",
    "coveredGarages",
    "openParking",
    "basementParking",
    "rooftopSittingAreas",
    "bbqAreas"
  ],
  "INTERIOR_OPTIONS": [
    "tiles",
    "marbleFlooring",
    "woodenFlooring",
    "builtInWardrobes",
    "fittedKitchen",
    "kitchenAppliances",
    "falseCeiling",
    "doubleGlazedWindows",
    "centralAc",
    "heatingSystem",
    "solarSystem",
    "upsGeneratorBackup",
    "waterTank",
    "waterFiltration",
    "lift",
    "intercom",
    "cctv",
    "broadbandInternet"
  ],
  "COMMUNITY_OPTIONS": [
    "gatedCommunity",
    "securityStaff",
    "maintenanceStaff",
    "mosque",
    "park",
    "childrensPlayArea",
    "communityCentre",
    "swimmingPool",
    "communityGym",
    "sportsArea",
    "walkingTrack",
    "wasteDisposal"
  ],
  "NEARBY_OPTIONS": [
    "school",
    "hospital",
    "market",
    "mosque",
    "publicTransport"
  ]
} as const;
export const propertyTypes = ['House', 'Flat', 'Upper Portion', 'Lower Portion', 'Plot', 'Commercial'];
export const inventoryStatuses = ['available', 'sold', 'rented', 'reserved', 'unavailable'];
export const leadStatuses = ['new', 'contacted', 'site_visit_scheduled', 'negotiation', 'closed_won', 'lost'];
export const label = (key: string) => key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());

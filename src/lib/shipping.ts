/**
 * DEEN DRIP SHIPPING & LOGISTICS ENGINE
 *
 * Covers every state, LGA, and neighborhood across Nigeria:
 * 1. Special Fulfillment Options:
 *    - Stockpiling (up to 2 months hold, ₦0 now)
 *    - Pan Atlantic University Safe Locker — Cooperative Queens Hostel (₦2,500)
 *    - Location Not Listed? (₦0 now; confirmed via support post-checkout)
 * 2. Within Lagos Delivery (16 area tiers + standalone town rates, 24–72 hrs, Fri–Sun delivered Tue)
 *    - Free Lagos delivery threshold optional via Admin / Promo
 * 3. Interstate Home Delivery across all 36 States + FCT (2–5 working days after courier pickup)
 */

export type ShippingZoneType =
  | 'lagos'
  | 'south_west'
  | 'south_east'
  | 'south_south_1'
  | 'south_south_2'
  | 'kwara'
  | 'fct_abuja'
  | 'northern_states'
  | 'pau_locker'
  | 'stockpile'
  | 'unlisted';

export type DeliveryMethodOption = 'standard' | 'stockpile' | 'pau_locker' | 'unlisted';

export interface LagosAreaZone {
  id: string;
  name: string;
  keywords: string[];
  amountNaira: number;
  description: string;
}

export const LAGOS_DISPATCH_NOTE =
  'Delivery within Lagos takes 24–72 hours depending on when the order is placed. Orders placed Friday–Sunday are delivered on Tuesday (except in special cases).';

export const INTERSTATE_DISPATCH_NOTE =
  'Delivery outside Lagos typically takes 2–5 working days after pickup by the logistics company.';

/**
 * Ordered from most specific town overrides to broader corridor groups so every Lagos address
 * matches its exact tariff cleanly.
 */
export const LAGOS_AREA_ZONES: LagosAreaZone[] = [
  {
    id: 'surulere',
    name: 'Within Surulere',
    keywords: [
      'aguda',
      'alaka',
      'bode thomas',
      'eric moore',
      'ijesha',
      'itire',
      'lawanson',
      'masha',
      'ojuelegba',
      'orile surulere',
      'shitta',
      'stadium',
      'adeniran ogunsanya',
      'ogunlana',
      'akerele',
      'surulere',
    ],
    amountNaira: 1500,
    description:
      'Aguda, Alaka, Bode Thomas, Eric Moore, Ijesha, Itire, Lawanson, Masha, Ojuelegba, Orile Surulere, Shitta, Stadium, Adeniran Ogunsanya, Ogunlana Drive, Akerele',
  },
  {
    id: 'festac-direct',
    name: 'Festac',
    keywords: ['festac town', 'festac'],
    amountNaira: 3500,
    description: 'Festac Town corridor',
  },
  {
    id: 'alakuko-direct',
    name: 'Alakuko',
    keywords: ['alakuko'],
    amountNaira: 4500,
    description: 'Alakuko corridor',
  },
  {
    id: 'mainland-1',
    name: 'Lagos Mainland 1',
    keywords: [
      'oshodi',
      'isolo',
      'ajao estate',
      'costain',
      'yaba',
      'unilag',
      'bariga',
      'okota',
      'amuwo odofin',
      'amuwo-odofin',
      'mushin',
      'fadeyi',
      'oyingbo',
      'ilupeju',
      'obanikoro',
      'shomolu',
      'ebute metta',
      'akoka',
      'sabo',
      'palmgrove',
      'onipanu',
    ],
    amountNaira: 3000,
    description:
      'Oshodi, Isolo, Ajao Estate, Costain, Yaba, Unilag, Bariga, Okota, Amuwo Odofin, Mushin, Fadeyi, Oyingbo, Ilupeju, Obanikoro, Shomolu',
  },
  {
    id: 'mainland-2',
    name: 'Lagos Mainland 2',
    keywords: ['oregun', 'gbagada', 'ogudu', 'maryland', 'ojota', 'alapere', 'kosofe'],
    amountNaira: 3500,
    description: 'Oregun, Gbagada, Ogudu, Maryland, Ojota',
  },
  {
    id: 'mainland-3',
    name: 'Lagos Mainland 3',
    keywords: [
      'ikeja gra',
      'ikeja',
      'ogba',
      'allen',
      'airport',
      'alausa',
      'opebi',
      'anthony',
      'computer village',
      'satellite',
      'mazamaza',
      'ejigbo',
      'isheri osun',
      'akowonjo',
      'mafoluku',
    ],
    amountNaira: 3500,
    description:
      'Ikeja GRA, Ogba, Allen, Airport, Alausa, Opebi, Anthony, Computer Village, Satellite, Mazamaza, Ejigbo, Isheri Osun, Akowonjo',
  },
  {
    id: 'mainland-4',
    name: 'Lagos Mainland 4',
    keywords: [
      'fagba',
      'idimu',
      'mangoro',
      'agege',
      'pen cinema',
      'egbeda',
      'omole',
      'ipaja',
      'magodo',
      'igando',
      'ikotun',
      'ijegun',
      'ketu',
      'dopemu',
      'apapa',
      'ajegunle',
      'ajeromi',
      'olodi',
      'isheri',
      'alimosho',
    ],
    amountNaira: 4000,
    description:
      'Fagba, Idimu, Mangoro, Agege, Egbeda, Omole, Ipaja, Magodo, Igando, Ikotun, Ijegun, Ketu, Dopemu, Apapa, Ajegunle, Isheri',
  },
  {
    id: 'mainland-5',
    name: 'Lagos Mainland 5',
    keywords: [
      'iju',
      'abule egba',
      'lasu',
      'isashi',
      'iba',
      'ojodu',
      'ayobo',
      'mile 12',
      'command',
      'iyana ekoro',
    ],
    amountNaira: 4500,
    description: 'Iju, Abule Egba, LASU, Isashi, Iba, Ojodu, Ayobo, Mile 12, Command, Iyana Ekoro',
  },
  {
    id: 'border-opic-ijaiye',
    name: 'Ijaiye / Alagbado / Opic',
    keywords: ['ijaiye', 'ifako-ijaiye', 'alagbado', 'irawo', 'kola ait', 'kola', 'opic'],
    amountNaira: 5000,
    description: 'Ijaiye, Alagbado, Irawo, Kola AIT, Opic',
  },
  {
    id: 'ikorodu-1',
    name: 'Owode / Ogolonto / Ikorodu Garage',
    keywords: ['owode', 'ogolonto', 'ikorodu garage', 'odogunyan', 'ojokoro'],
    amountNaira: 5000,
    description: 'Owode, Ogolonto, Ikorodu Garage, Odogunyan, Ojokoro',
  },
  {
    id: 'ikorodu-2',
    name: 'Itamaga / Ijede / Ikorodu',
    keywords: ['itamaga', 'ijede', 'elepe', 'laspotech', 'ikorodu', 'igbogbo', 'agric', 'ogijo'],
    amountNaira: 6000,
    description: 'Itamaga, Ijede, Elepe, Laspotech, Ikorodu',
  },
  {
    id: 'extended-west',
    name: 'Iyana Era / Ijanikin / Agbara',
    keywords: ['iyana era', 'ijanikin', 'agbara', 'badagry', 'alaba', 'okokomaiko'],
    amountNaira: 6500,
    description: 'Iyana Era, Ijanikin, Agbara',
  },
  {
    id: 'island-1',
    name: 'Island 1',
    keywords: ['marina', 'ikoyi', 'victoria island', 'oniru', 'banana island', 'cms', 'broad street', 'idumota', 'lagos island'],
    amountNaira: 4000,
    description: 'Marina, Ikoyi, VI, Oniru',
  },
  {
    id: 'island-2',
    name: 'Island 2',
    keywords: [
      'lekki phase 1',
      'osapa',
      'ologolo',
      'agungi',
      'idado',
      'igbo efon',
      'jakande',
      'alpha beach',
      'ikate',
      'ilasan',
      'eti-osa',
      'lekki',
    ],
    amountNaira: 4500,
    description: 'Lekki Phase 1, Osapa, Ologolo, Agungi, Idado, Igbo Efon, Jakande Lekki, Alpha Beach',
  },
  {
    id: 'island-3',
    name: 'Island 3',
    keywords: ['ikota', 'vgc', 'chevron', 'orchid', 'lekki county'],
    amountNaira: 4500,
    description: 'Ikota, VGC, Chevron, Orchid, Lekki County',
  },
  {
    id: 'island-4',
    name: 'Island 4',
    keywords: ['ajah', 'badore', 'sangotedo', 'langbasa', 'addo road', 'abraham adesanya', 'ibeju-lekki', 'ibeju lekki'],
    amountNaira: 6000,
    description: 'Ajah, Badore, Sangotedo, Langbasa, Addo Road',
  },
  {
    id: 'abijo-awoyaya',
    name: 'Abijo / Awoyaya',
    keywords: ['abijo', 'awoyaya', 'lakowe', 'bogije', 'eleko', 'epe'],
    amountNaira: 6000,
    description: 'Abijo, Awoyaya',
  },
];

export const LAGOS_DEFAULT_FEE_NAIRA = 4000;
export const LAGOS_FREE_DELIVERY_THRESHOLD_KOBO = 12000000; // ₦120,000

export const SOUTH_WEST_STATES = ['ekiti', 'ogun', 'ondo', 'osun', 'oyo'];
export const SOUTH_EAST_STATES = ['abia', 'anambra', 'ebonyi', 'enugu', 'imo'];
export const SOUTH_SOUTH_1_STATES = ['bayelsa', 'delta', 'edo', 'rivers'];
export const SOUTH_SOUTH_2_STATES = ['akwa ibom', 'cross river'];
export const KWARA_STATES = ['kwara', 'ilorin'];
export const FCT_ABUJA_STATES = ['abuja', 'fct'];
export const NORTHERN_STATES = [
  'adamawa',
  'bauchi',
  'benue',
  'borno',
  'gombe',
  'jigawa',
  'kaduna',
  'kano',
  'katsina',
  'kebbi',
  'kogi',
  'nasarawa',
  'niger',
  'plateau',
  'sokoto',
  'taraba',
  'yobe',
  'zamfara',
];

// Complete list of Nigerian States for Checkout Dropdowns
export const ALL_NIGERIAN_STATES = [
  'Lagos',
  'Abuja (FCT)',
  'Ogun',
  'Oyo',
  'Osun',
  'Ondo',
  'Ekiti',
  'Edo (Benin / Central)',
  'Delta (Warri / Asaba)',
  'Kwara (Ilorin)',
  'Rivers (Port Harcourt)',
  'Kano',
  'Kaduna',
  'Anambra',
  'Enugu',
  'Abia',
  'Imo',
  'Akwa Ibom',
  'Plateau',
  'Katsina',
  'Niger',
  'Benue',
  'Nasarawa',
  'Kogi',
  'Cross River',
  'Bayelsa',
  'Ebonyi',
  'Bauchi',
  'Gombe',
  'Adamawa',
  'Borno',
  'Sokoto',
  'Kebbi',
  'Zamfara',
  'Jigawa',
  'Yobe',
  'Taraba',
];

// -------------------------------------------------------------
// Product Category Weight Estimates (in KG)
// -------------------------------------------------------------
export function getEstimatedItemWeightKg(category?: string, productName?: string): number {
  const cat = (category || '').toLowerCase();
  const name = (productName || '').toLowerCase();

  if (cat === 'caps' || name.includes('cap') || name.includes('trucker') || name.includes('snapback')) {
    return 0.18;
  }
  if (
    cat === 'jalabs-gowns' ||
    cat === 'hoodies-sweaters' ||
    cat === 'hoodies-polos' ||
    name.includes('hoodie') ||
    name.includes('sweater') ||
    name.includes('jalab') ||
    name.includes('gown') ||
    name.includes('kaftan')
  ) {
    return 0.9;
  }
  if (cat === 'trousers' || name.includes('cargo') || name.includes('pant') || name.includes('trouser') || name.includes('jean')) {
    return 0.65;
  }
  if (cat === 'tracksuits' || name.includes('tracksuit') || name.includes('set')) {
    return 1.1;
  }
  if (cat === 'shirts' || name.includes('jacket') || name.includes('jersey')) {
    return 0.5;
  }
  return 0.35;
}

export function calculateCartTotalWeightKg(
  items: Array<{ category?: string; name?: string; quantity: number }>
): number {
  if (!items || items.length === 0) return 0.5;
  const total = items.reduce((sum, item) => {
    const weight = getEstimatedItemWeightKg(item.category, item.name);
    return sum + weight * item.quantity;
  }, 0);
  return Math.max(0.5, Math.round(total * 10) / 10);
}

// -------------------------------------------------------------
// Core Nigerian Region / Zone Resolver
// -------------------------------------------------------------
export function resolveShippingZone(
  state: string,
  city: string = ''
): Exclude<ShippingZoneType, 'pau_locker' | 'stockpile' | 'unlisted'> {
  const s = `${state} ${city}`.trim().toLowerCase();
  const stateLower = state.trim().toLowerCase();

  if (stateLower.includes('lagos')) return 'lagos';
  if (SOUTH_WEST_STATES.some((k) => stateLower.includes(k) || s.includes(k))) return 'south_west';
  if (SOUTH_EAST_STATES.some((k) => stateLower.includes(k) || s.includes(k))) return 'south_east';
  if (SOUTH_SOUTH_2_STATES.some((k) => stateLower.includes(k) || s.includes(k))) return 'south_south_2';
  if (SOUTH_SOUTH_1_STATES.some((k) => stateLower.includes(k) || s.includes(k))) return 'south_south_1';
  if (KWARA_STATES.some((k) => stateLower.includes(k) || s.includes(k))) return 'kwara';
  if (FCT_ABUJA_STATES.some((k) => stateLower.includes(k))) return 'fct_abuja';
  return 'northern_states';
}

function matchesKeywordWholeOrPhrase(haystack: string, keyword: string): boolean {
  if (keyword === 'vi' || keyword === 'iba' || keyword === 'iju' || keyword === 'ait') {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(haystack);
  }
  return haystack.includes(keyword);
}

export function resolveLagosDeliveryFeeNaira(locationText: string = ''): {
  amountNaira: number;
  matchedZone: string;
  zoneId: string;
} {
  const text = locationText.toLowerCase();

  for (const zone of LAGOS_AREA_ZONES) {
    for (const kw of zone.keywords) {
      if (matchesKeywordWholeOrPhrase(text, kw)) {
        return { amountNaira: zone.amountNaira, matchedZone: zone.name, zoneId: zone.id };
      }
    }
  }

  // Check VI abbreviation explicitly for Victoria Island / VI
  if (/\bvi\b/i.test(locationText)) {
    return { amountNaira: 4000, matchedZone: 'Island 1', zoneId: 'island-1' };
  }

  return {
    amountNaira: LAGOS_DEFAULT_FEE_NAIRA,
    matchedZone: 'Standard Lagos Delivery',
    zoneId: 'lagos-default',
  };
}

// -------------------------------------------------------------
// Master Shipping Fee Calculation
// -------------------------------------------------------------
export interface ShippingCalculationParams {
  state: string;
  city?: string;
  address?: string;
  subtotalKobo: number;
  totalWeightKg?: number;
  deliveryMethod?: DeliveryMethodOption | string | null;
  freeLagosThresholdKobo?: number;
  dynamicZones?: Array<{
    id: string;
    feeKobo: number;
    freeThresholdKobo: number | null;
    isActive: boolean;
  }>;
}

export interface ShippingCalculationResult {
  zone: ShippingZoneType;
  zoneLabel: string;
  deliveryFeeKobo: number;
  deliveryFeeNaira: number;
  isFreeDelivery: boolean;
  weightKg: number;
  weightBracketLabel: string;
  notes: string;
}

export function calculateOrderShipping({
  state,
  city = '',
  address = '',
  subtotalKobo,
  totalWeightKg = 1.0,
  deliveryMethod = 'standard',
  freeLagosThresholdKobo,
  dynamicZones,
}: ShippingCalculationParams): ShippingCalculationResult {
  const roundedWeight = Math.max(0.5, Math.ceil(totalWeightKg * 2) / 2);
  const methodClean = String(deliveryMethod || 'standard').trim().toLowerCase();

  if (methodClean === 'stockpile') {
    return {
      zone: 'stockpile',
      zoneLabel: 'Stockpiling (Hold up to 2 Months)',
      deliveryFeeKobo: 0,
      deliveryFeeNaira: 0,
      isFreeDelivery: false,
      weightKg: roundedWeight,
      weightBracketLabel: `${roundedWeight} KG`,
      notes: 'You can stockpile your items for up to 2 months. Delivery fee is paid when ready to ship.',
    };
  }

  if (methodClean === 'pau_locker') {
    return {
      zone: 'pau_locker',
      zoneLabel: 'Pan Atlantic University Safe Locker (Cooperative Queens Hostel)',
      deliveryFeeKobo: 250000,
      deliveryFeeNaira: 2500,
      isFreeDelivery: false,
      weightKg: roundedWeight,
      weightBracketLabel: `${roundedWeight} KG`,
      notes: 'Pickup is done the day after your order is placed; delivery to the safe locker takes 1–3 days after pickup.',
    };
  }

  if (methodClean === 'unlisted') {
    return {
      zone: 'unlisted',
      zoneLabel: 'Location Not Listed (Confirm Fee After Checkout)',
      deliveryFeeKobo: 0,
      deliveryFeeNaira: 0,
      isFreeDelivery: false,
      weightKg: roundedWeight,
      weightBracketLabel: `${roundedWeight} KG`,
      notes: 'Contact us after checkout to confirm the delivery fee and dispatch timeline for your area.',
    };
  }

  const findZoneOverride = (id: string) => dynamicZones?.find((z) => z.id === id && z.isActive);
  const zone = resolveShippingZone(state, city);

  if (zone === 'lagos') {
    const locationText = `${city} ${address}`.toLowerCase();
    const { amountNaira, matchedZone } = resolveLagosDeliveryFeeNaira(locationText);
    const effectiveFeeKobo = amountNaira * 100;
    const effectiveFreeThreshold = freeLagosThresholdKobo ?? LAGOS_FREE_DELIVERY_THRESHOLD_KOBO;

    if (effectiveFreeThreshold > 0 && subtotalKobo >= effectiveFreeThreshold) {
      const threshNaira = Math.round(effectiveFreeThreshold / 100).toLocaleString();
      return {
        zone: 'lagos',
        zoneLabel: `Lagos — ${matchedZone} (Free Delivery)`,
        deliveryFeeKobo: 0,
        deliveryFeeNaira: 0,
        isFreeDelivery: true,
        weightKg: roundedWeight,
        weightBracketLabel: `${roundedWeight} KG`,
        notes: `Qualifies for Free Lagos Delivery (Orders ₦${threshNaira}+). ${LAGOS_DISPATCH_NOTE}`,
      };
    }

    return {
      zone: 'lagos',
      zoneLabel: `Lagos — ${matchedZone}`,
      deliveryFeeKobo: effectiveFeeKobo,
      deliveryFeeNaira: Math.round(effectiveFeeKobo / 100),
      isFreeDelivery: false,
      weightKg: roundedWeight,
      weightBracketLabel: `${roundedWeight} KG`,
      notes: LAGOS_DISPATCH_NOTE,
    };
  }

  const regionalMap: Record<
    Exclude<ShippingZoneType, 'lagos' | 'pau_locker' | 'stockpile' | 'unlisted'>,
    { label: string; feeNaira: number; dynamicId?: string }
  > = {
    south_west: { label: 'South West Home Delivery', feeNaira: 5000, dynamicId: 'zone-southwest' },
    south_east: { label: 'South East Home Delivery', feeNaira: 6000 },
    south_south_1: { label: 'South South Home Delivery 1 (Bayelsa / Delta / Edo / Rivers)', feeNaira: 6000 },
    south_south_2: { label: 'South South Home Delivery 2 (Akwa Ibom / Cross River)', feeNaira: 7000 },
    kwara: { label: 'Kwara State Home Delivery', feeNaira: 6000 },
    fct_abuja: { label: 'FCT (Abuja) Home Delivery', feeNaira: 6500 },
    northern_states: { label: 'Northern States — Interstate Home Delivery', feeNaira: 6500 },
  };

  const regionCfg = regionalMap[zone];
  const dynamicMatch = regionCfg.dynamicId ? findZoneOverride(regionCfg.dynamicId) : undefined;
  const effectiveFeeKobo = dynamicMatch ? dynamicMatch.feeKobo : regionCfg.feeNaira * 100;

  return {
    zone,
    zoneLabel: regionCfg.label,
    deliveryFeeKobo: effectiveFeeKobo,
    deliveryFeeNaira: Math.round(effectiveFeeKobo / 100),
    isFreeDelivery: false,
    weightKg: roundedWeight,
    weightBracketLabel: `${roundedWeight} KG`,
    notes: INTERSTATE_DISPATCH_NOTE,
  };
}

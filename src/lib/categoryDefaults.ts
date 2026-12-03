import type { StoreCategory } from './types';

export const DEFAULT_STORE_CATEGORIES: StoreCategory[] = [
  {
    slug: 'tees',
    name: 'Tees & Tops',
    shortLabel: 'Tees',
    tag: '[ HEAVYWEIGHT / 280 GSM ]',
    title: 'Tees & Graphic Tops',
    description:
      'Structured 280 GSM combed cotton tees, Palestine Kuffi editions, and signature split-hem streetwear tops.',
    imageUrl: '/assets/products/deendrip-vt-shirt-black.jpeg',
    sortOrder: 1,
    isActive: true,
    showOnHome: true,
  },
  {
    slug: 'jalabs-gowns',
    name: 'Jalabs & Gowns',
    shortLabel: 'Jalabs',
    tag: '[ MODEST / ATELIER & BESPOKE ]',
    title: 'Jalabs & Gowns',
    description:
      'Elongated Sahari hooded jalabs, custom-made atelier jalabiyas, and flowing modest silhouettes crafted with luxury drape.',
    imageUrl: '/assets/products/hoodie-jalab-brown.jpeg',
    sortOrder: 2,
    isActive: true,
    showOnHome: true,
  },
  {
    slug: 'hoodies-sweaters',
    name: 'Hoodies & Sweaters',
    shortLabel: 'Hoodies',
    tag: '[ HEAVYWEIGHT / BRUSHED FLEECE ]',
    title: 'Hoodies & Sweaters',
    description:
      '380–450 GSM heavyweight drop-shoulder hoodies, structured crewnecks, and everyday brushed fleece essentials.',
    imageUrl: '/assets/products/hoodie-essential-front.jpeg',
    sortOrder: 3,
    isActive: true,
    showOnHome: true,
  },
  {
    slug: 'trousers',
    name: 'Trousers & Pants',
    shortLabel: 'Pants',
    tag: '[ TACTICAL / DENIM & CARGO ]',
    title: 'Trousers & Pants',
    description:
      'Multi-pocket denim cargo trousers, relaxed wide-leg street pants, and tailored everyday bottoms.',
    imageUrl: '/assets/products/multi-colored-jean-cargo-pants.jpeg',
    sortOrder: 4,
    isActive: true,
    showOnHome: true,
  },
  {
    slug: 'caps',
    name: 'Caps & Headwear',
    shortLabel: 'Caps',
    tag: '[ HEADWEAR / SIGNATURE ]',
    title: 'Caps & Headwear',
    description:
      'High-crown foam truckers, 3D puff embroidered snapbacks, and honeycomb baseball headwear.',
    imageUrl: '/assets/products/multi-colored-foam-truckers.jpg',
    sortOrder: 5,
    isActive: true,
    showOnHome: true,
  },
  {
    slug: 'shirts',
    name: 'Shirts & Jerseys',
    shortLabel: 'Shirts',
    tag: '[ HERITAGE / STATEMENT ]',
    title: 'Shirts & Jerseys',
    description:
      'Statement button-down heritage Kuffiyeh shirts, relaxed resort silhouettes, and heavyweight baseball jerseys.',
    imageUrl: '/assets/products/palestine-kuffi-shirt-orange-frnt.jpeg',
    sortOrder: 6,
    isActive: true,
    showOnHome: true,
  },
];

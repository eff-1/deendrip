import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/checkout',
          '/order/',
          '/orders',
          '/reset-password',
          '/unsubscribe',
          '/wishlist',
          '/admin',
          '/dashboard',
          '/administrator',
          '/backend',
        ],
      },
    ],
    sitemap: 'https://deendrip.shop/sitemap.xml',
  };
}

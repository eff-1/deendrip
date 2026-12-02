import type { MetadataRoute } from 'next';

const PRIVATE_DISALLOW = [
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
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/shop', '/products/', '/collections/', '/vouchers', '/shipping', '/faq', '/about', '/llms.txt'],
        disallow: PRIVATE_DISALLOW,
      },
      {
        userAgent: [
          'Googlebot',
          'Googlebot-Image',
          'Bingbot',
          'GPTBot',
          'OAI-SearchBot',
          'ChatGPT-User',
          'Google-Extended',
          'PerplexityBot',
          'ClaudeBot',
          'Applebot-Extended',
        ],
        allow: '/',
        disallow: PRIVATE_DISALLOW,
      },
    ],
    host: 'https://deendrip.shop',
    sitemap: 'https://deendrip.shop/sitemap.xml',
  };
}

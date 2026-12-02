import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Deen Drip — Official Store',
    short_name: 'Deen Drip',
    description:
      'Official online store of Deen Drip (deendrip.shop). Contemporary Muslim-inspired streetwear & heavyweight apparel designed in Lagos, Nigeria.',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      {
        src: '/icon-48.png?v=20261202',
        sizes: '48x48',
        type: 'image/png',
      },
      {
        src: '/icon-96.png?v=20261202',
        sizes: '96x96',
        type: 'image/png',
      },
      {
        src: '/icon-192.png?v=20261202',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icon-512.png?v=20261202',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}

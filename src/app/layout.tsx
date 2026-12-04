import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/context/ThemeContext';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

const SITE_URL = 'https://deendrip.shop';
const GOOGLE_VERIFICATION =
  process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || process.env.GOOGLE_SITE_VERIFICATION;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: 'Deen Drip',
  title: {
    default: 'Deen Drip — Official Store | Faith-Driven Streetwear & Apparel Nigeria',
    template: '%s | Deen Drip Official',
  },
  description:
    'Shop the official Deen Drip online store (deendrip.shop). Contemporary faith-driven Muslim streetwear, 280GSM heavyweight graphic tees, jerseys, cargo pants, and truckers designed in Lagos, Nigeria with nationwide delivery.',
  keywords: [
    'Deen Drip',
    'DeenDrip',
    'deendrip.shop',
    'Deen Drip official store',
    'Deen Drip clothing',
    'Deen Drip Nigeria',
    'Deen Drip Lagos',
    'Muslim streetwear',
    'Islamic streetwear Nigeria',
    'faith-driven streetwear',
    'modest streetwear',
    'Nigerian streetwear brand',
    'heavyweight graphic tees Lagos',
    'Deen Drip caps',
    'Deen Drip cargo pants',
  ],
  authors: [{ name: 'Deen Drip', url: SITE_URL }],
  creator: 'Deen Drip',
  publisher: 'Deen Drip',
  category: 'fashion',
  alternates: {
    canonical: SITE_URL,
  },
  icons: {
    icon: [
      { url: '/favicon.ico?v=20261202', sizes: '48x48', type: 'image/x-icon' },
      { url: '/icon-48.png?v=20261202', sizes: '48x48', type: 'image/png' },
      { url: '/icon-96.png?v=20261202', sizes: '96x96', type: 'image/png' },
      { url: '/icon-192.png?v=20261202', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png?v=20261202', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: [{ url: '/favicon.ico?v=20261202' }],
    apple: [{ url: '/apple-touch-icon.png?v=20261202', sizes: '180x180', type: 'image/png' }],
  },
  manifest: '/manifest.webmanifest',
  ...(GOOGLE_VERIFICATION
    ? {
        verification: {
          google: GOOGLE_VERIFICATION,
        },
      }
    : {}),
  openGraph: {
    title: 'Deen Drip — Official Store | Faith-Driven Streetwear Nigeria',
    description:
      'Official online flagship of Deen Drip (deendrip.shop). Premium Muslim-inspired streetwear, heavyweight tees, jerseys, and cargo essentials crafted in Nigeria.',
    url: SITE_URL,
    siteName: 'Deen Drip',
    locale: 'en_NG',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Deen Drip — Official Store | Faith-Driven Streetwear',
    description:
      'Official online flagship of Deen Drip (deendrip.shop). Heavyweight faith-driven streetwear designed in Lagos, Nigeria.',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const brandKnowledgeGraphJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['OnlineStore', 'ClothingStore', 'Brand'],
        '@id': `${SITE_URL}/#organization`,
        name: 'Deen Drip',
        alternateName: [
          'DeenDrip',
          'Deen Drip Clothing',
          'Deen Drip Official',
          'Deen Drip Nigeria',
          'deendrip.shop',
        ],
        url: SITE_URL,
        logo: {
          '@type': 'ImageObject',
          url: `${SITE_URL}/icon-512.png`,
          width: 512,
          height: 512,
        },
        image: `${SITE_URL}/opengraph-image.png`,
        description:
          'Official online flagship of Deen Drip. Contemporary Muslim-inspired faith streetwear, heavyweight tees, baseball jerseys, denim cargo pants, and custom caps designed in Lagos, Nigeria.',
        email: 'orders@deendrip.shop',
        currenciesAccepted: 'NGN',
        paymentAccepted: 'Card, Bank Transfer, USSD, Paystack',
        priceRange: '₦₦',
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Lagos',
          addressRegion: 'Lagos State',
          addressCountry: 'NG',
        },
        areaServed: [
          { '@type': 'Country', name: 'Nigeria' },
          { '@type': 'Place', name: 'Worldwide' },
        ],
        sameAs: [
          'https://www.instagram.com/deendripclothing',
          'https://www.tiktok.com/@deendrip_clothing',
        ],
        contactPoint: {
          '@type': 'ContactPoint',
          email: 'orders@deendrip.shop',
          contactType: 'customer service',
          areaServed: 'NG',
          availableLanguage: ['en'],
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        name: 'Deen Drip',
        alternateName: ['DeenDrip', 'Deen Drip Official Store', 'deendrip.shop'],
        publisher: {
          '@id': `${SITE_URL}/#organization`,
        },
        inLanguage: 'en-NG',
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${SITE_URL}/shop?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };

  return (
    <html
      lang="en-NG"
      data-theme="light"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(brandKnowledgeGraphJsonLd) }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var stored = localStorage.getItem('deendrip_theme_v1');
                  if (stored === 'dark') {
                    document.documentElement.setAttribute('data-theme', 'dark');
                  } else {
                    document.documentElement.setAttribute('data-theme', 'light');
                  }
                  if (
                    window.location.pathname === '/' &&
                    !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
                    sessionStorage.getItem('deendrip_welcome_seen_v3') !== '1' &&
                    window.location.search.indexOf('google_auth') === -1 &&
                    window.location.search.indexOf('google_error') === -1 &&
                    window.location.search.indexOf('code=') === -1 &&
                    window.location.search.indexOf('signin=') === -1
                  ) {
                    document.documentElement.setAttribute('data-welcome-pending', '1');
                  }
                } catch(e) {}
              })();
            `,
          }}
        />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}

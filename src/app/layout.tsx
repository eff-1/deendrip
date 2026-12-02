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

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Deen Drip | Faith-Driven Streetwear & Apparel',
    template: '%s | Deen Drip',
  },
  description:
    'Contemporary Muslim-inspired streetwear intertwining faith, cultural identity, and premium heavyweight construction. Designed in Nigeria for the worldwide movement.',
  keywords: [
    'Deen Drip',
    'streetwear',
    'Muslim streetwear',
    'faith fashion',
    'Lagos fashion',
    'heavyweight tee',
    'caps',
    'Islamic streetwear',
    'Nigerian streetwear',
  ],
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    title: 'Deen Drip | Faith-Driven Streetwear',
    description:
      'Contemporary apparel grounded in identity, faith, and heavyweight street craft. Ships across Nigeria & worldwide.',
    url: SITE_URL,
    siteName: 'Deen Drip',
    locale: 'en_NG',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Deen Drip | Faith-Driven Streetwear',
    description:
      'Contemporary apparel grounded in identity, faith, and heavyweight street craft.',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const organizationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Deen Drip',
    url: SITE_URL,
    logo: `${SITE_URL}/icon.png`,
    sameAs: [
      'https://www.instagram.com/deendripclothing',
      'https://www.tiktok.com/@deendrip_clothing',
    ],
    contactPoint: {
      '@type': 'ContactPoint',
      email: 'orders@deendrip.shop',
      contactType: 'customer service',
      areaServed: 'NG',
    },
  };

  return (
    <html
      lang="en"
      data-theme="light"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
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

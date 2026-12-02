import React from 'react';
import { CartProvider } from '@/context/CartContext';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import CartDrawer from '@/components/CartDrawer';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import CustomerOnboardingPrompt from '@/components/CustomerOnboardingPrompt';

export default function StorefrontLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <CartProvider>
      <Navbar />
      <CartDrawer />
      <main style={{ flexGrow: 1 }}>{children}</main>
      <Footer />
      <CustomerOnboardingPrompt />
      <CookieConsentBanner />
    </CartProvider>
  );
}

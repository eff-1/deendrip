import React from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getProductsAsync } from '@/lib/db';
import ProductDetailClient from './ProductDetailClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const allProducts = await getProductsAsync({ publishedOnly: true });
  const product = allProducts.find(p => p.slug === slug);

  if (!product) {
    return {
      title: 'Product Not Found | Deen Drip',
    };
  }

  const primaryImage = product.images.find(img => img.isPrimary) || product.images[0];
  const ogImgUrl = primaryImage && !primaryImage.imageUrl.startsWith('data:') ? primaryImage.imageUrl : undefined;

  return {
    title: `${product.name} | Streetwear`,
    description: product.description.slice(0, 160),
    alternates: {
      canonical: `https://deendrip.shop/products/${product.slug}`,
    },
    openGraph: {
      title: `${product.name} | Deen Drip`,
      description: product.description.slice(0, 160),
      url: `https://deendrip.shop/products/${product.slug}`,
      images: ogImgUrl ? [{ url: ogImgUrl, alt: product.name }] : [],
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const allProducts = await getProductsAsync({ publishedOnly: true });
  const product = allProducts.find(p => p.slug === slug);

  if (!product) {
    notFound();
  }

  // Get similar products: prefer same category first, then fill with other authentic drops
  const sameCategory = allProducts.filter(p => p.id !== product.id && p.category === product.category);
  const otherProducts = allProducts.filter(p => p.id !== product.id && p.category !== product.category);
  const similarProducts = [...sameCategory, ...otherProducts].slice(0, 8);

  const totalStock = product.variants.reduce((sum, v) => sum + v.stockQuantity, 0);
  const primaryImage = product.images.find(img => img.isPrimary) || product.images[0];
  const absoluteImgUrl =
    primaryImage && !primaryImage.imageUrl.startsWith('data:')
      ? `https://deendrip.shop${primaryImage.imageUrl.startsWith('/') ? '' : '/'}${primaryImage.imageUrl}`
      : 'https://deendrip.shop/opengraph-image.png';

  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description,
    image: [absoluteImgUrl],
    sku: product.variants[0]?.sku || product.slug,
    brand: {
      '@type': 'Brand',
      name: 'Deen Drip',
    },
    offers: {
      '@type': 'Offer',
      url: `https://deendrip.shop/products/${product.slug}`,
      priceCurrency: 'NGN',
      price: Math.round(product.priceKobo / 100),
      availability: totalStock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }}
      />
      <ProductDetailClient product={product} similarProducts={similarProducts} />
    </>
  );
}

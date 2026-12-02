import React from 'react';
import Link from 'next/link';

export const metadata = {
  title: 'Shipping & Delivery Policy | Deen Drip',
  description:
    'Deen Drip Lagos intra-city zones, nationwide Nigerian interstate home delivery fees, Pan Atlantic University Safe Locker, and stockpiling options.',
};

const LAGOS_RATES: Array<{ zone: string; areas: string; fee: string }> = [
  {
    zone: 'Within Surulere',
    areas:
      'Aguda, Alaka, Bode Thomas, Eric Moore, Ijesha, Itire, Lawanson, Masha, Ojuelegba, Orile Surulere, Shitta, Stadium, Adeniran Ogunsanya, Ogunlana Drive, Akerele',
    fee: '₦1,500',
  },
  {
    zone: 'Lagos Mainland 1',
    areas:
      'Oshodi, Isolo, Ajao Estate, Costain, Yaba, Unilag, Bariga, Okota, Amuwo Odofin, Mushin, Fadeyi, Oyingbo, Ilupeju, Obanikoro, Shomolu',
    fee: '₦3,000',
  },
  {
    zone: 'Festac',
    areas: 'Festac Town corridor',
    fee: '₦3,500',
  },
  {
    zone: 'Lagos Mainland 2',
    areas: 'Oregun, Gbagada, Ogudu, Maryland, Ojota',
    fee: '₦3,500',
  },
  {
    zone: 'Lagos Mainland 3',
    areas:
      'Ikeja GRA, Ogba, Allen, Airport, Alausa, Opebi, Anthony, Computer Village, Satellite, Mazamaza, Ejigbo, Isheri Osun, Akowonjo',
    fee: '₦3,500',
  },
  {
    zone: 'Lagos Mainland 4',
    areas:
      'Fagba, Idimu, Mangoro, Agege, Egbeda, Omole, Ipaja, Magodo, Igando, Ikotun, Ijegun, Ketu, Dopemu, Apapa, Ajegunle, Isheri',
    fee: '₦4,000',
  },
  {
    zone: 'Lagos Mainland 5',
    areas: 'Iju, Abule Egba, LASU, Isashi, Iba, Ojodu, Ayobo, Mile 12, Command, Iyana Ekoro, Alakuko',
    fee: '₦4,500',
  },
  {
    zone: 'Ijaiye / Alagbado / Opic',
    areas: 'Ijaiye, Alagbado, Irawo, Kola AIT, Opic',
    fee: '₦5,000',
  },
  {
    zone: 'Owode / Ikorodu Garage',
    areas: 'Owode, Ogolonto, Ikorodu Garage, Odogunyan, Ojokoro',
    fee: '₦5,000',
  },
  {
    zone: 'Itamaga / Ijede / Ikorodu',
    areas: 'Itamaga, Ijede, Elepe, Laspotech, Ikorodu',
    fee: '₦6,000',
  },
  {
    zone: 'Iyana Era / Ijanikin / Agbara',
    areas: 'Iyana Era, Ijanikin, Agbara',
    fee: '₦6,500',
  },
  {
    zone: 'Island 1',
    areas: 'Marina, Ikoyi, Victoria Island (VI), Oniru',
    fee: '₦4,000',
  },
  {
    zone: 'Island 2',
    areas: 'Lekki Phase 1, Osapa, Ologolo, Agungi, Idado, Igbo Efon, Jakande Lekki, Alpha Beach',
    fee: '₦4,500',
  },
  {
    zone: 'Island 3',
    areas: 'Ikota, VGC, Chevron, Orchid, Lekki County',
    fee: '₦4,500',
  },
  {
    zone: 'Island 4',
    areas: 'Ajah, Badore, Sangotedo, Langbasa, Addo Road',
    fee: '₦6,000',
  },
  {
    zone: 'Abijo / Awoyaya',
    areas: 'Abijo, Awoyaya',
    fee: '₦6,000',
  },
];

const INTERSTATE_RATES: Array<{ region: string; states: string; fee: string }> = [
  { region: 'South West Home Delivery', states: 'Ekiti, Ogun, Ondo, Osun, Oyo', fee: '₦5,000' },
  { region: 'South East Home Delivery', states: 'Abia, Anambra, Ebonyi, Enugu, Imo', fee: '₦6,000' },
  { region: 'South South Home Delivery 1', states: 'Bayelsa, Delta, Edo, Rivers', fee: '₦6,000' },
  { region: 'South South Home Delivery 2', states: 'Akwa Ibom, Cross River', fee: '₦7,000' },
  { region: 'Kwara State Home Delivery', states: 'Kwara State', fee: '₦6,000' },
  { region: 'FCT (Abuja) Home Delivery', states: 'Federal Capital Territory (Abuja)', fee: '₦6,500' },
  {
    region: 'Northern States — Interstate Home Delivery',
    states:
      'Adamawa, Bauchi, Benue, Borno, Gombe, Jigawa, Kaduna, Kano, Katsina, Kebbi, Kogi, Nasarawa, Niger, Plateau, Sokoto, Taraba, Yobe, Zamfara',
    fee: '₦6,500',
  },
];

export default function ShippingPage() {
  return (
    <div style={{ minHeight: '80vh', backgroundColor: 'var(--bg-primary)', padding: 'var(--space-12) 0 var(--space-20) 0' }}>
      <div className="container" style={{ maxWidth: '920px' }}>
        <span className="section-tag">[ FULFILLMENT &amp; LOGISTICS ]</span>
        <h1 style={{ fontSize: 'clamp(2rem, 4vw, 3rem)', fontWeight: 900, textTransform: 'uppercase', marginBottom: 'var(--space-4)' }}>
          Shipping &amp; Delivery
        </h1>

        <div style={{ padding: 'var(--space-4) var(--space-6)', backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--border-light)', borderRadius: 'var(--radius-xs)', marginBottom: 'var(--space-8)', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
          <strong>Lagos Hub Dispatch:</strong> Delivery within Lagos takes <strong>24–72 hours</strong> depending on when the order is placed. Orders placed Friday–Sunday are delivered on Tuesday (except in special cases). Free Lagos delivery applies on orders above ₦120,000.
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-10)', color: 'var(--text-secondary)', lineHeight: '1.7' }}>
          {/* Section 1: Within Lagos */}
          <section>
            <h2 style={{ fontSize: '1.35rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
              1. Within Lagos Delivery Zones
            </h2>
            <div style={{ overflowX: 'auto', marginTop: '0.75rem', marginBottom: '0.75rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.86rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-light)', color: 'var(--text-primary)' }}>
                    <th style={{ padding: '10px 12px' }}>Zone</th>
                    <th style={{ padding: '10px 12px' }}>Coverage Areas</th>
                    <th style={{ padding: '10px 12px' }}>Fee</th>
                  </tr>
                </thead>
                <tbody>
                  {LAGOS_RATES.map((row) => (
                    <tr key={row.zone} style={{ borderBottom: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>{row.zone}</td>
                      <td style={{ padding: '10px 12px' }}>{row.areas}</td>
                      <td style={{ padding: '10px 12px', color: 'var(--accent-primary)', fontWeight: 700, whiteSpace: 'nowrap' }}>{row.fee}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 2: Interstate Home Delivery */}
          <section>
            <h2 style={{ fontSize: '1.35rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
              2. Nationwide Interstate Home Delivery
            </h2>
            <p style={{ marginBottom: '0.75rem' }}>
              Delivery outside Lagos typically takes <strong>2–5 working days</strong> after pickup by the logistics company.
            </p>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.86rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-light)', color: 'var(--text-primary)' }}>
                    <th style={{ padding: '10px 12px' }}>Region</th>
                    <th style={{ padding: '10px 12px' }}>States Covered</th>
                    <th style={{ padding: '10px 12px' }}>Fee</th>
                  </tr>
                </thead>
                <tbody>
                  {INTERSTATE_RATES.map((row) => (
                    <tr key={row.region} style={{ borderBottom: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--text-primary)' }}>{row.region}</td>
                      <td style={{ padding: '10px 12px' }}>{row.states}</td>
                      <td style={{ padding: '10px 12px', color: 'var(--accent-primary)', fontWeight: 700, whiteSpace: 'nowrap' }}>{row.fee}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 3: Special Fulfillment Options */}
          <section>
            <h2 style={{ fontSize: '1.35rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
              3. Stockpiling, Campus Safe Locker &amp; Unlisted Locations
            </h2>
            <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingLeft: '1.25rem' }}>
              <li>
                <strong>Stockpiling (₦0.00 at checkout):</strong> Hold your items securely for up to <strong>2 months</strong> and combine orders before requesting dispatch. Delivery fee is paid when ready to ship.
              </li>
              <li>
                <strong>Pan Atlantic University Safe Locker — Cooperative Queens Hostel (₦2,500):</strong> Pickup occurs the day after your order is placed; safe locker delivery arrives within 1–3 days after pickup.
              </li>
              <li>
                <strong>Location Not Listed? (₦0.00 at checkout):</strong> Select this option at checkout if your area is outside the listed corridors and contact us at{' '}
                <a href="mailto:orders@deendrip.shop" style={{ color: 'var(--accent-primary)', fontWeight: 700 }}>
                  orders@deendrip.shop
                </a>{' '}
                after checkout to confirm delivery fee &amp; timeline.
              </li>
            </ul>
          </section>

          <div style={{ marginTop: 'var(--space-4)', borderTop: '1px solid var(--border-light)', paddingTop: 'var(--space-6)' }}>
            <p>Have a question about an active dispatch or stockpiled items?</p>
            <Link href="/contact" className="btn btn-outline-sky btn-sm" style={{ marginTop: '0.5rem' }}>
              Contact Dispatch Support ↗
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

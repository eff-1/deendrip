import Link from 'next/link';

export default function NotFound() {
  return (
    <div
      style={{
        minHeight: '70vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        padding: '3rem 1.5rem',
        backgroundColor: 'var(--bg-primary)',
        color: 'var(--text-primary)',
      }}
    >
      <p
        style={{
          fontSize: '0.76rem',
          fontWeight: 800,
          letterSpacing: '0.16em',
          textTransform: 'uppercase',
          color: 'var(--accent-primary)',
          marginBottom: '0.75rem',
        }}
      >
        404 · Page Not Found
      </p>
      <h1
        style={{
          fontSize: 'clamp(1.75rem, 4vw, 2.75rem)',
          fontWeight: 900,
          marginBottom: '0.75rem',
        }}
      >
        This route does not exist.
      </h1>
      <p
        style={{
          maxWidth: '420px',
          fontSize: '0.95rem',
          color: 'var(--text-secondary)',
          marginBottom: '1.75rem',
        }}
      >
        The page you requested may have been moved or is unavailable.
      </p>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <Link
          href="/"
          style={{
            padding: '0.75rem 1.4rem',
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-primary)',
            borderRadius: '6px',
            fontWeight: 700,
            fontSize: '0.86rem',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
          }}
        >
          Back to Home
        </Link>
        <Link
          href="/shop"
          style={{
            padding: '0.75rem 1.4rem',
            border: '1px solid var(--border-strong)',
            borderRadius: '6px',
            fontWeight: 700,
            fontSize: '0.86rem',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
          }}
        >
          Browse Shop
        </Link>
      </div>
    </div>
  );
}

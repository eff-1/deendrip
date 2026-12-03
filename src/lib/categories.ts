import { getDb } from './db';
import { getTursoClient } from './turso';
import { DEFAULT_STORE_CATEGORIES } from './categoryDefaults';
import type { StoreCategory } from './types';

export { DEFAULT_STORE_CATEGORIES };

let localCategoryInitialized = false;
let tursoCategoryInitialized = false;

const CREATE_CATEGORIES_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS store_categories (
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    short_label TEXT NOT NULL,
    tag TEXT NOT NULL DEFAULT '[ COLLECTION ]',
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '/assets/products/deendrip-vt-shirt-black.jpeg',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    show_on_home INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  )
`;

function mapRowToCategory(r: Record<string, unknown>): StoreCategory {
  const name = String(r.name || 'Collection');
  return {
    slug: String(r.slug || '').trim().toLowerCase(),
    name,
    shortLabel: String(r.short_label || name.split(' ')[0] || name),
    tag: String(r.tag || `[ ${name.toUpperCase()} ]`),
    title: String(r.title || name),
    description: String(r.description || ''),
    imageUrl: String(r.image_url || '/assets/products/deendrip-vt-shirt-black.jpeg'),
    sortOrder: Number(r.sort_order ?? 0),
    isActive: Number(r.is_active ?? 1) === 1,
    showOnHome: Number(r.show_on_home ?? 1) === 1,
  };
}

export function ensureLocalCategoriesSchemaSync(): void {
  if (localCategoryInitialized) return;
  const db = getDb();
  db.exec(CREATE_CATEGORIES_TABLE_SQL);

  const count = (db.prepare('SELECT COUNT(*) as c FROM store_categories').get() as { c: number }).c;
  const now = new Date().toISOString();
  if (count === 0) {
    const ins = db.prepare(`
      INSERT OR IGNORE INTO store_categories (
        slug, name, short_label, tag, title, description, image_url, sort_order, is_active, show_on_home, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of DEFAULT_STORE_CATEGORIES) {
      ins.run(
        c.slug,
        c.name,
        c.shortLabel,
        c.tag,
        c.title,
        c.description,
        c.imageUrl,
        c.sortOrder,
        c.isActive ? 1 : 0,
        c.showOnHome ? 1 : 0,
        now
      );
    }
  }

  // Split legacy combined 'hoodies-polos' products cleanly into 'jalabs-gowns' vs 'hoodies-sweaters'
  try {
    db.prepare(`
      UPDATE products
      SET category = 'jalabs-gowns'
      WHERE category = 'hoodies-polos'
        AND (LOWER(name) LIKE '%jalab%' OR LOWER(name) LIKE '%gown%' OR LOWER(slug) LIKE '%jalab%' OR LOWER(name) LIKE '%kaftan%' OR LOWER(name) LIKE '%abaya%')
    `).run();

    db.prepare(`
      UPDATE products
      SET category = 'hoodies-sweaters'
      WHERE category = 'hoodies-polos'
    `).run();
  } catch {}

  localCategoryInitialized = true;
}

export async function ensureCategoriesSchemaAsync(): Promise<void> {
  ensureLocalCategoriesSchemaSync();

  if (tursoCategoryInitialized) return;
  const turso = getTursoClient();
  if (!turso) {
    tursoCategoryInitialized = true;
    return;
  }

  try {
    await turso.execute(CREATE_CATEGORIES_TABLE_SQL);
    const rs = await turso.execute('SELECT COUNT(*) as c FROM store_categories');
    const count = Number(rs.rows[0]?.c || 0);
    const now = new Date().toISOString();

    if (count === 0) {
      for (const c of DEFAULT_STORE_CATEGORIES) {
        await turso.execute({
          sql: `INSERT OR IGNORE INTO store_categories (
                  slug, name, short_label, tag, title, description, image_url, sort_order, is_active, show_on_home, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            c.slug,
            c.name,
            c.shortLabel,
            c.tag,
            c.title,
            c.description,
            c.imageUrl,
            c.sortOrder,
            c.isActive ? 1 : 0,
            c.showOnHome ? 1 : 0,
            now,
          ],
        });
      }
    }

    // Migrate legacy combined 'hoodies-polos' products in Turso cleanly into 'jalabs-gowns' & 'hoodies-sweaters'
    await turso
      .execute(`
        UPDATE products
        SET category = 'jalabs-gowns'
        WHERE category = 'hoodies-polos'
          AND (LOWER(name) LIKE '%jalab%' OR LOWER(name) LIKE '%gown%' OR LOWER(slug) LIKE '%jalab%' OR LOWER(name) LIKE '%kaftan%' OR LOWER(name) LIKE '%abaya%')
      `)
      .catch(() => {});

    await turso
      .execute(`
        UPDATE products
        SET category = 'hoodies-sweaters'
        WHERE category = 'hoodies-polos'
      `)
      .catch(() => {});

    tursoCategoryInitialized = true;
  } catch (err) {
    console.warn('Could not initialize Turso store_categories:', err);
  }
}

export async function getCategoriesAsync(options?: {
  activeOnly?: boolean;
  homeOnly?: boolean;
}): Promise<StoreCategory[]> {
  await ensureCategoriesSchemaAsync();
  const turso = getTursoClient();

  let list: StoreCategory[] = [];
  if (turso) {
    try {
      const rs = await turso.execute(
        'SELECT * FROM store_categories ORDER BY sort_order ASC, name ASC'
      );
      if (rs.rows.length > 0) {
        list = rs.rows.map((r) => mapRowToCategory(r as unknown as Record<string, unknown>));
      }
    } catch {}
  }

  if (list.length === 0) {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM store_categories ORDER BY sort_order ASC, name ASC')
      .all() as Array<Record<string, unknown>>;
    list = rows.length > 0 ? rows.map(mapRowToCategory) : [...DEFAULT_STORE_CATEGORIES];
  }

  if (options?.activeOnly) {
    list = list.filter((c) => c.isActive);
  }
  if (options?.homeOnly) {
    list = list.filter((c) => c.showOnHome);
  }
  return list;
}

export async function upsertCategoryAsync(input: {
  slug: string;
  name: string;
  shortLabel?: string;
  tag?: string;
  title?: string;
  description?: string;
  imageUrl?: string;
  sortOrder?: number;
  isActive?: boolean;
  showOnHome?: boolean;
}): Promise<StoreCategory> {
  await ensureCategoriesSchemaAsync();
  const cleanSlug = input.slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/(^-|-$)/g, '');

  if (!cleanSlug) {
    throw new Error('Category slug is required.');
  }

  const name = input.name.trim();
  const shortLabel = (input.shortLabel || name.split(/[&\s]+/)[0] || name).trim().slice(0, 24);
  const tag = (input.tag || `[ ${name.toUpperCase()} ]`).trim().slice(0, 60);
  const title = (input.title || name).trim().slice(0, 90);
  const description = (input.description || `${name} collection by Deen Drip.`).trim().slice(0, 320);
  const imageUrl = (input.imageUrl || '/assets/products/deendrip-vt-shirt-black.jpeg').trim();
  const sortOrder = Number.isFinite(Number(input.sortOrder)) ? Math.round(Number(input.sortOrder)) : 10;
  const isActive = input.isActive !== false;
  const showOnHome = input.showOnHome !== false;
  const now = new Date().toISOString();

  const db = getDb();
  const sql = `
    INSERT INTO store_categories (
      slug, name, short_label, tag, title, description, image_url, sort_order, is_active, show_on_home, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET
      name = excluded.name,
      short_label = excluded.short_label,
      tag = excluded.tag,
      title = excluded.title,
      description = excluded.description,
      image_url = excluded.image_url,
      sort_order = excluded.sort_order,
      is_active = excluded.is_active,
      show_on_home = excluded.show_on_home,
      updated_at = excluded.updated_at
  `;
  const args = [
    cleanSlug,
    name,
    shortLabel,
    tag,
    title,
    description,
    imageUrl,
    sortOrder,
    isActive ? 1 : 0,
    showOnHome ? 1 : 0,
    now,
  ];

  db.prepare(sql).run(...args);

  const turso = getTursoClient();
  if (turso) {
    await turso.execute({ sql, args });
  }

  return {
    slug: cleanSlug,
    name,
    shortLabel,
    tag,
    title,
    description,
    imageUrl,
    sortOrder,
    isActive,
    showOnHome,
  };
}

export async function deleteCategoryAsync(
  slug: string,
  reassignToSlug?: string
): Promise<{ deleted: boolean; error?: string; productCount?: number }> {
  await ensureCategoriesSchemaAsync();
  const cleanSlug = slug.trim().toLowerCase();
  const db = getDb();
  const turso = getTursoClient();

  let prodCount = (
    db.prepare('SELECT COUNT(*) as c FROM products WHERE category = ?').get(cleanSlug) as { c: number }
  ).c;

  if (turso) {
    const rs = await turso
      .execute({ sql: 'SELECT COUNT(*) as c FROM products WHERE category = ?', args: [cleanSlug] })
      .catch(() => ({ rows: [{ c: prodCount }] }));
    prodCount = Math.max(prodCount, Number(rs.rows[0]?.c || 0));
  }

  if (prodCount > 0) {
    if (!reassignToSlug || reassignToSlug === cleanSlug) {
      return {
        deleted: false,
        productCount: prodCount,
        error: `${prodCount} product(s) currently belong to this category. Move them first or toggle the category hidden instead.`,
      };
    }
    const target = reassignToSlug.trim().toLowerCase();
    db.prepare('UPDATE products SET category = ? WHERE category = ?').run(target, cleanSlug);
    if (turso) {
      await turso.execute({
        sql: 'UPDATE products SET category = ? WHERE category = ?',
        args: [target, cleanSlug],
      });
    }
  }

  db.prepare('DELETE FROM store_categories WHERE slug = ?').run(cleanSlug);
  if (turso) {
    await turso.execute({ sql: 'DELETE FROM store_categories WHERE slug = ?', args: [cleanSlug] });
  }

  return { deleted: true };
}

export function formatCategoryDisplayName(
  slug: string,
  categories?: StoreCategory[]
): string {
  const found = (categories || DEFAULT_STORE_CATEGORIES).find((c) => c.slug === slug);
  if (found) return found.name;
  if (slug === 'hoodies-polos') return 'Jalabs & Hoodies';
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

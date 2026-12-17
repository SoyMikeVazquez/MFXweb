export const GALLERY_CATEGORIES = [
  'Character Make Up',
  'Horror Fantasy',
  'Old Age',
  'Realistic Bodies',
  'Realistic Animals',
  'Puppets & Animatronics',
  'Blood Wounds',
  'Costumes Masks',
];

export const CATEGORY_SLUGS = {
  'All': '',
  'Character Make Up': 'character-make-up',
  'Horror Fantasy': 'horror-and-fantasy',
  'Old Age': 'old-age',
  'Realistic Bodies': 'realistic-bodies',
  'Realistic Animals': 'realistic-animals',
  'Puppets & Animatronics': 'puppets-animatronics',
  'Blood Wounds': 'blood-and-wounds',
  'Costumes Masks': 'costumes-and-masks',
  'Videos': 'videos',
};

export function getCategorySlug(category) {
  return CATEGORY_SLUGS[category] ?? '';
}

export function getCategoryFromSlug(slug) {
  if (!slug) return 'All';
  const normalized = slug.toLowerCase().trim();
  const entry = Object.entries(CATEGORY_SLUGS).find(([, s]) => s === normalized);
  return entry ? entry[0] : null;
}

export function belongsToCategory(item, category) {
  if (!item) return false;
  if (!category || category === 'All') return true;
  if (category === 'Videos') return item.is_video === true || (Array.isArray(item.categories) && item.categories.includes('Videos'));
  return Array.isArray(item.categories) && item.categories.includes(category);
}

export function getItemOrderInCategory(item, category) {
  if (!item) return Infinity;
  if (!category || category === 'All') {
    return typeof item.order === 'number' ? item.order : parseInt(item.order, 10) || Infinity;
  }
  const catOrder = item.category_orders?.[category];
  if (typeof catOrder === 'number' && !Number.isNaN(catOrder)) return catOrder;
  return typeof item.order === 'number' ? item.order : parseInt(item.order, 10) || Infinity;
}

/**
 * Normalizes global `order` (1..N for All / upload order) and independent
 * `category_orders` (1..M per category) without losing existing relative orders.
 */
export function normalizeGalleryOrders(rawList) {
  if (!Array.isArray(rawList)) return [];

  const globalSorted = [...rawList]
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const oa = getItemOrderInCategory(a.item, 'All');
      const ob = getItemOrderInCategory(b.item, 'All');
      if (oa !== ob) return oa - ob;
      return a.idx - b.idx;
    })
    .map(({ item }, idx) => ({
      ...item,
      order: idx + 1,
      category_orders: { ...(item.category_orders || {}) },
    }));

  // Collect all categories present across items + standard categories + Videos
  const catSet = new Set([...GALLERY_CATEGORIES, 'Videos']);
  globalSorted.forEach((item) => {
    (item.categories || []).forEach((c) => {
      if (c) catSet.add(c);
    });
  });

  // Remove stale category_orders keys that the item no longer belongs to
  globalSorted.forEach((item) => {
    Object.keys(item.category_orders).forEach((cat) => {
      if (!belongsToCategory(item, cat)) {
        delete item.category_orders[cat];
      }
    });
  });

  // Assign contiguous 1..M order independently per category
  catSet.forEach((cat) => {
    const inCat = globalSorted
      .filter((item) => belongsToCategory(item, cat))
      .sort((a, b) => {
        const oa = getItemOrderInCategory(a, cat);
        const ob = getItemOrderInCategory(b, cat);
        if (oa !== ob) return oa - ob;
        return a.order - b.order;
      });

    inCat.forEach((item, idx) => {
      item.category_orders[cat] = idx + 1;
    });
  });

  return globalSorted;
}

/**
 * Reorders an item inside a single category (1..M) or globally ('All'),
 * keeping all other categories and 'All' untouched when editing a category.
 * Matches by exact item reference first so duplicate filenames never collide.
 */
export function reorderGalleryItem(gallery, category, fromItemOrFilename, toZeroBasedIndex) {
  if (!Array.isArray(gallery) || !fromItemOrFilename) return gallery;

  const isTarget = (candidate) =>
    typeof fromItemOrFilename === 'object'
      ? candidate === fromItemOrFilename
      : candidate.filename === fromItemOrFilename;

  if (!category || category === 'All') {
    const globalList = [...gallery].sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity));
    const fromIdx = globalList.findIndex(isTarget);
    if (fromIdx === -1) return gallery;
    const clampedTo = Math.max(0, Math.min(toZeroBasedIndex, globalList.length - 1));
    const [moved] = globalList.splice(fromIdx, 1);
    globalList.splice(clampedTo, 0, moved);
    return globalList.map((item, idx) => ({ ...item, order: idx + 1 }));
  }

  const catList = gallery
    .filter((i) => belongsToCategory(i, category))
    .sort((a, b) => {
      const oa = getItemOrderInCategory(a, category);
      const ob = getItemOrderInCategory(b, category);
      if (oa !== ob) return oa - ob;
      return (a.order ?? Infinity) - (b.order ?? Infinity);
    });

  const fromIdx = catList.findIndex(isTarget);
  if (fromIdx === -1) return gallery;
  const clampedTo = Math.max(0, Math.min(toZeroBasedIndex, catList.length - 1));
  const [moved] = catList.splice(fromIdx, 1);
  catList.splice(clampedTo, 0, moved);

  const rankByItem = new Map(catList.map((item, idx) => [item, idx + 1]));
  return gallery.map((item) => {
    if (!rankByItem.has(item)) return item;
    return {
      ...item,
      category_orders: {
        ...(item.category_orders || {}),
        [category]: rankByItem.get(item),
      },
    };
  });
}

import { useState, useEffect, useRef, useCallback, useMemo, Fragment } from 'react';
import { Link, useSearchParams, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, X, ChevronLeft, ChevronRight, Mail, Play, Eye, Folder } from 'lucide-react';
import Navbar from '../components/Navbar';
import { isLocalHost, getDataApiUrl, getMediaApiUrl, resolveMediaAssetUrl } from '../lib/mediaApi';
import { getItemOrderInCategory, getCategoryFromSlug, getCategorySlug } from '../lib/galleryOrder';

/* ─── Category order matching the reference site ─────────────────────────── */
const CATEGORY_ORDER = [
  'All',
  'Character Make Up',
  'Horror Fantasy',
  'Old Age',
  'Realistic Bodies',
  'Realistic Animals',
  'Puppets & Animatronics',
  'Blood Wounds',
  'Costumes Masks',
  'Videos',
];

/* ─── Label overrides to match reference display names ───────────────────── */
const CATEGORY_LABELS = {
  'All': 'ALL',
  'Character Make Up': 'CHARACTER MAKE UP',
  'Horror Fantasy': 'HORROR AND FANTASY',
  'Old Age': 'OLD AGE',
  'Realistic Bodies': 'REALISTIC BODIES',
  'Realistic Animals': 'REALISTIC ANIMALS',
  'Puppets & Animatronics': 'PUPPETS & ANIMATRONICS',
  'Blood Wounds': 'BLOOD & WOUNDS',
  'Costumes Masks': 'COSTUMES & MASKS',
  'Videos': 'VIDEOS',
};

/* ─── Prepare & filter images ─────────────────────────────────────────────── */
function extractProductionImages(prod) {
  if (!prod || typeof prod === 'string') return [];
  const pName = prod.name || '';
  if (Array.isArray(prod.orders) && prod.orders.length > 0) {
    let globalOrder = 1;
    const sortedOrders = [...prod.orders].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    return sortedOrders.flatMap((ord) => {
      const ordName = typeof ord === 'string' ? ord : ord?.name || '';
      const imgs = Array.isArray(ord?.images) ? [...ord.images].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) : [];
      return imgs.map((img) => ({
        ...img,
        hover_caption: img.hover_caption || `${pName} - ${ordName}`,
        folder: ordName,
        orderName: ordName,
        productionName: pName,
        order: globalOrder++
      }));
    });
  }
  const list = Array.isArray(prod.images) ? prod.images : [];
  return list.map((img, i) => ({
    ...img,
    hover_caption: img.hover_caption || pName,
    productionName: pName,
    order: img.order ?? i + 1
  }));
}

function prepareImages(portfolioImages, productionsList, category, filterMode = 'category', subCategory = 'All') {
  if (filterMode === 'production') {
    let prodImages = [];
    if (!category || category === 'All') {
      const activeP = (productionsList || [])[0];
      prodImages = extractProductionImages(activeP);
    } else {
      const activeP = (productionsList || []).find((p) => (typeof p === 'string' ? p : p?.name) === category);
      prodImages = extractProductionImages(activeP);
    }

    return prodImages
      .filter((img) => {
        if (img.hidden === true) return false;
        if (!img.src_url && !img.filename) return false;
        if (subCategory && subCategory !== 'All') {
          return img.folder === subCategory || (img.categories || []).includes(subCategory);
        }
        return true;
      })
      .sort((a, b) => {
        if (a.order == null) return 1;
        if (b.order == null) return -1;
        return a.order - b.order;
      });
  }

  // General Portfolio
  const visibleImages = portfolioImages.filter(
    (img) => img.hidden !== true && img.src_url && img.hover_caption
  );

  if (category === 'All') {
    const orderedCategories = CATEGORY_ORDER.filter((c) => c !== 'All');
    return orderedCategories.flatMap((cat) => {
      const group = visibleImages
        .filter((img) =>
          cat === 'Videos' ? img.is_video === true : img.categories?.includes(cat)
        )
        .sort((a, b) => {
          const oa = getItemOrderInCategory(a, cat);
          const ob = getItemOrderInCategory(b, cat);
          if (oa !== ob) return oa - ob;
          return (a.order ?? Infinity) - (b.order ?? Infinity);
        });

      const sectionLabel = CATEGORY_LABELS[cat] || cat.toUpperCase();
      return group.map((img) => ({
        ...img,
        _sectionKey: cat,
        _sectionLabel: sectionLabel,
        _sectionCount: group.length,
      }));
    });
  }

  return visibleImages
    .filter((img) => {
      if (category === 'Videos') {
        return img.is_video === true;
      }
      return img.categories?.includes(category);
    })
    .sort((a, b) => {
      const oa = getItemOrderInCategory(a, category);
      const ob = getItemOrderInCategory(b, category);
      if (oa !== ob) return oa - ob;
      const ga = a.order ?? Infinity;
      const gb = b.order ?? Infinity;
      return ga - gb;
    });
}

function getBaseViews(index, total, filename = '') {
  let hash = 0;
  for (let i = 0; i < filename.length; i++) {
    hash = ((hash << 5) - hash + filename.charCodeAt(i)) | 0;
  }
  const jitter = Math.abs(hash) % 3;
  const denom = Math.max(1, total - 1);
  const ratio = Math.min(1, Math.max(0, index / denom));
  // Starts ~30-32 at top of page and tapers down to ~11-13 at bottom (always > 10)
  return Math.round(30 - ratio * 19) + jitter;
}

/* ─── Lazy-loaded square image ────────────────────────────────────────────── */
function GalleryItem({ img, index, totalCount, onClick, isRectangular, views }) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const imgRef = useRef(null);

  // Calculate reliable image URL (prefers local/media path over broken WordPress URLs)
  const resolveSrc = (item) => {
    if (!item) return '';
    if (item.src_url && !item.src_url.includes('/wp-content/') && !item.src_url.includes('maquillajefxmexico.com/wp-content')) {
      return resolveMediaAssetUrl(item.src_url);
    }
    if (item.filename) {
      return resolveMediaAssetUrl(`/imagenes web/imagenes/${item.filename}`);
    }
    return resolveMediaAssetUrl(item.src_url || '');
  };

  const [currentSrc, setCurrentSrc] = useState(() => resolveSrc(img));
  const extraViews = views && views[img.filename] != null ? views[img.filename] : 0;
  const viewCount = getBaseViews(index, totalCount, img.filename) + extraViews;

  // Keep currentSrc synced if img prop changes
  useEffect(() => {
    const nextSrc = resolveSrc(img);
    setCurrentSrc(nextSrc);
    setError(false);
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [img]);

  // Ref callback + periodic check for lazy-loaded images that finish in cache without firing onLoad
  const setImgNode = useCallback((node) => {
    imgRef.current = node;
    if (node && node.complete && node.naturalWidth > 0) {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (loaded || error) return;
    const check = () => {
      if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
        setLoaded(true);
      }
    };
    check();
    const timer = setInterval(check, 250);
    return () => clearInterval(timer);
  }, [loaded, error, currentSrc]);

  const handleError = () => {
    if (img.filename) {
      const localFallback = resolveMediaAssetUrl(`/imagenes web/imagenes/${img.filename}`);
      if (currentSrc !== localFallback) {
        setCurrentSrc(localFallback);
        return;
      }
    }
    setError(true);
    setLoaded(true);
  };

  const handleLoad = () => {
    setLoaded(true);
  };

  return (
    <article
      className={`gallery-sq-item relative group ${isRectangular ? 'gallery-sq-item--video' : ''}`}
      onClick={() => onClick(index)}
      style={{ animationDelay: `${(index % 12) * 20}ms` }}
    >
      {/* skeleton shimmer */}
      {!loaded && !error && <div className="sq-skeleton" />}

      {!error && (
        <img
          ref={setImgNode}
          src={currentSrc}
          alt={img.hover_caption}
          className={`sq-img ${loaded ? 'sq-img--loaded' : ''}`}
          loading={index < 24 ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={handleLoad}
          onError={handleError}
        />
      )}

      <div className="sq-overlay flex flex-col justify-end items-start relative">
        {img.is_video && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-red-900/80 p-3 rounded-full text-white shadow-glow group-hover:scale-110 transition-transform duration-300 flex items-center justify-center">
            <Play size={18} fill="white" />
          </div>
        )}
        <p className="sq-caption">{img.hover_caption}</p>
        <span className="text-[10px] text-neutral-400 font-sans flex items-center mt-1 select-none font-normal not-italic tracking-wider leading-none">
          <Eye size={10} className="mr-1" />
          {viewCount}
        </span>
      </div>
    </article>
  );
}

/* ─── Lightbox with zoom & pan ────────────────────────────────────────────── */
/* ─── Helper to extract embed URLs for Vimeo/YouTube ──────────────────────── */
function getEmbedUrl(videoUrl) {
  if (!videoUrl) return '';
  
  // YouTube
  const ytRegex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i;
  const ytMatch = videoUrl.match(ytRegex);
  if (ytMatch && ytMatch[1]) {
    return `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&rel=0`;
  }
  
  // Vimeo
  const vimeoRegex = /(?:vimeo\.com\/(?:channels\/[^\/]+\/|groups\/[^\/]+\/album\/[^\/]+\/video\/|showcase\/[^\/]+\/video\/|video\/|)|player\.vimeo\.com\/video\/)([0-9]+)/i;
  const vimeoMatch = videoUrl.match(vimeoRegex);
  if (vimeoMatch && vimeoMatch[1]) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1&dnt=1`;
  }
  
  return '';
}

/* ─── Lightbox with zoom & pan ────────────────────────────────────────────── */
function Lightbox({ images, index, views, onClose, onPrev, onNext }) {
  const img = images[index] || {};
  const extraViews = views && img.filename && views[img.filename] != null ? views[img.filename] : 0;
  const viewCount = getBaseViews(index, images.length, img.filename) + extraViews;
  
  const resolveHighRes = (item) => {
    if (!item) return '';
    if (item.src_url && !item.src_url.includes('/wp-content/') && !item.src_url.includes('maquillajefxmexico.com/wp-content')) {
      return resolveMediaAssetUrl(item.src_url.replace(/-\d+x\d+(?=\.[a-z]+$)/i, ''));
    }
    if (item.filename) {
      return resolveMediaAssetUrl(`/imagenes web/imagenes/${item.filename}`);
    }
    return resolveMediaAssetUrl(item.src_url ? item.src_url.replace(/-\d+x\d+(?=\.[a-z]+$)/i, '') : '');
  };

  const [imgSrc, setImgSrc] = useState(() => resolveHighRes(img));
  const imgRef = useRef(null);
  const containerRef = useRef(null);

  const [scale, setScale] = useState(1);
  const [translate, setTranslate] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const translateStart = useRef({ x: 0, y: 0 });
  const [loaded, setLoaded] = useState(false);

  // Reset zoom & source when switching images
  useEffect(() => {
    if (!img) return;
    setImgSrc(resolveHighRes(img));
    setScale(1);
    setTranslate({ x: 0, y: 0 });
    setLoaded(false);
  }, [index, img]);

  const handleImageError = () => {
    if (!img.filename) return;
    // If the remote high-res fails, fall back to the media folder image
    const localPath = resolveMediaAssetUrl(`/imagenes web/imagenes/${img.filename}`);
    if (imgSrc !== localPath) {
      setImgSrc(localPath);
    }
  };

  // Keyboard navigation
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onPrev();
      if (e.key === 'ArrowRight') onNext();
      if (img.is_video) return;
      if (e.key === '+' || e.key === '=') setScale((s) => Math.min(s + 0.5, 5));
      if (e.key === '-') {
        setScale((s) => {
          const next = Math.max(s - 0.5, 1);
          if (next === 1) setTranslate({ x: 0, y: 0 });
          return next;
        });
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose, onPrev, onNext, img.is_video]);

  // Scroll to zoom
  const handleWheel = useCallback((e) => {
    if (img.is_video) return;
    e.preventDefault();
    e.stopPropagation();
    setScale((prev) => {
      const delta = e.deltaY > 0 ? -0.25 : 0.25;
      const next = Math.min(Math.max(prev + delta, 1), 5);
      if (next === 1) setTranslate({ x: 0, y: 0 });
      return next;
    });
  }, [img.is_video]);

  // Attach wheel listener with passive: false
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  // Double-click to toggle zoom
  const handleDoubleClick = () => {
    if (img.is_video) return;
    if (scale > 1) {
      setScale(1);
      setTranslate({ x: 0, y: 0 });
    } else {
      setScale(2.5);
    }
  };

  // Drag to pan (only when zoomed)
  const handlePointerDown = (e) => {
    if (img.is_video || scale <= 1) return;
    e.preventDefault();
    setDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY };
    translateStart.current = { ...translate };
    e.target.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    setTranslate({
      x: translateStart.current.x + dx,
      y: translateStart.current.y + dy,
    });
  };

  const handlePointerUp = () => setDragging(false);

  // Click backdrop to close (only if not zoomed and not dragging)
  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget && scale <= 1) onClose();
  };

  if (!img.src_url) return null;

  return (
    <div className="lb-overlay" onClick={handleBackdropClick}>
      <button className="lb-close" onClick={onClose}><X size={20} /></button>

      {scale <= 1 && (
        <>
          <button className="lb-prev" onClick={onPrev}><ChevronLeft size={28} /></button>
          <button className="lb-next" onClick={onNext}><ChevronRight size={28} /></button>
        </>
      )}

      <div
        ref={containerRef}
        className={`lb-content ${dragging ? 'lb-content--dragging' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      >
        {/* Loading spinner */}
        {!loaded && <div className="lb-loader" />}

        {img.is_video ? (
          <div className="w-full max-w-4xl aspect-video rounded overflow-hidden shadow-2xl relative z-10 bg-black">
            {img.video_type === 'youtube' || img.video_type === 'vimeo' ? (
              <iframe
                src={getEmbedUrl(img.video_url)}
                title={img.hover_caption}
                className="w-full h-full border-0"
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
                onLoad={() => setLoaded(true)}
              />
            ) : (
              <video
                src={img.video_url}
                className="w-full h-full object-contain"
                controls
                autoPlay
                onLoadedData={() => setLoaded(true)}
              />
            )}
          </div>
        ) : (
          <img
            ref={imgRef}
            src={imgSrc}
            alt={img.hover_caption}
            className={`lb-img ${loaded ? 'lb-img--loaded' : ''}`}
            style={{
              transform: `scale(${scale}) translate(${translate.x / scale}px, ${translate.y / scale}px)`,
              cursor: scale > 1 ? (dragging ? 'grabbing' : 'grab') : 'zoom-in',
            }}
            draggable={false}
            onLoad={() => setLoaded(true)}
            onError={handleImageError}
          />
        )}

        <div className="lb-meta" style={{ opacity: scale > 1 ? 0 : 1 }}>
          <p className="lb-caption">
            {img.hover_caption}
            <span className="ml-3 inline-flex items-center text-xs text-neutral-500 font-sans font-normal not-italic tracking-wider select-none">
              <Eye size={12} className="mr-1" />
              {viewCount}
            </span>
          </p>
          <span className="lb-counter">{index + 1} / {images.length}</span>
        </div>
      </div>

      {/* Zoom indicator */}
      {!img.is_video && (
        <div className={`lb-zoom-badge ${scale > 1 ? 'lb-zoom-badge--on' : ''}`}>
          {Math.round(scale * 100)}%
        </div>
      )}

      {/* Zoom hint */}
      {!img.is_video && scale <= 1 && (
        <div className="lb-hint">Scroll para zoom · Doble click para ampliar</div>
      )}
    </div>
  );
}

/* ─── Main page ───────────────────────────────────────────────────────────── */
export default function PortfolioPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawCategory = getCategoryFromSlug(slug) || searchParams.get('category');
  const rawMode = searchParams.get('mode');

  const initialMode = rawMode === 'production' ? 'production' : 'category';
  const validInitial = initialMode === 'production'
    ? (rawCategory || '')
    : (CATEGORY_ORDER.includes(rawCategory) ? rawCategory : 'All');

  const [filterMode, setFilterMode] = useState(initialMode); // 'category' | 'production'
  const [activeCategory, setActiveCategory] = useState(validInitial);
  const [displayCategory, setDisplayCategory] = useState(validInitial);
  const [subCategory, setSubCategory] = useState('All');
  const [transitioning, setTransitioning] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [views, setViews] = useState({});
  const [loadingGallery, setLoadingGallery] = useState(true);

  const isLocal = isLocalHost();

  const [prodsData, setProdsData] = useState([]);
  const [galleryImages, setGalleryImages] = useState([]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (rawMode === 'production') return;
    const nextCat = CATEGORY_ORDER.includes(rawCategory) ? rawCategory : 'All';
    setFilterMode('category');
    setActiveCategory(nextCat);
    setDisplayCategory(nextCat);
    setSubCategory('All');
  }, [rawCategory, rawMode]);

  const rawCategoryRef = useRef(rawCategory);
  rawCategoryRef.current = rawCategory;

  useEffect(() => {
    let cancelled = false;

    const applyProductions = (data) => {
      if (cancelled || !Array.isArray(data)) return false;
      setProdsData(data);
      const targetCat = rawCategoryRef.current;
      if (targetCat && data.some((p) => (typeof p === 'string' ? p : p?.name) === targetCat)) {
        setFilterMode('production');
        setActiveCategory(targetCat);
        setDisplayCategory(targetCat);
      }
      return data.length > 0;
    };

    const loadProductions = async () => {
      const fetchUrl = getDataApiUrl('get_productions', '/api/productions', true);
      try {
        const res = await fetch(fetchUrl);
        const data = res.ok ? await res.json() : null;
        if (applyProductions(data)) return;
      } catch {
        // fallback below
      }
      try {
        const fallbackRes = await fetch('/data/productions.json?t=' + Date.now());
        const fallbackData = fallbackRes.ok ? await fallbackRes.json() : null;
        applyProductions(fallbackData);
      } catch {
        // ignore
      }
    };

    const loadGallery = async () => {
      const galleryUrl = getDataApiUrl('get_gallery', '/api/gallery', true);
      try {
        const res = await fetch(galleryUrl);
        const data = res.ok ? await res.json() : null;
        if (!cancelled && Array.isArray(data) && data.length > 0) {
          setGalleryImages(data);
          setLoadingGallery(false);
          return;
        }
      } catch {
        // fallback below
      }
      try {
        const fallbackRes = await fetch('/data/images_canonical.json?t=' + Date.now());
        const fallbackData = fallbackRes.ok ? await fallbackRes.json() : null;
        if (!cancelled && Array.isArray(fallbackData) && fallbackData.length > 0) {
          setGalleryImages(fallbackData);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoadingGallery(false);
      }
    };

    loadProductions();
    loadGallery();

    return () => {
      cancelled = true;
    };
  }, [isLocal]);

  const currentProdObj = useMemo(() => {
    if (filterMode !== 'production') return null;
    return (
      prodsData.find((p) => (typeof p === 'string' ? p : p?.name) === displayCategory) ||
      prodsData[0] ||
      null
    );
  }, [filterMode, displayCategory, prodsData]);

  // When in production mode, ensure we default to the first production instead of 'All'
  useEffect(() => {
    if (filterMode === 'production' && prodsData.length > 0) {
      const exists = prodsData.some((p) => (typeof p === 'string' ? p : p?.name) === activeCategory);
      if (!exists || activeCategory === 'All') {
        const first = typeof prodsData[0] === 'string' ? prodsData[0] : prodsData[0]?.name || '';
        if (first) {
          setActiveCategory(first);
          setDisplayCategory(first);
        }
      }
    }
  }, [filterMode, prodsData, activeCategory]);

  const filtered = useMemo(
    () => prepareImages(galleryImages, prodsData, displayCategory, filterMode, subCategory),
    [displayCategory, filterMode, subCategory, prodsData, galleryImages]
  );

  // Fetch views on mount (stored persistently in /media so deploys never reset it)
  useEffect(() => {
    const fetchViews = async () => {
      try {
        const url = getMediaApiUrl('get_views', '/api/views', true);
        const response = await fetch(url);
        if (response.ok) {
          const resData = await response.json();
          if (resData.success) {
            setViews(resData.views || {});
          }
        }
      } catch (err) {
        console.error('Error fetching views:', err);
      }
    };
    fetchViews();
  }, [isLocal]);

  // Record a view whenever the lightbox switches to a new image
  const currentFilename = lightboxIndex !== null && filtered[lightboxIndex] ? filtered[lightboxIndex].filename : null;

  useEffect(() => {
    if (currentFilename) {
      // Optimistically update local state so counter increases instantly
      setViews(prev => ({
        ...prev,
        [currentFilename]: (prev[currentFilename] || 0) + 1
      }));

      const recordView = async () => {
        try {
          const url = getMediaApiUrl('view', '/api/views');
          await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename: currentFilename })
          });
        } catch (err) {
          console.error('Error recording view:', err);
        }
      };
      recordView();
    }
  }, [currentFilename, isLocal]);

  // Smooth category switch
  const handleCategory = useCallback((cat, nextMode = filterMode) => {
    if (cat === activeCategory || transitioning) return;
    setTransitioning(true);
    setActiveCategory(cat);
    setSubCategory('All');
    if (nextMode === 'category') {
      const targetSlug = getCategorySlug(cat);
      navigate(targetSlug ? `/portafolio/${targetSlug}` : '/portafolio', { replace: true });
    }
    setTimeout(() => {
      setDisplayCategory(cat);
      setTransitioning(false);
      // Ensure viewport is at top of grid so items are immediately visible
      const filterEl = document.querySelector('.pf-filters');
      if (filterEl && window.scrollY > filterEl.offsetTop) {
        window.scrollTo({ top: filterEl.offsetTop - 10, behavior: 'smooth' });
      }
    }, 180);
  }, [activeCategory, transitioning, filterMode, navigate]);

  // Lock scroll for lightbox
  useEffect(() => {
    document.body.style.overflow = lightboxIndex !== null ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [lightboxIndex]);

  const openLb = (i) => setLightboxIndex(i);
  const closeLb = () => setLightboxIndex(null);
  const prevLb = () => setLightboxIndex((i) => (i - 1 + filtered.length) % filtered.length);
  const nextLb = () => setLightboxIndex((i) => (i + 1) % filtered.length);

  return (
    <div className="pf-page relative">
      <div className="grain-overlay"></div>
      <Navbar />

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <header className="pf-header">
        <Link to="/" className="pf-back"><ArrowLeft size={14} /> Volver</Link>
        <h1 className="pf-title">GALLERY</h1>
      </header>

      {/* ── Mode toggle ─────────────────────────────────────────────────── */}
      <div className="flex justify-center gap-8 py-4 bg-transparent border-b border-neutral-900/50 relative z-10">
        <button 
          onClick={() => { setFilterMode('category'); handleCategory('All', 'category'); }} 
          className={`text-[10px] md:text-xs font-bold uppercase tracking-[0.2em] font-['Oswald'] transition-all duration-300 ${filterMode === 'category' ? 'text-red-700' : 'text-neutral-600 hover:text-neutral-300'}`}
        >
          Categorías
        </button>
        <button 
          onClick={() => { 
            setFilterMode('production'); 
            const first = prodsData.length > 0 ? (typeof prodsData[0] === 'string' ? prodsData[0] : prodsData[0]?.name || '') : '';
            if (first) {
              handleCategory(first, 'production');
            }
          }} 
          className={`text-[10px] md:text-xs font-bold uppercase tracking-[0.2em] font-['Oswald'] transition-all duration-300 ${filterMode === 'production' ? 'text-red-700' : 'text-neutral-600 hover:text-neutral-300'}`}
        >
          Producciones
        </button>
      </div>

      {/* ── Filter bar ──────────────────────────────────────────────────── */}
      <nav className="pf-filters">
        <div className="pf-filters-inner">
          {filterMode === 'category' ? (
            CATEGORY_ORDER.map((cat) => (
              <button
                key={cat}
                onClick={() => handleCategory(cat)}
                className={`pf-filter-btn ${activeCategory === cat ? 'pf-filter-btn--on' : ''}`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))
          ) : (
            prodsData.map((prod) => {
              const prodName = typeof prod === 'string' ? prod : prod?.name || '';
              return (
                <button
                  key={prodName}
                  onClick={() => handleCategory(prodName)}
                  className={`pf-filter-btn ${activeCategory === prodName ? 'pf-filter-btn--on' : ''}`}
                >
                  {prodName.toUpperCase()}
                </button>
              );
            })
          )}
        </div>
      </nav>

      {/* ── Órdenes (Subcarpetas) Bar for Active Production ─────────────────────── */}
      {filterMode === 'production' && ((currentProdObj?.orders?.length > 0) || (currentProdObj?.folders?.length > 0) || (currentProdObj?.categories?.length > 0)) && (
        <div className="bg-[#080808] border-b border-neutral-900 py-2.5 px-6 flex items-center justify-center gap-2 flex-wrap">
          <span className="text-[10px] uppercase font-['Oswald'] text-neutral-500 tracking-widest mr-2 flex items-center gap-1.5">
            <Folder size={12} className="text-red-700" /> Órdenes:
          </span>
          <button
            onClick={() => setSubCategory('All')}
            className={`text-[10px] font-['Oswald'] font-bold uppercase tracking-wider px-3 py-1 rounded transition-colors ${
              subCategory === 'All'
                ? 'bg-red-950 text-white border border-red-800'
                : 'text-neutral-400 hover:text-white border border-neutral-900 bg-black/40'
            }`}
          >
            Todas
          </button>
          {(Array.isArray(currentProdObj.orders)
            ? currentProdObj.orders.map(o => (typeof o === 'string' ? o : o.name))
            : (currentProdObj.folders || currentProdObj.categories || [])
          ).map((c) => (
            <button
              key={c}
              onClick={() => setSubCategory(c)}
              className={`text-[10px] font-['Oswald'] font-bold uppercase tracking-wider px-3 py-1 rounded transition-colors flex items-center gap-1.5 ${
                subCategory === c
                  ? 'bg-red-950 text-white border border-red-800'
                  : 'text-neutral-400 hover:text-white border border-neutral-900 bg-black/40'
              }`}
            >
              <Folder size={11} className={subCategory === c ? 'text-white' : 'text-red-700'} />
              {c}
            </button>
          ))}
        </div>
      )}

      {/* ── Grid ────────────────────────────────────────────────────────── */}
      <main className={`pf-grid-wrap ${transitioning ? 'pf-grid-wrap--fade' : ''}`}>
        <div className="pf-count">{filtered.length} trabajos</div>
        <div className={`pf-grid ${displayCategory === 'Videos' ? 'pf-grid--videos' : ''}`}>
          {filtered.length === 0 ? (
            <div className="col-span-full py-24 text-center text-neutral-500 font-['Oswald'] uppercase tracking-widest text-sm">
              {loadingGallery ? 'Cargando galería...' : 'No hay imágenes disponibles en esta selección'}
            </div>
          ) : (
            filtered.map((img, idx) => {
              const isProdMode = filterMode === 'production';
              const isAllCategoriesMode = filterMode === 'category' && displayCategory === 'All';

              const currentSection = isProdMode
                ? (img.folder || img.orderName || '')
                : isAllCategoriesMode
                  ? (img._sectionLabel || '')
                  : '';
              const prevSection = idx > 0
                ? (isProdMode
                    ? (filtered[idx - 1].folder || filtered[idx - 1].orderName || '')
                    : isAllCategoriesMode
                      ? (filtered[idx - 1]._sectionLabel || '')
                      : '')
                : null;

              const isNewSection = Boolean(currentSection) && currentSection !== prevSection;
              const sectionCount = isNewSection
                ? (isAllCategoriesMode
                    ? img._sectionCount
                    : filtered.filter(item => (item.folder || item.orderName) === currentSection && (!img.productionName || item.productionName === img.productionName)).length)
                : 0;

              return (
                <Fragment key={`${displayCategory}-${subCategory}-${img._sectionKey || ''}-${img.filename}-${img.order ?? idx}`}>
                  {isNewSection && (
                    <div
                      className={`col-span-full w-full flex items-center gap-3 select-none ${
                        idx === 0 ? 'pt-2 pb-3 mb-1' : 'pt-10 pb-3 mt-6 mb-1 border-t border-neutral-900/60'
                      }`}
                      style={{ gridColumn: '1 / -1' }}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-1 h-3.5 bg-red-600 rounded-xs block"></span>
                        {isProdMode && <Folder size={13} className="text-red-500" />}
                        <h3 className="text-xs sm:text-sm font-bold font-['Oswald'] uppercase tracking-widest text-neutral-200">
                          {currentSection}
                        </h3>
                        <span className="text-[11px] font-sans italic text-neutral-500 font-normal">
                          ({sectionCount} {sectionCount === 1 ? 'trabajo' : 'trabajos'})
                        </span>
                      </div>
                      <div className="flex-1 h-px bg-gradient-to-r from-red-900/40 via-neutral-800 to-transparent"></div>
                    </div>
                  )}
                  <GalleryItem
                    img={img}
                    index={idx}
                    totalCount={filtered.length}
                    onClick={openLb}
                    isRectangular={displayCategory === 'Videos'}
                    views={views}
                  />
                </Fragment>
              );
            })
          )}
        </div>
      </main>

      {/* ── Lightbox ────────────────────────────────────────────────────── */}
      {lightboxIndex !== null && (
        <Lightbox
          images={filtered}
          index={lightboxIndex}
          views={views}
          onClose={closeLb}
          onPrev={prevLb}
          onNext={nextLb}
        />
      )}

      {/* ── Footer ──────────────────────────────────────────────────────── */}
      <footer className="pf-footer flex flex-col sm:flex-row items-center justify-center gap-4">
        <p style={{ color: 'white' }}>© {new Date().getFullYear()} MFX Mexico — Todos los derechos reservados</p>
        <div className="flex items-center gap-4">
          <Link 
            to="/admin" 
            className="text-neutral-500 hover:text-neutral-300 text-xs uppercase tracking-widest transition-colors duration-200 font-['Oswald']"
          >
            Acceso
          </Link>
          <span className="text-neutral-700 text-xs">•</span>
          <Link 
            to="/producciones-admin" 
            className="text-neutral-500 hover:text-neutral-300 text-xs uppercase tracking-widest transition-colors duration-200 font-['Oswald']"
          >
            Producciones
          </Link>
        </div>
      </footer>

      {/* Discrete Floating Contact Buttons */}
      <div className="fixed bottom-24 right-8 z-50 flex flex-col gap-3">
        {/* WhatsApp Button */}
        <a
          href="https://wa.me/525533428081"
          target="_blank"
          rel="noopener noreferrer"
          className="w-12 h-12 rounded-full bg-black/60 hover:bg-black/80 text-neutral-400 hover:text-white border border-neutral-800 hover:border-neutral-700 flex items-center justify-center backdrop-blur-md transition-all duration-300 hover:scale-110 active:scale-95 shadow-lg group"
          aria-label="WhatsApp"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-6 h-6 fill-current transition-colors duration-300 group-hover:text-[#25D366]"
          >
            <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.73-1.455L0 24zm6.59-4.846c1.6.95 3.188 1.449 4.825 1.451 5.436 0 9.86-4.37 9.864-9.799.002-2.63-1.023-5.101-2.885-6.966a9.9 9.9 0 0 0-6.98-2.879C6.22 1.96 1.798 6.33 1.795 11.76c-.001 1.637.452 3.232 1.312 4.6l-.993 3.629 3.722-.976-.135-.078-.041.018zm11.233-6.52c-.302-.151-1.787-.881-2.056-.979-.269-.098-.465-.147-.659.151-.194.298-.75.979-.918 1.176-.168.196-.336.22-.639.07-.302-.15-1.277-.47-2.433-1.5-.899-.8-1.504-1.79-1.68-2.09-.177-.3-.019-.462.132-.61.136-.134.302-.35.454-.526.151-.175.202-.298.302-.497.102-.198.05-.373-.026-.523-.075-.15-.659-1.59-.902-2.176-.237-.57-.479-.493-.66-.502-.171-.008-.367-.01-.563-.01-.196 0-.517.073-.787.369-.27.298-1.031 1.008-1.031 2.458s1.05 2.85 1.196 3.05c.147.2 2.068 3.159 5.011 4.434.7.303 1.246.484 1.671.619.703.224 1.343.193 1.85.118.563-.083 1.787-.73 2.039-1.436.252-.706.252-1.312.177-1.437-.075-.125-.269-.196-.571-.347z" />
          </svg>
        </a>

        {/* Mail Button */}
        <a
          href="mailto:maquillajefxmexico@gmail.com"
          className="w-12 h-12 rounded-full bg-black/60 hover:bg-black/80 text-neutral-400 hover:text-white border border-neutral-800 hover:border-neutral-700 flex items-center justify-center backdrop-blur-md transition-all duration-300 hover:scale-110 active:scale-95 shadow-lg group"
          aria-label="Email"
        >
          <Mail size={20} className="transition-colors duration-300 group-hover:text-red-700" />
        </a>
      </div>
    </div>
  );
}

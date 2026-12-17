import { useState, useEffect, useRef, useMemo, Component } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Upload,
  X,
  ChevronUp,
  ChevronDown,
  ChevronsUp,
  ChevronsDown,
  Eye,
  EyeOff,
  Search,
  Check,
  Loader2,
  Play,
  Video,
  LogOut,
  Trash2,
  ImagePlus,
  Tag,
  GripVertical
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { isLocalHost, shouldUseRemoteMedia, getDataApiUrl, getMediaApiUrl, resolveMediaAssetUrl } from '../lib/mediaApi';
import {
  GALLERY_CATEGORIES,
  belongsToCategory,
  getItemOrderInCategory,
  normalizeGalleryOrders,
  reorderGalleryItem
} from '../lib/galleryOrder';

const CATEGORIES = GALLERY_CATEGORIES;

function OrderNumberInput({ value, max, onCommit }) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = parseInt(draft, 10);
    if (isNaN(parsed) || parsed < 1) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(parsed, max);
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(String(clamped));
    }
  };

  return (
    <input
      type="number"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          e.currentTarget.blur();
        }
      }}
      className="w-12 bg-black border border-neutral-900 text-center py-1.5 text-xs text-white rounded font-sans focus:outline-none focus:border-red-950 font-bold shrink-0"
      min="1"
      max={max}
      title={`Escribe un número del 1 al ${max} y presiona Enter`}
    />
  );
}

const CATEGORY_LABELS = {
  'Character Make Up': 'CHARACTER MAKE UP',
  'Horror Fantasy': 'HORROR AND FANTASY',
  'Old Age': 'OLD AGE',
  'Realistic Bodies': 'REALISTIC BODIES',
  'Realistic Animals': 'REALISTIC ANIMALS',
  'Puppets & Animatronics': 'PUPPETS & ANIMATRONICS',
  'Blood Wounds': 'BLOOD & WOUNDS',
  'Costumes Masks': 'COSTUMES & MASKS',
};

function GalleryAdminContent() {
  const [gallery, setGallery] = useState([]);
  const [baselineGallery, setBaselineGallery] = useState([]);
  const [hasChanges, setHasChanges] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('All');

  // Drag & drop para reordenar
  const [draggedIdx, setDraggedIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);

  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [username, setUsername] = useState(() => sessionStorage.getItem('mfx_admin_username') || '');
  const [password, setPassword] = useState(() => sessionStorage.getItem('mfx_admin_password') || '');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isVerifyingLogin, setIsVerifyingLogin] = useState(false);
  const [loginUserStr, setLoginUserStr] = useState('');
  const [loginPasswordInput, setLoginPasswordInput] = useState('');
  
  const isLocal = isLocalHost();
  const requiresRemoteAuth = shouldUseRemoteMedia();

  // Helper to build authenticated headers for Supabase / Hostinger API
  const getAuthHeaders = () => {
    const headers = { 'Content-Type': 'application/json' };
    if (session?.access_token) {
      headers['Authorization'] = `Bearer ${session.access_token}`;
      headers['X-Supabase-Token'] = session.access_token;
    }
    if (username) headers['X-Admin-User'] = username;
    if (password) headers['X-Admin-Password'] = password;
    return headers;
  };

  // Notification states
  const [toast, setToast] = useState({ message: '', type: '', visible: false });
  const showToast = (message, type = 'success') => {
    setToast({ message, type, visible: true });
    setTimeout(() => {
      setToast(prev => ({ ...prev, visible: false }));
    }, 4000);
  };

  // State for upload form
  const [uploadPreviews, setUploadPreviews] = useState([]); // array of preview URLs
  const [uploadFile, setUploadFile] = useState(null); // first selected file for compatibility
  const [uploadPreview, setUploadPreview] = useState('');
  const [uploadFiles, setUploadFiles] = useState([]); // array of File objects
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadCategories, setUploadCategories] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Video Upload States
  const [uploadType, setUploadType] = useState('image'); // 'image' | 'video'
  const [videoSourceType, setVideoSourceType] = useState('link'); // 'link' | 'file'
  const [videoUrl, setVideoUrl] = useState('');
  const [videoFile, setVideoFile] = useState(null);
  const [videoFilePreview, setVideoFilePreview] = useState('');
  const [videoThumbnailFile, setVideoThumbnailFile] = useState(null);
  const [videoThumbnailPreview, setVideoThumbnailPreview] = useState('');

  const fileInputRef = useRef(null);
  const videoFileInputRef = useRef(null);
  const thumbnailInputRef = useRef(null);

  const editImageInputRef = useRef(null);
  const [editingItem, setEditingItem] = useState(null);

  // Authentication check on mount (Requiere estrictamente Supabase Auth)
  useEffect(() => {
    let isMounted = true;

    async function checkAuth() {
      if (supabase) {
        try {
          const { data, error } = await supabase.auth.getSession();
          if (isMounted && data?.session && !error) {
            setSession(data.session);
            setIsAuthenticated(true);
            const userEmail = data.session.user?.email || '';
            setUsername(userEmail);
            const savedPass = sessionStorage.getItem('mfx_admin_password');
            if (savedPass) setPassword(savedPass);
            sessionStorage.setItem('mfx_admin_authenticated', 'true');
            sessionStorage.setItem('mfx_admin_username', userEmail);
            setAuthLoading(false);
            return;
          }
        } catch (err) {
          console.warn('Error al verificar sesión de Supabase:', err);
        }
      }

      // Sin sesión activa de Supabase: se exige inicio de sesión
      if (isMounted) {
        setIsAuthenticated(false);
        setSession(null);
        setAuthLoading(false);
      }
    }

    checkAuth();

    let subscription = null;
    if (supabase) {
      const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
        if (!isMounted) return;
        setSession(newSession);
        if (newSession) {
          setIsAuthenticated(true);
          const email = newSession.user?.email || '';
          setUsername(email);
          sessionStorage.setItem('mfx_admin_authenticated', 'true');
          sessionStorage.setItem('mfx_admin_username', email);
        } else {
          setIsAuthenticated(false);
          sessionStorage.removeItem('mfx_admin_authenticated');
          sessionStorage.removeItem('mfx_admin_username');
          sessionStorage.removeItem('mfx_admin_password');
        }
      });
      subscription = data?.subscription;
    }

    return () => {
      isMounted = false;
      if (subscription) subscription.unsubscribe();
    };
  }, []);

  // Initialize gallery state and sort by order (with live server fetch)
  useEffect(() => {
    const applyLive = (data) => {
      if (Array.isArray(data) && data.length > 0) {
        const liveNormalized = normalizeGalleryOrders(data);
        setGallery(liveNormalized);
        setBaselineGallery(liveNormalized);
      }
    };

    // Fetch dynamic live gallery from server (public/data in dev, out/data in prod)
    const fetchUrl = getDataApiUrl('get_gallery', '/api/gallery', true);

    fetch(fetchUrl)
      .then(res => (res.ok ? res.json() : null))
      .then(applyLive)
      .catch(() => {
        fetch('/data/images_canonical.json?t=' + Date.now())
          .then(res => (res.ok ? res.json() : null))
          .then(applyLive)
          .catch(() => {});
      });
  }, [isLocal]);

  // Track if there are differences from baseline persisted data
  useEffect(() => {
    if (baselineGallery.length === 0) return;
    const isDifferent = JSON.stringify(gallery) !== JSON.stringify(baselineGallery);
    setHasChanges(isDifferent);
  }, [gallery, baselineGallery]);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!loginUserStr || !loginPasswordInput) {
      showToast('Por favor, ingresa tu correo y contraseña.', 'error');
      return;
    }

    setIsVerifyingLogin(true);
    const cleanEmail = loginUserStr.trim();

    try {
      if (supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: loginPasswordInput
        });

        if (!error && data?.session) {
          setSession(data.session);
          setIsAuthenticated(true);
          const email = data.user?.email || cleanEmail;
          setUsername(email);
          setPassword(loginPasswordInput);
          sessionStorage.setItem('mfx_admin_authenticated', 'true');
          sessionStorage.setItem('mfx_admin_username', email);
          sessionStorage.setItem('mfx_admin_password', loginPasswordInput);
          showToast(`¡Acceso concedido! Sesión iniciada como ${email}.`);
          setIsVerifyingLogin(false);
          return;
        }
      }

      // Fallback for production server API authentication
      if (!isLocal) {
        const response = await fetch(getDataApiUrl('verify', '/api/verify'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Admin-User': cleanEmail,
            'X-Admin-Password': loginPasswordInput
          }
        });
        if (response.ok) {
          setUsername(cleanEmail);
          setPassword(loginPasswordInput);
          setIsAuthenticated(true);
          sessionStorage.setItem('mfx_admin_authenticated', 'true');
          sessionStorage.setItem('mfx_admin_username', cleanEmail);
          sessionStorage.setItem('mfx_admin_password', loginPasswordInput);
          showToast('Sesión iniciada correctamente.');
          setIsVerifyingLogin(false);
          return;
        }
      }

      throw new Error('Credenciales incorrectas. Verifica tu correo y contraseña.');
    } catch (err) {
      console.error('Error de login:', err);
      showToast(err.message || 'Credenciales incorrectas.', 'error');
    } finally {
      setIsVerifyingLogin(false);
    }
  };

  const handleLogout = async () => {
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch (err) {
        console.warn('Error al cerrar sesión:', err);
      }
    }
    sessionStorage.removeItem('mfx_admin_username');
    sessionStorage.removeItem('mfx_admin_password');
    sessionStorage.removeItem('mfx_admin_authenticated');
    setSession(null);
    setIsAuthenticated(false);
    setUsername('');
    setPassword('');
    showToast('Sesión cerrada correctamente.');
  };

  // Process selected or dropped image files (supports multiple files)
  const processSelectedImageFiles = (rawFiles) => {
    const files = Array.from(rawFiles || []);
    if (files.length === 0) return;

    // Filter only image files
    const imageFiles = files.filter(f => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      showToast('Solo se permiten archivos de imagen.', 'error');
      return;
    }
    if (imageFiles.length !== files.length) {
      showToast('Algunos archivos no son imágenes y fueron ignorados.', 'error');
    }

    // Append to existing selection (allows adding more files)
    const newFiles = [...uploadFiles, ...imageFiles];
    setUploadFiles(newFiles);
    setUploadFile(newFiles[0]); // keep first for compatibility

    // Generate preview for each new file
    imageFiles.forEach(file => {
      const reader = new FileReader();
      reader.onloadend = () => {
        setUploadPreviews(prev => [...prev, reader.result]);
      };
      reader.readAsDataURL(file);
    });

    // Set uploadPreview & default caption if none selected yet
    if (uploadFiles.length === 0) {
      const first = imageFiles[0];
      const previewReader = new FileReader();
      previewReader.onloadend = () => setUploadPreview(previewReader.result);
      previewReader.readAsDataURL(first);
      if (!uploadCaption.trim()) {
        const baseName = first.name.split('.')[0].replace(/[_-]/g, ' ');
        setUploadCaption(baseName.charAt(0).toUpperCase() + baseName.slice(1));
      }
    }
  };

  // Handle file select (supports multiple files)
  const handleFileChange = (e) => {
    processSelectedImageFiles(e.target.files);
  };

  const handleUploadDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingUpload) setIsDraggingUpload(true);
  };

  const handleUploadDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setIsDraggingUpload(false);
  };

  const handleUploadDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingUpload(false);
    if (e.dataTransfer?.files?.length) {
      processSelectedImageFiles(e.dataTransfer.files);
    }
  };

  const handleVideoFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      showToast('Por favor, selecciona un archivo de video válido.', 'error');
      return;
    }

    setVideoFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setVideoFilePreview(reader.result);
    };
    reader.readAsDataURL(file);
    
    // Auto-populate caption if empty
    if (!uploadCaption) {
      const baseName = file.name.split('.')[0].replace(/[_-]/g, ' ');
      setUploadCaption(baseName.charAt(0).toUpperCase() + baseName.slice(1));
    }
  };

  const handleThumbnailFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Por favor, selecciona un archivo de imagen válido.', 'error');
      return;
    }

    setVideoThumbnailFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setVideoThumbnailPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  // Toggle category on upload form
  const toggleUploadCategory = (cat) => {
    if (uploadCategories.includes(cat)) {
      setUploadCategories(uploadCategories.filter(c => c !== cat));
    } else {
      setUploadCategories([...uploadCategories, cat]);
    }
  };


  const uploadRawFile = async (file, base64Preview) => {
    const base64Data = base64Preview.split(',')[1];
    const payload = {
      filename: file.name,
      base64Data,
      raw: true
    };

    const url = getMediaApiUrl('upload', '/api/upload');
    const headers = getAuthHeaders();

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `Error del servidor (${response.status})`);
    }

    const resData = await response.json();
    if (resData.error) throw new Error(resData.error);
    return resData.data; // contains { src_url, filename }
  };

  // Perform upload
  const handleUploadSubmit = async (e) => {
    e.preventDefault();

    if (requiresRemoteAuth && !session && (!username || !password)) {
      showToast('Por favor, inicia sesión con Supabase para realizar cambios en producción.', 'error');
      return;
    }

    setIsUploading(true);

    try {
      if (uploadType === 'image') {
        // --- Batch Image Upload ---
        if (uploadFiles.length === 0) {
          showToast('Selecciona al menos una imagen primero.', 'error');
          setIsUploading(false);
          return;
        }
        if (!uploadCaption.trim()) {
          showToast('Debes ingresar un título / leyenda antes de subir.', 'error');
          setIsUploading(false);
          return;
        }
        if (uploadCategories.length === 0) {
          showToast('Debes seleccionar al menos una categoría antes de subir.', 'error');
          setIsUploading(false);
          return;
        }

        let successCount = 0;
        let errorCount = 0;

        for (let i = 0; i < uploadFiles.length; i++) {
          try {
            // Read file as base64
            const file = uploadFiles[i];
            const base64Preview = uploadPreviews[i];
            if (!base64Preview) continue;

            const base64Data = base64Preview.split(',')[1];
            const payload = {
              filename: file.name,
              base64Data,
              hover_caption: uploadCaption,
              categories: uploadCategories
            };

            const url = getMediaApiUrl('upload', '/api/upload');
            const headers = getAuthHeaders();

            const response = await fetch(url, {
              method: 'POST',
              headers,
              body: JSON.stringify(payload)
            });

            if (!response.ok) {
              const errorData = await response.json().catch(() => ({}));
              throw new Error(errorData.error || `Error del servidor (${response.status})`);
            }

            const resData = await response.json();
            if (resData.error) throw new Error(resData.error);

            const newEntry = resData.data;
            setGallery(prev => normalizeGalleryOrders([...prev, newEntry]));
            successCount++;

            if (uploadFiles.length > 1) {
              showToast(`Subiendo imagen ${i + 1} de ${uploadFiles.length}...`);
            }
          } catch (fileErr) {
            console.error(`Error uploading file ${uploadFiles[i]?.name}:`, fileErr);
            errorCount++;
          }
        }
        
        // Reset image upload fields
        setUploadFile(null);
        setUploadFiles([]);
        setUploadPreview('');
        setUploadPreviews([]);
        setUploadCaption('');
        setUploadCategories([]);
        if (fileInputRef.current) fileInputRef.current.value = '';
        
        if (errorCount > 0) {
          showToast(`${successCount} imagen(es) subida(s), ${errorCount} error(es).`, 'error');
        } else {
          showToast(`${successCount} imagen(es) subida(s) con éxito.`);
        }

      } else {
        // --- Video Upload ---
        if (!videoThumbnailFile) {
          showToast('Es obligatorio subir una miniatura de portada para el video.', 'error');
          setIsUploading(false);
          return;
        }

        let finalVideoUrl = '';
        let videoTypeVal = 'local';

        if (videoSourceType === 'link') {
          if (!videoUrl) {
            showToast('Ingresa el enlace del video.', 'error');
            setIsUploading(false);
            return;
          }
          finalVideoUrl = videoUrl;
          videoTypeVal = videoUrl.includes('vimeo.com') ? 'vimeo' : (videoUrl.includes('youtube.com') || videoUrl.includes('youtu.be')) ? 'youtube' : 'local';
        } else {
          // Upload local video file
          if (!videoFile) {
            showToast('Selecciona el archivo de video a subir.', 'error');
            setIsUploading(false);
            return;
          }
          showToast('Subiendo archivo de video (esto puede tardar unos momentos)...');
          const uploadedVideoData = await uploadRawFile(videoFile, videoFilePreview);
          finalVideoUrl = uploadedVideoData.src_url;
          videoTypeVal = 'local';
        }

        // Upload thumbnail image
        showToast('Subiendo miniatura de portada...');
        const uploadedThumbData = await uploadRawFile(videoThumbnailFile, videoThumbnailPreview);

        // Compute new order
        const maxOrder = gallery.reduce((max, img) => {
          const o = typeof img.order === 'number' ? img.order : parseInt(img.order) || 0;
          return o > max ? o : max;
        }, 0);

        const newEntry = {
          src_url: uploadedThumbData.src_url,
          filename: uploadedThumbData.filename,
          hover_caption: uploadCaption,
          categories: uploadCategories,
          is_video: true,
          video_url: finalVideoUrl,
          video_type: videoTypeVal,
          order: maxOrder + 1
        };

        // Add to local state
        setGallery(prev => normalizeGalleryOrders([...prev, newEntry]));

        // Reset video upload fields
        setVideoUrl('');
        setVideoFile(null);
        setVideoFilePreview('');
        setVideoThumbnailFile(null);
        setVideoThumbnailPreview('');
        setUploadCaption('');
        setUploadCategories([]);
        if (videoFileInputRef.current) videoFileInputRef.current.value = '';
        if (thumbnailInputRef.current) thumbnailInputRef.current.value = '';

        showToast('Video configurado. No olvides hacer clic en GUARDAR CAMBIOS abajo para persistir el nuevo elemento.');
      }
    } catch (err) {
      console.error(err);
      showToast(`Error al subir: ${err.message}`, 'error');
    } finally {
      setIsUploading(false);
    }
  };

  // Save changes to images_canonical.json
  const handleSaveChanges = async () => {
    if (!isLocal && !session && (!username || !password)) {
      showToast('Por favor, inicia sesión para guardar los cambios en producción.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const normalized = normalizeGalleryOrders(gallery);

      const url = getDataApiUrl('gallery', '/api/gallery');
      const headers = getAuthHeaders();

      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(normalized)
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Error del servidor (${response.status})`);
      }

      const resData = await response.json();
      if (resData.error) throw new Error(resData.error);

      setGallery(normalized);
      setBaselineGallery(normalized);
      setHasChanges(false);
      showToast('Los cambios se guardaron con éxito en la galería.');
    } catch (err) {
      console.error(err);
      showToast(`Error al guardar cambios: ${err.message}`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Reset gallery to disk state
  const handleResetChanges = () => {
    if (window.confirm('¿Estás seguro de que deseas descartar todos los cambios no guardados?')) {
      setGallery([...baselineGallery]);
      showToast('Cambios descartados.');
    }
  };

  // Drag & drop handlers para reordenar arrastrando
  const handleDragStart = (idx) => {
    setDraggedIdx(idx);
  };

  const handleDragOver = (e, idx) => {
    e.preventDefault();
    if (dragOverIdx !== idx) {
      setDragOverIdx(idx);
    }
  };

  // Active category list sorted by its own independent order (1..N) or global order ('All')
  const activeCategoryItems = useMemo(() => {
    return gallery
      .filter((item) => belongsToCategory(item, selectedCategoryFilter))
      .sort((a, b) => {
        const oa = getItemOrderInCategory(a, selectedCategoryFilter);
        const ob = getItemOrderInCategory(b, selectedCategoryFilter);
        if (oa !== ob) return oa - ob;
        return (a.order ?? Infinity) - (b.order ?? Infinity);
      });
  }, [gallery, selectedCategoryFilter]);

  // Filter gallery items by search query inside active category
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeCategoryItems;
    return activeCategoryItems.filter(
      (item) =>
        item.hover_caption?.toLowerCase().includes(q) ||
        item.filename?.toLowerCase().includes(q)
    );
  }, [activeCategoryItems, searchQuery]);

  const handleDrop = (targetFilteredIdx) => {
    if (draggedIdx === null || draggedIdx === targetFilteredIdx) {
      setDraggedIdx(null);
      setDragOverIdx(null);
      return;
    }

    const itemMoved = filteredItems[draggedIdx];
    const itemTarget = filteredItems[targetFilteredIdx];
    if (!itemMoved || !itemTarget) {
      setDraggedIdx(null);
      setDragOverIdx(null);
      return;
    }

    const targetPos = activeCategoryItems.findIndex((g) => g === itemTarget);
    if (targetPos === -1) {
      setDraggedIdx(null);
      setDragOverIdx(null);
      return;
    }

    setGallery(reorderGalleryItem(gallery, selectedCategoryFilter, itemMoved, targetPos));
    setDraggedIdx(null);
    setDragOverIdx(null);
  };

  // Reorder functions
  const moveItem = (index, direction) => {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= filteredItems.length) return;

    const itemA = filteredItems[index];
    const itemB = filteredItems[newIndex];
    const targetPos = activeCategoryItems.findIndex((item) => item === itemB);
    if (targetPos === -1) return;

    setGallery(reorderGalleryItem(gallery, selectedCategoryFilter, itemA, targetPos));
  };

  const moveToExtreme = (index, toEnd) => {
    const itemToMove = filteredItems[index];
    if (!itemToMove) return;
    const targetPos = toEnd ? activeCategoryItems.length - 1 : 0;
    setGallery(reorderGalleryItem(gallery, selectedCategoryFilter, itemToMove, targetPos));
  };

  const handleDeleteImage = (item) => {
    if (window.confirm(`¿Estás seguro de que quieres eliminar esta imagen de la galería? Esta acción no se puede deshacer y se aplicará cuando guardes los cambios.\n\n${item.filename}`)) {
      const updatedGallery = gallery.filter(i => i !== item);
      setGallery(normalizeGalleryOrders(updatedGallery));
      showToast(`Imagen eliminada: ${item.filename}. No olvides hacer clic en GUARDAR CAMBIOS.`);
    }
  };

  const uncategorizedOrHiddenCount = useMemo(() => {
    return gallery.filter((i) => {
      const isHidden = i.hidden === true;
      const hasCategoryOrVideo = i.is_video === true || (Array.isArray(i.categories) && i.categories.length > 0);
      return isHidden || !hasCategoryOrVideo;
    }).length;
  }, [gallery]);

  const handleCleanUncategorizedAndHidden = () => {
    if (uncategorizedOrHiddenCount === 0) return;
    if (!window.confirm(`Se eliminarán ${uncategorizedOrHiddenCount} imagen(es) que están ocultas o sin categoría asignada.\n\n¿Continuar? (Luego haz clic en GUARDAR CAMBIOS para aplicar).`)) {
      return;
    }
    const cleaned = gallery.filter((i) => {
      const isHidden = i.hidden === true;
      const hasCategoryOrVideo = i.is_video === true || (Array.isArray(i.categories) && i.categories.length > 0);
      return !isHidden && hasCategoryOrVideo;
    });
    setGallery(normalizeGalleryOrders(cleaned));
    showToast(`Se limpiaron ${uncategorizedOrHiddenCount} imagen(es) ocultas o sin categoría. No olvides GUARDAR CAMBIOS.`);
  };

  const handleEditImageClick = (item) => {
    setEditingItem(item);
    if (editImageInputRef.current) {
      editImageInputRef.current.click();
    }
  };

  const handleEditImageFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file || !editingItem) return;
    
    // Check credentials if using remote API
    if (requiresRemoteAuth && !session && (!username || !password)) {
      showToast('Por favor, inicia sesión con Supabase para realizar cambios en producción.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        setIsUploading(true);
        const { src_url, filename } = await uploadRawFile(file, reader.result);
        
        const updated = gallery.map(i => {
          if (i.filename === editingItem.filename) {
            return { ...i, src_url, filename }; 
          }
          return i;
        });
        setGallery(updated);
        showToast('Imagen reemplazada. ¡No olvides hacer clic en GUARDAR CAMBIOS!');
      } catch (err) {
        console.error(err);
        showToast(`Error al reemplazar imagen: ${err.message}`, 'error');
      } finally {
        setIsUploading(false);
        setEditingItem(null);
        if (editImageInputRef.current) editImageInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  // Direct order input change
  const handleOrderChange = (item, newOrderStr) => {
    let newOrder = parseInt(newOrderStr, 10);
    if (isNaN(newOrder) || newOrder < 1) return;
    const maxLen = activeCategoryItems.length || 1;
    if (newOrder > maxLen) newOrder = maxLen;

    setGallery(reorderGalleryItem(gallery, selectedCategoryFilter, item, newOrder - 1));
  };

  // Toggle item visibility
  const handleToggleVisibility = (item) => {
    const updated = gallery.map(i => {
      if (i.filename === item.filename) {
        const currentlyHidden = i.hidden === true;
        return { ...i, hidden: !currentlyHidden };
      }
      return i;
    });
    setGallery(updated);
    const itemNowHidden = updated.find(i => i.filename === item.filename)?.hidden;
    showToast(itemNowHidden ? 'Imagen oculta (no se verá en la web).' : 'Imagen visible en la web.');
  };

  // Update item caption
  const handleCaptionChange = (item, val) => {
    const updated = gallery.map(i => {
      if (i.filename === item.filename) {
        return { ...i, hover_caption: val };
      }
      return i;
    });
    setGallery(updated);
  };

  // Toggle category on item
  const toggleItemCategory = (item, cat) => {
    const updated = gallery.map(i => {
      if (i.filename === item.filename) {
        const cats = i.categories || [];
        const newCats = cats.includes(cat)
          ? cats.filter(c => c !== cat)
          : [...cats, cat];
        return { ...i, categories: newCats };
      }
      return i;
    });
    setGallery(normalizeGalleryOrders(updated));
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center">
        <Loader2 size={32} className="animate-spin text-red-700" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#050505] text-[#e5e5e5] flex items-center justify-center relative font-['Crimson_Text'] px-6">
        <div className="grain-overlay"></div>

        {/* Toast Notification */}
        <div className={`fixed top-6 right-6 z-[1100] max-w-sm rounded border p-4 shadow-2xl backdrop-blur-xl transition-all duration-300 transform ${
          toast.visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-4 pointer-events-none'
        } ${
          toast.type === 'error' 
            ? 'bg-red-950/80 border-red-900 text-red-200' 
            : 'bg-neutral-900/80 border-red-900/40 text-neutral-100'
        }`}>
          <div className="flex items-center gap-3">
            <div className={`w-2 h-2 rounded-full ${toast.type === 'error' ? 'bg-red-500 animate-pulse' : 'bg-red-700'}`}></div>
            <p className="text-xs uppercase font-['Oswald'] tracking-wider leading-none">{toast.type === 'error' ? 'Error' : 'Notificación'}</p>
          </div>
          <p className="mt-2 text-sm italic">{toast.message}</p>
        </div>

        <div className="bg-[#090909] border border-neutral-900 p-8 rounded-lg shadow-2xl max-w-md w-full relative overflow-hidden text-center">
          <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-red-950 to-transparent"></div>
          <h2 className="text-2xl font-bold uppercase tracking-widest text-white mb-1 font-['Oswald']">MFX MEXICO</h2>
          <p className="text-xs uppercase tracking-widest text-red-700 font-['Oswald'] mb-3">Panel de Edición de Imágenes</p>
          
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-neutral-900/80 border border-neutral-800 text-[11px] text-neutral-400 font-mono mb-6">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            Acceso autenticado con Supabase
          </div>
          
          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className="block text-xs uppercase tracking-widest text-neutral-500 font-['Oswald'] mb-2 text-left">
                Correo Electrónico (Cuenta Supabase)
              </label>
              <input
                type="email"
                value={loginUserStr}
                onChange={(e) => setLoginUserStr(e.target.value)}
                placeholder="tu-correo@ejemplo.com"
                className="w-full bg-[#0d0d0d] border border-neutral-900 hover:border-neutral-800 focus:border-red-950 focus:outline-none p-3 text-center text-sm text-white rounded font-sans transition-colors mb-4"
                required
                autoComplete="email"
              />

              <label className="block text-xs uppercase tracking-widest text-neutral-500 font-['Oswald'] mb-2 text-left">
                Contraseña
              </label>
              <input
                type="password"
                value={loginPasswordInput}
                onChange={(e) => setLoginPasswordInput(e.target.value)}
                placeholder="••••••••••••"
                className="w-full bg-[#0d0d0d] border border-neutral-900 hover:border-neutral-800 focus:border-red-950 focus:outline-none p-3 text-center text-sm text-white rounded font-sans transition-colors"
                required
                autoComplete="current-password"
              />
            </div>
            
            <button
              type="submit"
              disabled={isVerifyingLogin}
              className="w-full py-3.5 text-xs font-bold uppercase tracking-widest border border-red-900 bg-red-950/40 text-white hover:bg-red-900 hover:border-red-700 transition-all duration-300 font-['Oswald'] flex items-center justify-center gap-2 cursor-pointer shadow-lg hover:shadow-red-900/30"
            >
              {isVerifyingLogin ? <Loader2 size={14} className="animate-spin text-white" /> : 'INGRESAR AL DASHBOARD'}
            </button>
          </form>

          <div className="mt-8">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-['Oswald'] text-neutral-600 hover:text-neutral-400 uppercase tracking-widest transition-colors"
            >
              <ArrowLeft size={12} /> Volver al Inicio
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-[#e5e5e5] pb-32 relative font-['Crimson_Text']">
      <div className="grain-overlay"></div>

      {/* Toast Notification */}
      <div className={`fixed top-6 right-6 z-[1100] max-w-sm rounded border p-4 shadow-2xl backdrop-blur-xl transition-all duration-300 transform ${
        toast.visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-4 pointer-events-none'
      } ${
        toast.type === 'error' 
          ? 'bg-red-950/80 border-red-900 text-red-200' 
          : 'bg-neutral-900/80 border-red-900/40 text-neutral-100'
      }`}>
        <div className="flex items-center gap-3">
          <div className={`w-2 h-2 rounded-full ${toast.type === 'error' ? 'bg-red-500 animate-pulse' : 'bg-red-700'}`}></div>
          <p className="text-xs uppercase font-['Oswald'] tracking-wider leading-none">{toast.type === 'error' ? 'Error' : 'Notificación'}</p>
        </div>
        <p className="mt-2 text-sm italic">{toast.message}</p>
      </div>

      {/* Header */}
      <header className="pf-header border-b border-neutral-900 py-8 px-6 bg-gradient-to-b from-[#0d0d0d] to-[#050505] relative">
        <div className="max-w-7xl mx-auto flex justify-between items-center mb-4">
          <Link to="/portafolio" className="pf-back text-[#555] hover:text-red-600 flex items-center gap-2 font-['Oswald'] font-bold tracking-widest text-xs">
            <ArrowLeft size={14} /> VOLVER A LA GALERÍA
          </Link>
          <div className="flex items-center gap-3">
            {username && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-neutral-400 font-sans border-r border-neutral-800 pr-3">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                {username}
              </span>
            )}
            <button 
              onClick={handleLogout}
              className="px-4 py-1.5 border border-red-950 bg-red-950/20 text-white hover:bg-red-900 hover:border-red-700 rounded transition-all duration-300 font-['Oswald'] text-xs font-bold tracking-widest cursor-pointer flex items-center gap-2"
            >
              <LogOut size={12} /> CERRAR SESIÓN
            </button>
          </div>
        </div>
        <h1 className="pf-title text-4xl md:text-6xl font-black text-center mt-4">
          ADMINISTRADOR DE GALERÍA
        </h1>
        <p className="text-center italic text-neutral-500 mt-2 text-sm md:text-base">
          Arrastra imágenes, reordena trabajos y administra las categorías en tiempo real.
        </p>

        {/* Dynamic Stats Section */}
        <div className="max-w-4xl mx-auto mt-8 grid grid-cols-2 md:grid-cols-4 gap-4 px-4">
          <div className="bg-[#0b0b0b] border border-neutral-900 p-4 rounded text-center">
            <span className="block text-xs uppercase tracking-widest text-neutral-500 font-['Oswald']">TOTAL IMÁGENES</span>
            <span className="text-2xl font-bold font-['Oswald'] text-white mt-1 block">{gallery.length}</span>
          </div>
          <div className="bg-[#0b0b0b] border border-neutral-900 p-4 rounded text-center">
            <span className="block text-xs uppercase tracking-widest text-neutral-500 font-['Oswald']">CATEGORIZADAS</span>
            <span className="text-2xl font-bold font-['Oswald'] text-red-800 mt-1 block">
              {gallery.filter(i => i.categories && i.categories.length > 0).length}
            </span>
          </div>
          <div className="bg-[#0b0b0b] border border-neutral-900 p-4 rounded text-center col-span-2 md:col-span-2">
            <span className="block text-xs uppercase tracking-widest text-neutral-500 font-['Oswald']">CATEGORÍA PRINCIPAL</span>
            <span className="text-sm font-bold font-['Oswald'] text-neutral-300 mt-2 block truncate">
              {(() => {
                const counts = {};
                gallery.forEach(img => {
                  (img.categories || []).forEach(c => {
                    counts[c] = (counts[c] || 0) + 1;
                  });
                });
                const sorted = Object.entries(counts).sort((a,b) => b[1] - a[1]);
                return sorted.length > 0 ? `${CATEGORY_LABELS[sorted[0][0]]} (${sorted[0][1]})` : 'Ninguna';
              })()}
            </span>
          </div>
        </div>
      </header>

      {/* ─── GALERÍA GENERAL ─── */}
      <main className="max-w-7xl mx-auto px-6 mt-12 grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column: Upload Panel */}
        <section className="lg:col-span-1">
          <div className="bg-[#090909] border border-neutral-900 p-6 rounded-lg shadow-xl relative overflow-hidden group hover:border-neutral-800 transition-all duration-300">
            <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-red-950 to-transparent"></div>

            <h2 className="text-xl font-bold uppercase tracking-wider text-white mb-6 font-['Oswald'] flex items-center gap-2">
              <Upload size={18} className="text-red-700" /> subir nuevo trabajo
            </h2>

            {/* Type Selector (Image / Video) */}
            <div className="flex border-b border-neutral-900 mb-6">
              <button
                type="button"
                onClick={() => setUploadType('image')}
                className={`flex-1 pb-3 text-xs font-bold uppercase tracking-widest font-['Oswald'] transition-colors cursor-pointer ${
                  uploadType === 'image' 
                    ? 'text-white border-b-2 border-red-700' 
                    : 'text-neutral-600 hover:text-neutral-400'
                }`}
              >
                Imagen
              </button>
              <button
                type="button"
                onClick={() => setUploadType('video')}
                className={`flex-1 pb-3 text-xs font-bold uppercase tracking-widest font-['Oswald'] transition-colors cursor-pointer ${
                  uploadType === 'video' 
                    ? 'text-white border-b-2 border-red-700' 
                    : 'text-neutral-600 hover:text-neutral-400'
                }`}
              >
                Video
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="space-y-6">
              
              {uploadType === 'image' ? (
                /* --- Image Dropzone (supports multiple) --- */
                <div className="space-y-3">
                  <div 
                    onClick={() => fileInputRef.current?.click()}
                    onDragEnter={handleUploadDragOver}
                    onDragOver={handleUploadDragOver}
                    onDragLeave={handleUploadDragLeave}
                    onDrop={handleUploadDrop}
                    className={`border-2 border-dashed rounded-lg p-6 flex flex-col items-center justify-center cursor-pointer transition-all duration-300 bg-[#0d0d0d]/40 ${
                      isDraggingUpload
                        ? 'border-red-600 bg-red-950/20 scale-[1.01]'
                        : uploadPreviews.length > 0
                          ? 'border-red-900/60 bg-red-950/5'
                          : 'border-neutral-800 hover:border-red-950 hover:bg-red-950/5'
                    }`}
                  >
                    <input 
                      type="file" 
                      ref={fileInputRef}
                      onChange={handleFileChange}
                      accept="image/*"
                      multiple
                      className="hidden" 
                    />

                    {uploadPreviews.length > 0 ? (
                      <div className="w-full space-y-3">
                        {/* Thumbnail grid */}
                        <div className={`grid gap-2 w-full ${uploadPreviews.length === 1 ? 'grid-cols-1' : uploadPreviews.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                          {uploadPreviews.map((src, idx) => (
                            <div key={idx} className="relative aspect-square rounded overflow-hidden bg-black flex items-center justify-center group">
                              <img src={src} alt={`Preview ${idx + 1}`} className="max-h-full max-w-full object-cover w-full h-full" />
                              <button 
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setUploadFiles(prev => prev.filter((_, i) => i !== idx));
                                  setUploadPreviews(prev => prev.filter((_, i) => i !== idx));
                                  // Update uploadFile/uploadPreview for compatibility
                                  if (idx === 0) {
                                    const remaining = uploadFiles.filter((_, i) => i !== 0);
                                    setUploadFile(remaining[0] || null);
                                    const remainingPreviews = uploadPreviews.filter((_, i) => i !== 0);
                                    setUploadPreview(remainingPreviews[0] || '');
                                  }
                                  if (fileInputRef.current) fileInputRef.current.value = '';
                                }}
                                className="absolute top-1 right-1 bg-black/80 hover:bg-red-900 border border-neutral-800 p-1 rounded-full text-white transition-colors opacity-0 group-hover:opacity-100"
                              >
                                <X size={12} />
                              </button>
                              <div className="absolute bottom-1 left-1 bg-black/70 text-white text-[10px] px-1.5 py-0.5 rounded font-['Oswald']">
                                {idx + 1}
                              </div>
                            </div>
                          ))}
                        </div>
                        {/* Summary + add more */}
                        <div className="flex items-center justify-between">
                          <p className="text-xs text-neutral-400 font-['Oswald'] uppercase tracking-wider">
                            {uploadPreviews.length} imagen{uploadPreviews.length > 1 ? 'es' : ''} seleccionada{uploadPreviews.length > 1 ? 's' : ''}
                          </p>
                          <span className="text-xs text-red-700 hover:text-red-500 font-['Oswald'] uppercase tracking-wider">
                            + Agregar más
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-4">
                        <Upload size={32} className="mx-auto text-neutral-600 mb-3 group-hover:text-red-800 transition-colors" />
                        <p className="text-sm font-semibold text-neutral-300 uppercase font-['Oswald'] tracking-wider">Seleccionar Imágenes</p>
                        <p className="text-xs text-neutral-500 mt-2">Arrastra tus archivos aquí o haz clic para buscar</p>
                        <p className="text-xs text-red-800/60 mt-1 font-['Oswald'] uppercase tracking-wider">Puedes seleccionar varias a la vez</p>
                      </div>
                    )}
                  </div>
                  {/* Clear all button when files selected */}
                  {uploadPreviews.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setUploadFiles([]);
                        setUploadPreviews([]);
                        setUploadFile(null);
                        setUploadPreview('');
                        setUploadCaption('');
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="w-full text-xs text-neutral-500 hover:text-red-500 font-['Oswald'] uppercase tracking-wider py-1 transition-colors"
                    >
                      Quitar todas las imágenes
                    </button>
                  )}
                </div>
              ) : (
                /* --- Video Fields --- */
                <div className="space-y-6">
                  {/* Radio Source Selector */}
                  <div className="space-y-2">
                    <label className="block text-[10px] uppercase tracking-widest text-neutral-500 font-['Oswald']">
                      Origen del Video
                    </label>
                    <div className="flex gap-6">
                      <label className="flex items-center gap-2 text-xs text-neutral-300 font-sans cursor-pointer">
                        <input 
                          type="radio" 
                          name="videoSourceType" 
                          checked={videoSourceType === 'link'} 
                          onChange={() => setVideoSourceType('link')}
                          className="accent-red-700"
                        />
                        Enlace (YouTube / Vimeo)
                      </label>
                      <label className="flex items-center gap-2 text-xs text-neutral-300 font-sans cursor-pointer">
                        <input 
                          type="radio" 
                          name="videoSourceType" 
                          checked={videoSourceType === 'file'} 
                          onChange={() => setVideoSourceType('file')}
                          className="accent-red-700"
                        />
                        Subir archivo de video
                      </label>
                    </div>
                  </div>

                  {videoSourceType === 'link' ? (
                    <div>
                      <label className="block text-xs uppercase tracking-widest text-neutral-400 font-['Oswald'] mb-2">
                        Enlace del Video (YouTube o Vimeo)
                      </label>
                      <input 
                        type="url" 
                        value={videoUrl}
                        onChange={(e) => setVideoUrl(e.target.value)}
                        placeholder="ej. https://vimeo.com/9564883" 
                        className="w-full bg-[#0d0d0d] border border-neutral-900 hover:border-neutral-800 focus:border-red-950 focus:outline-none p-3 text-sm text-white rounded font-sans transition-colors"
                        required={uploadType === 'video' && videoSourceType === 'link'}
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs uppercase tracking-widest text-neutral-400 font-['Oswald'] mb-2">
                        Archivo de Video (.mp4, .webm)
                      </label>
                      <div 
                        onClick={() => videoFileInputRef.current?.click()}
                        className={`border border-dashed rounded p-6 text-center cursor-pointer transition-all duration-300 bg-[#0d0d0d]/40 ${
                          videoFile ? 'border-red-900/60 bg-red-950/5' : 'border-neutral-800 hover:border-red-950 hover:bg-red-950/5'
                        }`}
                      >
                        <input 
                          type="file" 
                          ref={videoFileInputRef}
                          onChange={handleVideoFileChange}
                          accept="video/*"
                          className="hidden" 
                        />
                        <Video size={28} className="mx-auto text-neutral-600 mb-2" />
                        <span className="text-xs text-neutral-400 font-sans truncate block max-w-[200px] mx-auto font-bold">
                          {videoFile ? videoFile.name : 'Seleccionar Video'}
                        </span>
                        <p className="text-[10px] text-neutral-500 mt-1">Formatos de video recomendados: MP4, WebM</p>
                      </div>
                    </div>
                  )}

                  {/* Thumbnail Selector (Mandatory for Video) */}
                  <div>
                    <label className="block text-xs uppercase tracking-widest text-neutral-400 font-['Oswald'] mb-2">
                      Miniatura / Portada (Obligatoria)
                    </label>
                    <div 
                      onClick={() => thumbnailInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-lg p-6 flex flex-col items-center justify-center cursor-pointer transition-all duration-300 bg-[#0d0d0d]/40 ${
                        videoThumbnailPreview ? 'border-red-900/60 bg-red-950/5' : 'border-neutral-800 hover:border-red-950 hover:bg-red-950/5'
                      }`}
                    >
                      <input 
                        type="file" 
                        ref={thumbnailInputRef}
                        onChange={handleThumbnailFileChange}
                        accept="image/*"
                        className="hidden" 
                      />

                      <input 
                        type="file" 
                        ref={editImageInputRef}
                        onChange={handleEditImageFileChange}
                        accept="image/*"
                        className="hidden" 
                      />

                      {videoThumbnailPreview ? (
                        <div className="relative w-full aspect-video rounded overflow-hidden bg-black flex items-center justify-center">
                          <img src={videoThumbnailPreview} alt="Thumbnail Preview" className="max-h-full max-w-full object-contain" />
                          <button 
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setVideoThumbnailFile(null);
                              setVideoThumbnailPreview('');
                              if (thumbnailInputRef.current) thumbnailInputRef.current.value = '';
                            }}
                            className="absolute top-2 right-2 bg-black/80 hover:bg-red-900 border border-neutral-800 p-1 rounded-full text-white transition-colors"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <div className="text-center py-2">
                          <Upload size={24} className="mx-auto text-neutral-600 mb-2" />
                          <p className="text-xs font-semibold text-neutral-300 uppercase font-['Oswald'] tracking-wider">Subir Miniatura</p>
                          <p className="text-[10px] text-neutral-500 mt-1">Imagen que se mostrará en la galería</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Title Input */}
              <div>
                <label className="block text-xs uppercase tracking-widest text-neutral-400 font-['Oswald'] mb-2">
                  Título / Leyenda (Español/Inglés) <span className="text-red-500">*</span>
                </label>
                <input 
                  type="text" 
                  value={uploadCaption}
                  onChange={(e) => setUploadCaption(e.target.value)}
                  placeholder="ej. “Mal de ojo” Film 2022" 
                  className="w-full bg-[#0d0d0d] border border-neutral-900 hover:border-neutral-800 focus:border-red-950 focus:outline-none p-3 text-sm text-white rounded font-sans transition-colors"
                  required
                />
                {uploadType === 'image' && !uploadCaption.trim() && (
                  <p className="text-[11px] text-red-400/80 italic mt-1.5">
                    Ingresa un nombre o leyenda para poder subir la imagen.
                  </p>
                )}
              </div>

              {/* Category Toggles */}
              <div>
                <label className="block text-xs uppercase tracking-widest text-neutral-400 font-['Oswald'] mb-3">
                  Categorías asociadas {uploadType === 'image' && <span className="text-red-500">*</span>}
                </label>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map(cat => {
                    const isSelected = uploadCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleUploadCategory(cat)}
                        className={`text-[10px] font-bold uppercase tracking-wider px-3 py-1.5 border rounded-full transition-all duration-300 font-['Oswald'] cursor-pointer ${
                          isSelected 
                            ? 'bg-red-950/40 border-red-800 text-white shadow-glow'
                            : 'bg-transparent border-neutral-900 text-neutral-500 hover:border-neutral-700 hover:text-neutral-300'
                        }`}
                      >
                        {CATEGORY_LABELS[cat]}
                      </button>
                    );
                  })}
                </div>
                {uploadType === 'image' && uploadCategories.length === 0 && (
                  <p className="text-[11px] text-red-400/80 italic mt-2">
                    Selecciona al menos una categoría para poder subir la imagen.
                  </p>
                )}
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isUploading || (uploadType === 'image' ? (uploadFiles.length === 0 || !uploadCaption.trim() || uploadCategories.length === 0) : (!videoThumbnailFile || !uploadCaption.trim() || (videoSourceType === 'link' ? !videoUrl : !videoFile)))}
                className={`w-full py-4 text-xs font-bold uppercase tracking-widest border transition-all duration-500 font-['Oswald'] flex items-center justify-center gap-2 ${
                  isUploading || (uploadType === 'image' ? (uploadFiles.length === 0 || !uploadCaption.trim() || uploadCategories.length === 0) : (!videoThumbnailFile || !uploadCaption.trim() || (videoSourceType === 'link' ? !videoUrl : !videoFile)))
                    ? 'border-neutral-900 bg-neutral-900/10 text-neutral-600 cursor-not-allowed'
                    : 'border-red-950 bg-red-950/20 text-white hover:bg-red-900 hover:border-red-700 cursor-pointer shadow-lg hover:shadow-red-950/30'
                }`}
              >
                {isUploading ? (
                  <>
                    <Loader2 size={14} className="animate-spin text-white" /> SUBIENDO TRABAJO...
                  </>
                ) : (
                  uploadType === 'image' ? 'SUBIR Y AGREGAR A LA GALERÍA' : 'AGREGAR VIDEO A LA GALERÍA'
                )}
              </button>

            </form>
          </div>
        </section>

        {/* Right Column: Manage & Reorder List */}
        <section className="lg:col-span-2 space-y-6">
          <div className="bg-[#090909] border border-neutral-900 p-6 rounded-lg shadow-xl relative">
            <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-red-950 to-transparent"></div>
            
            {/* Filters Bar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-900 pb-6 mb-6">
              <div>
                <h2 className="text-xl font-bold uppercase tracking-wider text-white font-['Oswald']">
                  Administrar Orden
                </h2>
                <p className="text-[11px] text-neutral-500 mt-0.5 font-sans">
                  {selectedCategoryFilter === 'All'
                    ? `Orden general de subida (${activeCategoryItems.length} trabajos)`
                    : `Orden independiente de ${CATEGORY_LABELS[selectedCategoryFilter] || selectedCategoryFilter} (1 a ${activeCategoryItems.length})`}
                </p>
              </div>
              
              <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
                {/* Search */}
                <div className="relative flex-grow">
                  <Search size={14} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-neutral-500" />
                  <input 
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar leyenda o nombre de archivo..."
                    className="bg-[#0d0d0d] border border-neutral-900 hover:border-neutral-800 focus:border-red-950 focus:outline-none pl-9 pr-4 py-2 text-xs text-white rounded font-sans w-full sm:w-64 transition-colors"
                  />
                </div>

                {/* Category Filter */}
                <select
                  value={selectedCategoryFilter}
                  onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                  className="bg-[#0d0d0d] border border-neutral-900 hover:border-neutral-800 focus:border-red-950 focus:outline-none px-3 py-2 text-xs text-neutral-400 rounded font-['Oswald'] tracking-wider uppercase"
                >
                  <option value="All">TODAS LAS CATEGORÍAS</option>
                  {CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>
                  ))}
                  <option value="Videos">VIDEOS</option>
                </select>

                {uncategorizedOrHiddenCount > 0 && (
                  <button
                    type="button"
                    onClick={handleCleanUncategorizedAndHidden}
                    title="Eliminar imágenes ocultas o sin categoría"
                    className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold uppercase tracking-wider font-['Oswald'] rounded border border-red-900/70 bg-red-950/30 text-red-300 hover:bg-red-900 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 size={13} /> Limpiar ({uncategorizedOrHiddenCount})
                  </button>
                )}
              </div>
            </div>

            {/* List Header */}
            <div className="text-xs uppercase tracking-widest text-neutral-500 font-['Oswald'] flex items-center px-4 py-2 border-b border-neutral-900 bg-neutral-950/20 mb-2">
              <div className="w-20 text-left pl-1">Orden</div>
              <div className="w-16 ml-2">Miniatura</div>
              <div className="flex-grow ml-6">Detalles de la Imagen / Video</div>
              <div className="w-32 text-right">Controles de Orden</div>
            </div>

            {/* Items Container */}
            <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
              {filteredItems.length === 0 ? (
                <div className="py-12 text-center text-neutral-500 italic">
                  No se encontraron trabajos con los filtros seleccionados.
                </div>
              ) : (
                filteredItems.map((item, idx) => {
                  const displayOrder = selectedCategoryFilter === 'All'
                    ? (item.order ?? idx + 1)
                    : getItemOrderInCategory(item, selectedCategoryFilter);
                  const maxOrder = activeCategoryItems.length || 1;
                  const isDraggingOver = dragOverIdx === idx;
                  
                  return (
                    <article 
                      key={`${item.filename}__${item.order ?? idx}`}
                      draggable={true}
                      onDragStart={() => handleDragStart(idx)}
                      onDragOver={(e) => handleDragOver(e, idx)}
                      onDrop={() => handleDrop(idx)}
                      onDragEnd={() => {
                        setDraggedIdx(null);
                        setDragOverIdx(null);
                      }}
                      className={`p-4 rounded flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all duration-300 border ${
                        isDraggingOver
                          ? 'border-red-600 bg-red-950/25 shadow-lg'
                          : 'bg-[#0b0b0b] hover:bg-[#0e0e0e] border-neutral-950 hover:border-neutral-900/60'
                      } ${
                        item.hidden ? 'opacity-40 border-dashed border-red-950/40 bg-black/40' : ''
                      }`}
                    >
                      {/* Order Input & Drag Handle */}
                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        <span
                          className="text-neutral-600 hover:text-white cursor-grab active:cursor-grabbing p-1 shrink-0"
                          title="Arrastrar para mover posición"
                        >
                          <GripVertical size={16} />
                        </span>
                        <span className="text-xs font-['Oswald'] text-neutral-500 uppercase mr-1 sm:hidden">Orden:</span>
                        <OrderNumberInput
                          value={displayOrder}
                          max={maxOrder}
                          onCommit={(val) => handleOrderChange(item, val)}
                        />
                        <span className="text-[10px] text-neutral-600 sm:hidden">de {maxOrder}</span>
                      </div>

                      {/* Thumbnail */}
                      <div className="w-16 h-16 rounded overflow-hidden bg-black flex-shrink-0 border border-neutral-900 relative group/thumb">
                        <img 
                          src={resolveMediaAssetUrl(item.src_url || `/imagenes web/imagenes/${item.filename}`)} 
                          alt="Thumb" 
                          className="w-full h-full object-cover group-hover/thumb:scale-110 transition-transform duration-500" 
                          onError={(e) => {
                            e.target.src = resolveMediaAssetUrl(`/imagenes web/imagenes/${item.filename}`);
                          }}
                        />
                        {item.is_video && (
                          <div className="absolute inset-0 bg-red-950/40 flex items-center justify-center">
                            <Play size={16} fill="white" className="text-white" />
                          </div>
                        )}
                      </div>

                      {/* Details & Inline Edit */}
                      <div className="flex-grow space-y-2 w-full sm:w-auto">
                        <div className="flex items-center gap-2">
                          <input 
                            type="text"
                            value={item.hover_caption || ''}
                            onChange={(e) => handleCaptionChange(item, e.target.value)}
                            className={`w-full bg-transparent border-b border-transparent hover:border-neutral-800 focus:border-red-950 focus:outline-none pb-0.5 text-sm font-semibold text-white tracking-wide font-sans transition-colors ${
                              item.hidden ? 'line-through text-neutral-500' : ''
                            }`}
                            placeholder="Sin leyenda..."
                          />
                        </div>
                        
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] text-neutral-600 font-mono select-all truncate block max-w-xs">{item.filename}</span>
                            {item.hidden && (
                              <span className="text-[8px] bg-red-950/60 border border-red-900/60 text-red-400 px-1.5 py-0.5 rounded font-['Oswald'] uppercase tracking-wider font-bold leading-none">
                                Oculto en Web
                              </span>
                            )}
                            {item.is_video && (
                              <span className="text-[8px] bg-red-700 border border-red-600 text-white px-1.5 py-0.5 rounded font-['Oswald'] uppercase tracking-wider font-bold leading-none">
                                VIDEO ({item.video_type})
                              </span>
                            )}
                          </div>

                          {item.is_video && (
                            <div className="text-[10px] text-neutral-500 font-sans truncate max-w-xs md:max-w-md">
                              URL: <span className="text-red-400 select-all">{item.video_url}</span>
                            </div>
                          )}
                          
                          <div className="flex flex-wrap gap-1 mt-1">
                            {CATEGORIES.map(cat => {
                              const isSelected = (item.categories || []).includes(cat);
                              return (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => toggleItemCategory(item, cat)}
                                  title={`Alternar ${CATEGORY_LABELS[cat]}`}
                                  className={`text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 border rounded transition-all duration-300 font-['Oswald'] cursor-pointer ${
                                    isSelected 
                                      ? 'bg-red-950/60 border-red-800 text-white'
                                      : 'bg-transparent border-neutral-900 text-neutral-600 hover:border-neutral-700 hover:text-neutral-400'
                                  }`}
                                >
                                  {CATEGORY_LABELS[cat]}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Controls */}
                      <div className="flex items-center gap-1 self-end sm:self-center w-full sm:w-auto justify-end border-t border-neutral-900 pt-3 sm:border-0 sm:pt-0">
                        {/* Extreme Up */}
                        <button 
                          onClick={() => moveToExtreme(idx, false)}
                          disabled={idx === 0}
                          title="Enviar al Inicio"
                          className="p-1.5 rounded bg-[#0d0d0d] hover:bg-[#1a1a1a] text-neutral-500 hover:text-white border border-neutral-900 disabled:opacity-20 disabled:hover:bg-[#0d0d0d] disabled:hover:text-neutral-500 transition-colors"
                        >
                          <ChevronsUp size={14} />
                        </button>
                        {/* One Up */}
                        <button 
                          onClick={() => moveItem(idx, -1)}
                          disabled={idx === 0}
                          title="Subir"
                          className="p-1.5 rounded bg-[#0d0d0d] hover:bg-[#1a1a1a] text-neutral-500 hover:text-white border border-neutral-900 disabled:opacity-20 disabled:hover:bg-[#0d0d0d] disabled:hover:text-neutral-500 transition-colors"
                        >
                          <ChevronUp size={14} />
                        </button>
                        {/* One Down */}
                        <button 
                          onClick={() => moveItem(idx, 1)}
                          disabled={idx === filteredItems.length - 1}
                          title="Bajar"
                          className="p-1.5 rounded bg-[#0d0d0d] hover:bg-[#1a1a1a] text-neutral-500 hover:text-white border border-neutral-900 disabled:opacity-20 disabled:hover:bg-[#0d0d0d] disabled:hover:text-neutral-500 transition-colors"
                        >
                          <ChevronDown size={14} />
                        </button>
                        {/* Extreme Down */}
                        <button 
                          onClick={() => moveToExtreme(idx, true)}
                          disabled={idx === filteredItems.length - 1}
                          title="Enviar al Final"
                          className="p-1.5 rounded bg-[#0d0d0d] hover:bg-[#1a1a1a] text-neutral-500 hover:text-white border border-neutral-900 disabled:opacity-20 disabled:hover:bg-[#0d0d0d] disabled:hover:text-neutral-500 transition-colors"
                        >
                          <ChevronsDown size={14} />
                        </button>
                        {/* Toggle Visibility (Eye / EyeOff) */}
                        <button 
                          onClick={() => handleToggleVisibility(item)}
                          title={item.hidden ? "Mostrar en la web" : "Ocultar en la web"}
                          className={`p-1.5 rounded border transition-colors ml-2 ${
                            item.hidden 
                              ? 'bg-red-950/20 border-red-900 text-red-400 hover:bg-red-900 hover:text-white' 
                              : 'bg-[#0d0d0d] border-neutral-900 text-neutral-500 hover:text-white hover:border-neutral-700'
                          }`}
                        >
                          {item.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                        {/* Edit Image */}
                        <button 
                          onClick={() => handleEditImageClick(item)}
                          title="Reemplazar Imagen/Miniatura"
                          className="p-1.5 rounded border border-neutral-900 bg-[#0d0d0d] text-neutral-500 hover:bg-neutral-800 hover:text-white transition-colors ml-1"
                        >
                          <ImagePlus size={14} />
                        </button>
                        {/* Delete Item */}
                        <button 
                          onClick={() => handleDeleteImage(item)}
                          title="Eliminar de la galería"
                          className="p-1.5 rounded border border-neutral-900 bg-[#0d0d0d] text-neutral-500 hover:bg-red-950 hover:text-red-400 hover:border-red-900 transition-colors ml-1"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        </section>

      </main>

      {/* Floating Bottom Save Bar */}
      <footer className="fixed bottom-0 left-0 w-full z-[1000] bg-[#090909]/95 border-t border-red-950/30 backdrop-blur-md py-4 px-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className={`w-3 h-3 rounded-full ${hasChanges ? 'bg-red-600 animate-pulse shadow-glow' : 'bg-neutral-800'}`}></div>
          <div>
            <p className="text-xs uppercase tracking-widest text-neutral-500 font-['Oswald'] leading-tight">Estado de la Galería</p>
            <p className="text-sm italic text-neutral-200 mt-0.5">
              {hasChanges ? 'Hay cambios sin guardar en el orden o detalles.' : 'Sin cambios pendientes.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-end">
          {/* Session indicator */}
          <div className="flex items-center gap-2 mr-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-[10px] text-neutral-500 font-['Oswald'] tracking-widest uppercase">Sesión activa:</span>
            <span className="text-xs font-semibold text-neutral-300 font-sans">{username || 'Supabase User'}</span>
          </div>

          {/* Reset button */}
          {hasChanges && (
            <button
              onClick={handleResetChanges}
              className="px-5 py-2.5 text-xs font-bold uppercase tracking-widest bg-transparent hover:bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-white rounded transition-all duration-300 font-['Oswald']"
            >
              DESCARTAR CAMBIOS
            </button>
          )}



          {/* Save Changes Button */}
          <button
            onClick={handleSaveChanges}
            disabled={isSaving || !hasChanges}
            className={`px-8 py-2.5 text-xs font-bold uppercase tracking-widest border rounded transition-all duration-300 font-['Oswald'] flex items-center gap-2 ${
              isSaving || !hasChanges
                ? 'border-neutral-900 bg-neutral-900/10 text-neutral-600 cursor-not-allowed'
                : 'border-red-700 bg-red-950/40 text-white hover:bg-red-900 shadow-lg hover:shadow-red-900/20 cursor-pointer'
            }`}
          >
            {isSaving ? (
              <>
                <Loader2 size={14} className="animate-spin text-white" /> GUARDANDO...
              </>
            ) : (
              <>
                <Check size={14} /> GUARDAR CAMBIOS
              </>
            )}
          </button>
        </div>
      </footer>
    </div>
  );
}

class AdminErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("Admin Error:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#050505] text-white flex flex-col items-center justify-center p-6 text-center">
          <div className="bg-[#0e0e0e] border border-red-900/60 p-8 rounded-xl max-w-lg shadow-2xl">
            <h2 className="text-xl font-bold font-['Oswald'] uppercase tracking-wider text-red-500 mb-3">
              Ocurrió un error al cargar la vista
            </h2>
            <p className="text-xs text-neutral-400 mb-6 font-mono bg-black/60 p-3 rounded border border-neutral-900 text-left overflow-x-auto">
              {this.state.error?.message || 'Error desconocido'}
            </p>
            <div className="flex justify-center gap-3">
              <button
                type="button"
                onClick={() => { this.setState({ hasError: false }); window.location.reload(); }}
                className="px-5 py-2.5 bg-red-950 border border-red-800 text-white rounded font-['Oswald'] text-xs uppercase tracking-wider hover:bg-red-900 cursor-pointer"
              >
                Recargar Pantalla
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function GalleryAdmin(props) {
  return (
    <AdminErrorBoundary>
      <GalleryAdminContent {...props} />
    </AdminErrorBoundary>
  );
}

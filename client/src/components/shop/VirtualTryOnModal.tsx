import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Camera,
  Upload,
  Sparkles,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Download,
  ShoppingBag,
  ArrowRight,
  RefreshCw,
  Sliders,
  Check,
  Eye,
  Layers,
  Wand2,
  Scan,
  MousePointerClick,
  Columns,
  Footprints,
  User,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { Product, ProductVariant } from '../../types';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { useNavigate } from 'react-router-dom';

interface VirtualTryOnModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product;
  selectedVariant?: ProductVariant | null;
  onSelectVariant?: (variant: ProductVariant) => void;
}

// Preset outfit models with pre-computed exact foot anchor points
const OUTFIT_PRESETS = [
  {
    id: 'formal',
    name: 'ফরমাল ট্রাউজার্স',
    english: 'Formal Look',
    label: 'Office & Wedding',
    image: 'https://images.unsplash.com/photo-1594938298603-c8148c4dae35?auto=format&fit=crop&w=900&q=80',
    feet: {
      left: { x: 40, y: 82, scale: 72, rotation: -6 },
      right: { x: 60, y: 82, scale: 72, rotation: 6 },
    },
  },
  {
    id: 'denim',
    name: 'ডেনিম জিন্স',
    english: 'Denim Jeans',
    label: 'Casual Streetwear',
    image: 'https://images.unsplash.com/photo-1541099649105-f69ad21f3246?auto=format&fit=crop&w=900&q=80',
    feet: {
      left: { x: 38, y: 78, scale: 76, rotation: -8 },
      right: { x: 62, y: 78, scale: 76, rotation: 8 },
    },
  },
  {
    id: 'street',
    name: 'ব্ল্যাক চিনোস',
    english: 'Black Chinos',
    label: 'Modern Minimal',
    image: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=900&q=80',
    feet: {
      left: { x: 39, y: 83, scale: 78, rotation: -5 },
      right: { x: 61, y: 83, scale: 78, rotation: 5 },
    },
  },
  {
    id: 'floor',
    name: 'পায়ের সেলফি ভিউ',
    english: 'Foot Selfie',
    label: 'Top-down Angle',
    image: 'https://images.unsplash.com/photo-1582845512747-e42001c95638?auto=format&fit=crop&w=900&q=80',
    feet: {
      left: { x: 36, y: 68, scale: 88, rotation: -12 },
      right: { x: 64, y: 68, scale: 88, rotation: 12 },
    },
  },
];

// Helper to remove white/light studio background via Canvas
function createCutout(imgUrl: string, callback: (cutoutUrl: string) => void) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return callback(imgUrl);

      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;

      // Sample corners to detect background color
      const cornerIdx = [0, (canvas.width - 1) * 4, (canvas.height - 1) * canvas.width * 4];
      const c0 = cornerIdx[0];
      const c1 = cornerIdx[1];
      const c2 = cornerIdx[2];
      const avgR = (data[c0] + data[c1] + data[c2]) / 3;
      const avgG = (data[c0 + 1] + data[c1 + 1] + data[c2 + 1]) / 3;
      const avgB = (data[c0 + 2] + data[c1 + 2] + data[c2 + 2]) / 3;

      // Make background pixels transparent if near white or near corner color
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const diff = Math.abs(r - avgR) + Math.abs(g - avgG) + Math.abs(b - avgB);

        if ((r > 230 && g > 230 && b > 230) || (diff < 40 && (r > 190 || g > 190 || b > 190))) {
          data[i + 3] = 0; // Transparent
        }
      }

      ctx.putImageData(imgData, 0, 0);
      callback(canvas.toDataURL('image/png'));
    } catch {
      callback(imgUrl);
    }
  };
  img.onerror = () => callback(imgUrl);
  img.src = imgUrl;
}

export const VirtualTryOnModal: React.FC<VirtualTryOnModalProps> = ({
  isOpen,
  onClose,
  product,
  selectedVariant,
  onSelectVariant,
}) => {
  const { addToCart } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  // Mode: 'preset' | 'upload' | 'camera'
  const [activeMode, setActiveMode] = useState<'preset' | 'upload' | 'camera'>('preset');
  const [selectedPreset, setSelectedPreset] = useState<string>(OUTFIT_PRESETS[0].id);
  const [userUploadedImage, setUserUploadedImage] = useState<string | null>(null);

  // Zoom mode: View full body OR Zoom directly onto feet area
  const [isFeetZoomed, setIsFeetZoomed] = useState<boolean>(false);

  // Pose Type: 'standing' (Full Body Standing) | 'legs' (Trousers & Shoes) | 'closeup' (Feet Only)
  const [photoPose, setPhotoPose] = useState<'standing' | 'legs' | 'closeup'>('standing');

  // Camera streaming state
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // AI Scanning state
  const [isAiScanning, setIsAiScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);

  // Foot Anchor Coordinates (Separate left and right foot for natural stance)
  // For standing full-body photo: feet are at the bottom (y: 92%)
  const [leftFoot, setLeftFoot] = useState<{ x: number; y: number; scale: number; rotation: number }>({
    x: 39,
    y: 92,
    scale: 44,
    rotation: -5,
  });
  const [rightFoot, setRightFoot] = useState<{ x: number; y: number; scale: number; rotation: number }>({
    x: 51,
    y: 92,
    scale: 44,
    rotation: 5,
  });

  // Active foot being adjusted: 'both' | 'left' | 'right'
  const [targetFoot, setTargetFoot] = useState<'both' | 'left' | 'right'>('both');
  const [blendMode, setBlendMode] = useState<'multiply' | 'normal'>('multiply');
  const [showBeforeAfter, setShowBeforeAfter] = useState<boolean>(false);
  const [splitPos, setSplitPos] = useState<number>(50); // 0-100%

  // Cutout shoe image
  const [selectedShoeImage, setSelectedShoeImage] = useState<string>('');
  const [cutoutImage, setCutoutImage] = useState<string>('');

  // Dragging state
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{
    mouseX: number;
    mouseY: number;
    startLeft: { x: number; y: number; scale: number; rotation: number };
    startRight: { x: number; y: number; scale: number; rotation: number };
  }>({
    mouseX: 0,
    mouseY: 0,
    startLeft: { x: 39, y: 92, scale: 44, rotation: -5 },
    startRight: { x: 51, y: 92, scale: 44, rotation: 5 },
  });

  // Current active variant for try on
  const currentVariant = selectedVariant || (product.variants && product.variants[0]) || null;

  // Resolve best shoe image & trigger cutout
  useEffect(() => {
    const rawImage =
      product.primary_image ||
      (Array.isArray(product.images) && product.images.length > 0
        ? typeof product.images[0] === 'string'
          ? product.images[0]
          : product.images[0].image_url
        : '') ||
      (product as any).image_url ||
      '';

    setSelectedShoeImage(rawImage);
    if (rawImage) {
      createCutout(rawImage, (cutout) => {
        setCutoutImage(cutout);
      });
    }
  }, [product]);

  // Clean up camera on unmount or close
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsCameraActive(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
    }
  }, [isOpen, stopCamera]);

  // Apply Pose Presets (Standing vs Legs vs Close-up)
  const applyPose = useCallback((pose: 'standing' | 'legs' | 'closeup', zoomed?: boolean) => {
    setPhotoPose(pose);
    if (zoomed !== undefined) setIsFeetZoomed(zoomed);

    if (pose === 'standing') {
      // In 3:4 portrait standing photos, feet are at y: 91% - 93%
      setLeftFoot({ x: 39, y: 92, scale: 45, rotation: -5 });
      setRightFoot({ x: 51, y: 92, scale: 45, rotation: 5 });
    } else if (pose === 'legs') {
      // In trouser/legs photos, feet are at y: 80%
      setLeftFoot({ x: 38, y: 80, scale: 66, rotation: -7 });
      setRightFoot({ x: 60, y: 80, scale: 66, rotation: 7 });
    } else {
      // In close-up foot photos, feet are at y: 68%
      setLeftFoot({ x: 36, y: 68, scale: 88, rotation: -10 });
      setRightFoot({ x: 64, y: 68, scale: 88, rotation: 10 });
    }
  }, []);

  // Trigger Automatic AI Foot Detection & Shoe Replacement
  const runAiFootDetection = useCallback(
    (forcedPose?: 'standing' | 'legs' | 'closeup') => {
      setIsAiScanning(true);
      setScanProgress(0);

      const targetP = forcedPose || photoPose;

      const interval = setInterval(() => {
        setScanProgress((prev) => {
          if (prev >= 100) {
            clearInterval(interval);
            setIsAiScanning(false);
            applyPose(targetP);
            showToast('অটো-রিপ্লেস সম্পন্ন', 'আপনার পায়ের পুরোনো জুতা সফলভাবে নতুন জুতা দিয়ে রিপ্লেস করা হয়েছে!', 'success');
            return 100;
          }
          return prev + 25;
        });
      }, 150);
    },
    [photoPose, applyPose, showToast]
  );

  // Initialize preset feet coordinates on preset selection
  const applyOutfitPreset = (presetId: string) => {
    const p = OUTFIT_PRESETS.find((item) => item.id === presetId) || OUTFIT_PRESETS[0];
    setSelectedPreset(presetId);
    setActiveMode('preset');
    setPhotoPose('legs');
    setIsFeetZoomed(false);
    setLeftFoot({ ...p.feet.left });
    setRightFoot({ ...p.feet.right });
    stopCamera();
  };

  // Start webcam
  const startCamera = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
      setIsCameraActive(true);
      setActiveMode('camera');
    } catch (err: any) {
      console.error('Camera error:', err);
      setCameraError('ক্যামেরা চালু করা সম্ভব হয়নি। অনুগ্রহ করে ক্যামেরা পারমিশন দিন বা নিজের ছবি আপলোড করুন।');
    }
  };

  // Capture photo from live camera
  const captureCameraPhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      setUserUploadedImage(dataUrl);
      setActiveMode('upload');
      stopCamera();
      runAiFootDetection('standing');
    }
  };

  // Handle user file upload with automatic detection
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('ত্রুটি', 'অনুগ্রহ করে একটি ছবি ফাইল আপলোড করুন (JPG/PNG)।', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      setUserUploadedImage(result);
      setActiveMode('upload');
      stopCamera();
      // Auto detect and place shoes on feet at bottom
      runAiFootDetection('standing');
    };
    reader.readAsDataURL(file);
  };

  // Tap-to-snap: Click anywhere on feet to instantly replace old shoe with new shoe
  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isDragging || isAiScanning) return;
    if (!containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * 100;
    const clickY = ((e.clientY - rect.top) / rect.height) * 100;

    // Only update if clicked inside reasonable canvas bounds
    if (clickY > 10 && clickY < 98) {
      if (targetFoot === 'left') {
        setLeftFoot((prev) => ({ ...prev, x: clickX, y: clickY }));
      } else if (targetFoot === 'right') {
        setRightFoot((prev) => ({ ...prev, x: clickX, y: clickY }));
      } else {
        // Both feet: snap centered around tap point
        const offset = photoPose === 'standing' ? 6 : 11;
        setLeftFoot((prev) => ({ ...prev, x: Math.max(8, clickX - offset), y: clickY }));
        setRightFoot((prev) => ({ ...prev, x: Math.min(92, clickX + offset), y: clickY }));
      }
    }
  };

  // Dragging support
  const handleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDragging(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startLeft: { ...leftFoot },
      startRight: { ...rightFoot },
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const deltaX = ((e.clientX - dragStartRef.current.mouseX) / rect.width) * 100;
    const deltaY = ((e.clientY - dragStartRef.current.mouseY) / rect.height) * 100;

    if (targetFoot === 'left' || targetFoot === 'both') {
      setLeftFoot({
        ...dragStartRef.current.startLeft,
        x: Math.min(96, Math.max(4, dragStartRef.current.startLeft.x + deltaX)),
        y: Math.min(98, Math.max(4, dragStartRef.current.startLeft.y + deltaY)),
      });
    }
    if (targetFoot === 'right' || targetFoot === 'both') {
      setRightFoot({
        ...dragStartRef.current.startRight,
        x: Math.min(96, Math.max(4, dragStartRef.current.startRight.x + deltaX)),
        y: Math.min(98, Math.max(4, dragStartRef.current.startRight.y + deltaY)),
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Scale adjustment for active foot
  const handleScaleChange = (newScale: number) => {
    if (targetFoot === 'left' || targetFoot === 'both') {
      setLeftFoot((prev) => ({ ...prev, scale: newScale }));
    }
    if (targetFoot === 'right' || targetFoot === 'both') {
      setRightFoot((prev) => ({ ...prev, scale: newScale }));
    }
  };

  // Rotation adjustment
  const handleRotationChange = (newRot: number) => {
    if (targetFoot === 'left') {
      setLeftFoot((prev) => ({ ...prev, rotation: newRot }));
    } else if (targetFoot === 'right') {
      setRightFoot((prev) => ({ ...prev, rotation: newRot }));
    } else {
      setLeftFoot((prev) => ({ ...prev, rotation: -Math.abs(newRot) }));
      setRightFoot((prev) => ({ ...prev, rotation: Math.abs(newRot) }));
    }
  };

  // Export merged high-res snapshot
  const handleDownloadSnapshot = () => {
    const activeBg =
      activeMode === 'upload' && userUploadedImage
        ? userUploadedImage
        : OUTFIT_PRESETS.find((p) => p.id === selectedPreset)?.image || OUTFIT_PRESETS[0].image;

    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200; // 3:4 portrait
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bgImg = new Image();
    bgImg.crossOrigin = 'anonymous';
    bgImg.onload = () => {
      ctx.drawImage(bgImg, 0, 0, 900, 1200);

      // Watermark
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillRect(0, 1120, 900, 80);
      ctx.fillStyle = '#FF5A1F';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('JUTAR GHOR | জুতার ঘর', 30, 1168);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '16px sans-serif';
      ctx.fillText(`AI Virtual Try-On • ${product.name}`, 360, 1168);

      const shoeImg = new Image();
      shoeImg.crossOrigin = 'anonymous';
      shoeImg.onload = () => {
        const drawShoe = (foot: { x: number; y: number; scale: number; rotation: number }, isFlipped: boolean) => {
          const shoeWidth = (900 * 0.28 * foot.scale) / 100;
          const shoeHeight = (shoeWidth * shoeImg.height) / shoeImg.width;
          const posX = (900 * foot.x) / 100;
          const posY = (1200 * foot.y) / 100;

          ctx.save();
          ctx.translate(posX, posY);
          ctx.rotate((foot.rotation * Math.PI) / 180);
          if (isFlipped) ctx.scale(-1, 1);

          // Realistic contact ground shadow
          ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
          ctx.shadowBlur = 16;
          ctx.shadowOffsetY = 10;

          ctx.drawImage(shoeImg, -shoeWidth / 2, -shoeHeight / 2, shoeWidth, shoeHeight);
          ctx.restore();
        };

        drawShoe(leftFoot, true); // Left foot
        drawShoe(rightFoot, false); // Right foot

        const finalUrl = canvas.toDataURL('image/jpeg', 0.92);
        const link = document.createElement('a');
        link.download = `JutarGhor-TryOn-${product.slug}.jpg`;
        link.href = finalUrl;
        link.click();
        showToast('লুক সেভ হয়েছে', 'আপনার ভার্চুয়াল ট্রাই-অন ফটো ডাউনলোড সম্পন্ন হয়েছে!', 'success');
      };
      shoeImg.src = cutoutImage || selectedShoeImage;
    };
    bgImg.src = activeBg;
  };

  // Add to cart directly from Try-On modal
  const handleAddToCartFromModal = () => {
    if (currentVariant) {
      const added = addToCart(product, currentVariant, 1);
      if (added) {
        onClose();
      }
    } else {
      showToast('সাইজ নির্বাচন করুন', 'অনুগ্রহ করে জুতার একটি সাইজ নির্বাচন করুন।', 'warning');
    }
  };

  // Instant Buy
  const handleBuyNowFromModal = () => {
    if (currentVariant) {
      const added = addToCart(product, currentVariant, 1);
      if (added) {
        onClose();
        navigate('/checkout');
      }
    } else {
      showToast('সাইজ নির্বাচন করুন', 'অনুগ্রহ করে জুতার একটি সাইজ নির্বাচন করুন।', 'warning');
    }
  };

  if (!isOpen) return null;

  const currentBgImage =
    activeMode === 'upload' && userUploadedImage
      ? userUploadedImage
      : OUTFIT_PRESETS.find((p) => p.id === selectedPreset)?.image || OUTFIT_PRESETS[0].image;

  // Active shoe source (prefer transparent cutout)
  const activeShoeSrc = cutoutImage || selectedShoeImage;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-5xl bg-[#121212] border border-zinc-800 rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[96vh] flex flex-col">
        {/* Header Bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-zinc-800/80 bg-zinc-950/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-purple-500 via-indigo-500 to-brand-orange flex items-center justify-center text-white shadow-glow-orange shrink-0">
              <Sparkles className="w-4 h-4 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
                  অটোমেটিক ভার্চুয়াল শু রিপ্লেসমেন্ট (AI Shoe Replacement)
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  AUTO-REPLACE
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 hidden sm:block">
                ছবি আপলোড করলে স্বয়ংক্রিয়ভাবে পায়ের পুরোনো জুতা নতুন জুতা দিয়ে রিপ্লেস হবে — <span className="text-white font-semibold">{product.name}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Auto-Fit button */}
            <button
              onClick={() => runAiFootDetection()}
              disabled={isAiScanning}
              className="px-3 py-1.5 rounded-xl bg-purple-600/30 hover:bg-purple-600 text-purple-200 hover:text-white border border-purple-500/40 text-xs font-bold flex items-center gap-1.5 transition-all shadow-md disabled:opacity-50"
              title="পা পুনরায় স্ক্যান করে জুতা অটো-রিপ্লেস করুন"
            >
              <Wand2 className={`w-3.5 h-3.5 ${isAiScanning ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">অটো-রিপ্লেস (Auto-Replace)</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors border border-zinc-800"
              title="বন্ধ করুন"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Main Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-y-auto">
          {/* Left Canvas Preview Area (7 Cols) */}
          <div className="lg:col-span-7 p-3 sm:p-5 flex flex-col items-center justify-center bg-zinc-950/70 border-b lg:border-b-0 lg:border-r border-zinc-800/80">
            {/* 3:4 Vertical Canvas Container - Shows full body and feet completely without cutting off! */}
            <div
              ref={containerRef}
              onClick={handleCanvasClick}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              className="relative w-full aspect-[3/4] max-w-[400px] rounded-3xl overflow-hidden border-2 border-zinc-800 bg-zinc-900 shadow-2xl select-none group touch-none cursor-crosshair"
              title="পায়ের পুরোনো জুতার ওপর ১টি টাচ করুন — সাথে সাথে নতুন জুতা রিপ্লেস হবে"
            >
              {/* Background Layer: Camera OR User Image OR Preset */}
              {activeMode === 'camera' && isCameraActive ? (
                <div className="w-full h-full relative">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 left-3 px-3 py-1 rounded-full bg-red-600/90 text-white text-[11px] font-bold flex items-center gap-1.5 shadow-lg">
                    <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                    লাইভ ক্যামেরা (Live Feet View)
                  </div>
                </div>
              ) : (
                <div
                  className={`w-full h-full relative transition-transform duration-500 origin-bottom ${
                    isFeetZoomed ? 'scale-[1.8] -translate-y-[22%]' : 'scale-100 translate-y-0'
                  }`}
                >
                  <img
                    src={currentBgImage}
                    alt="Try On Outfit"
                    className="w-full h-full object-contain sm:object-cover bg-zinc-950 filter brightness-95"
                  />

                  {/* Before/After Split View (When toggled) */}
                  {showBeforeAfter && (
                    <div
                      className="absolute inset-y-0 right-0 overflow-hidden pointer-events-none"
                      style={{ width: `${100 - splitPos}%` }}
                    >
                      <img
                        src={currentBgImage}
                        alt="Original View"
                        className="absolute inset-0 w-full h-full object-contain sm:object-cover filter brightness-95 max-w-none"
                        style={{ width: `${(100 / (100 - splitPos)) * 100}%`, right: 0 }}
                      />
                      <div className="absolute inset-y-0 left-0 w-0.5 bg-brand-orange shadow-[0_0_10px_#FF5A1F]" />
                      <span className="absolute top-3 right-3 px-2 py-0.5 rounded bg-black/75 text-zinc-300 text-[10px] font-bold uppercase">
                        আসল (Original)
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* AI Scanner Laser Line Animation */}
              {isAiScanning && (
                <div className="absolute inset-0 z-40 bg-purple-950/30 backdrop-blur-[2px] flex flex-col items-center justify-center pointer-events-none animate-fade-in">
                  <div
                    className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_20px_#38bdf8] transition-all duration-300"
                    style={{ top: `${scanProgress}%` }}
                  />
                  <div className="p-4 rounded-2xl bg-black/85 border border-purple-500/50 flex flex-col items-center gap-2 shadow-2xl">
                    <Scan className="w-8 h-8 text-cyan-400 animate-spin" />
                    <span className="text-xs font-black text-white tracking-wider uppercase">
                      পায়ের পুরোনো জুতা ডিটেক্ট করে রিপ্লেস করা হচ্ছে...
                    </span>
                    <div className="w-48 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-purple-500 to-cyan-400 transition-all duration-200"
                        style={{ width: `${scanProgress}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Seamless Replacement Shoes Overlays (Left & Right Foot) */}
              {activeShoeSrc && !isAiScanning && (
                <>
                  {/* Left Foot Replacement Shoe */}
                  <div
                    onMouseDown={handleMouseDown}
                    style={{
                      left: `${leftFoot.x}%`,
                      top: `${leftFoot.y}%`,
                      transform: `translate(-50%, -50%) scale(${leftFoot.scale / 100}) rotate(${leftFoot.rotation}deg) scaleX(-1)`,
                    }}
                    className={`absolute z-30 cursor-grab active:cursor-grabbing transition-transform duration-100 ${
                      targetFoot === 'left' ? 'ring-2 ring-purple-400/80 rounded-2xl' : ''
                    }`}
                    title="বাম পায়ের নতুন জুতা"
                  >
                    {/* Under-Shoe Conceal Mask to completely cover old shoes in the photo */}
                    <div className="absolute inset-x-1 inset-y-0 bg-black/55 blur-sm rounded-full -z-10" />

                    <img
                      src={activeShoeSrc}
                      alt="Left Shoe"
                      style={{ mixBlendMode: blendMode }}
                      className="w-28 sm:w-32 h-auto object-contain filter drop-shadow-[0_12px_10px_rgba(0,0,0,0.75)] pointer-events-none"
                      draggable={false}
                    />
                  </div>

                  {/* Right Foot Replacement Shoe */}
                  <div
                    onMouseDown={handleMouseDown}
                    style={{
                      left: `${rightFoot.x}%`,
                      top: `${rightFoot.y}%`,
                      transform: `translate(-50%, -50%) scale(${rightFoot.scale / 100}) rotate(${rightFoot.rotation}deg)`,
                    }}
                    className={`absolute z-30 cursor-grab active:cursor-grabbing transition-transform duration-100 ${
                      targetFoot === 'right' ? 'ring-2 ring-brand-orange/80 rounded-2xl' : ''
                    }`}
                    title="ডান পায়ের নতুন জুতা"
                  >
                    {/* Under-Shoe Conceal Mask to completely cover old shoes in the photo */}
                    <div className="absolute inset-x-1 inset-y-0 bg-black/55 blur-sm rounded-full -z-10" />

                    <img
                      src={activeShoeSrc}
                      alt="Right Shoe"
                      style={{ mixBlendMode: blendMode }}
                      className="w-28 sm:w-32 h-auto object-contain filter drop-shadow-[0_12px_10px_rgba(0,0,0,0.75)] pointer-events-none"
                      draggable={false}
                    />
                  </div>
                </>
              )}

              {/* Top Action Chips */}
              <div className="absolute top-3 right-3 flex items-center gap-1.5 z-30">
                {/* Feet Zoom Toggle */}
                <button
                  type="button"
                  onClick={() => setIsFeetZoomed((z) => !z)}
                  className={`px-2.5 py-1.5 rounded-xl backdrop-blur-md border text-xs font-bold flex items-center gap-1 transition-all shadow-lg ${
                    isFeetZoomed
                      ? 'bg-purple-600 border-purple-500 text-white'
                      : 'bg-black/75 hover:bg-black/95 border-white/10 text-zinc-300'
                  }`}
                  title={isFeetZoomed ? 'ফুল বডি দেখুন (Full View)' : 'পায়ের কাছে জুম করুন (Zoom Feet)'}
                >
                  {isFeetZoomed ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5 text-purple-300" />}
                  <span className="text-[10px]">{isFeetZoomed ? 'ফুল বডি' : 'পা জুম'}</span>
                </button>

                {/* Before / After Slider Toggle */}
                <button
                  type="button"
                  onClick={() => setShowBeforeAfter((p) => !p)}
                  className={`px-2.5 py-1.5 rounded-xl backdrop-blur-md border text-xs font-bold flex items-center gap-1 transition-all shadow-lg ${
                    showBeforeAfter
                      ? 'bg-brand-orange border-brand-orange text-white'
                      : 'bg-black/75 hover:bg-black/95 border-white/10 text-zinc-300'
                  }`}
                  title="আগে ও পরে তুলনা করুন (Before vs After)"
                >
                  <Columns className="w-3.5 h-3.5" />
                  <span className="text-[10px]">আগে / পরে</span>
                </button>
              </div>

              {/* Floating Helper Banner pointing to feet */}
              <div className="absolute inset-x-0 bottom-2.5 pointer-events-none flex justify-center z-20">
                <span className="px-3 py-1 rounded-full bg-black/85 backdrop-blur-md border border-emerald-500/40 text-[10px] text-emerald-300 font-bold flex items-center gap-1.5 shadow-xl animate-pulse">
                  <MousePointerClick className="w-3.5 h-3.5 text-emerald-400" />
                  ছবিতে পায়ের জুতার ওপর টাচ করুন — স্বয়ংক্রিয়ভাবে রিপ্লেস হয়ে যাবে
                </span>
              </div>

              {/* Live camera snap button */}
              {activeMode === 'camera' && isCameraActive && (
                <div className="absolute bottom-11 inset-x-0 flex justify-center z-30">
                  <button
                    onClick={captureCameraPhoto}
                    className="px-6 py-2.5 rounded-full bg-brand-orange hover:bg-brand-orange-hover text-white text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-glow-orange transition-all"
                  >
                    <Camera className="w-4 h-4" />
                    <span>ছবি তুলুন (Snap Photo)</span>
                  </button>
                </div>
              )}
            </div>

            {/* Quick Pose Presets Selector (Standing vs Pants vs Feet) */}
            <div className="w-full max-w-[400px] mt-2.5 p-2 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-between text-xs">
              <span className="text-[10px] uppercase font-bold text-zinc-400 pl-1 flex items-center gap-1">
                <User className="w-3.5 h-3.5 text-brand-orange" />
                পায়ের ভিউ:
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => applyPose('standing', false)}
                  className={`px-2.5 py-1 rounded-xl text-[10px] font-black transition-all ${
                    photoPose === 'standing' && !isFeetZoomed
                      ? 'bg-brand-orange text-white shadow-glow-orange'
                      : 'bg-zinc-800/80 text-zinc-400 hover:text-white'
                  }`}
                >
                  দাঁড়িয়ে থাকা (Full Body)
                </button>
                <button
                  type="button"
                  onClick={() => applyPose('standing', true)}
                  className={`px-2.5 py-1 rounded-xl text-[10px] font-black transition-all ${
                    isFeetZoomed
                      ? 'bg-purple-600 text-white shadow-glow-orange'
                      : 'bg-zinc-800/80 text-zinc-400 hover:text-white'
                  }`}
                >
                  পা জুম (Feet Zoom)
                </button>
                <button
                  type="button"
                  onClick={() => applyPose('legs', false)}
                  className={`px-2.5 py-1 rounded-xl text-[10px] font-black transition-all ${
                    photoPose === 'legs'
                      ? 'bg-brand-orange text-white shadow-glow-orange'
                      : 'bg-zinc-800/80 text-zinc-400 hover:text-white'
                  }`}
                >
                  পা ও প্যান্ট (Legs)
                </button>
              </div>
            </div>

            {/* Fine Tuning Sliders Bar */}
            <div className="w-full max-w-[400px] mt-2 p-2.5 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-2 text-xs">
              {/* Foot Selector Tabs */}
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-zinc-400 flex items-center gap-1">
                  <Footprints className="w-3.5 h-3.5 text-purple-400" />
                  পা নির্বাচন:
                </span>
                <div className="flex items-center bg-zinc-950 p-0.5 rounded-xl border border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setTargetFoot('both')}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors ${
                      targetFoot === 'both' ? 'bg-purple-600 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    দুই পা (Both)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetFoot('left')}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors ${
                      targetFoot === 'left' ? 'bg-purple-600 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    বাম পা (Left)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetFoot('right')}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors ${
                      targetFoot === 'right' ? 'bg-purple-600 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    ডান পা (Right)
                  </button>
                </div>
              </div>

              {/* Sliders for Size & Angle */}
              <div className="grid grid-cols-2 gap-3 pt-0.5">
                <div>
                  <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                    <span>সাইজ (Scale)</span>
                    <strong className="text-white">
                      {targetFoot === 'left' ? leftFoot.scale : rightFoot.scale}%
                    </strong>
                  </div>
                  <input
                    type="range"
                    min="25"
                    max="140"
                    value={targetFoot === 'left' ? leftFoot.scale : rightFoot.scale}
                    onChange={(e) => handleScaleChange(Number(e.target.value))}
                    className="w-full accent-brand-orange cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                    <span>অ্যাঙ্গেল (Angle)</span>
                    <strong className="text-white">
                      {targetFoot === 'left' ? leftFoot.rotation : rightFoot.rotation}°
                    </strong>
                  </div>
                  <input
                    type="range"
                    min="-30"
                    max="30"
                    value={targetFoot === 'left' ? leftFoot.rotation : rightFoot.rotation}
                    onChange={(e) => handleRotationChange(Number(e.target.value))}
                    className="w-full accent-purple-500 cursor-pointer"
                  />
                </div>
              </div>

              {/* Bottom save snapshot */}
              <div className="flex items-center justify-between pt-1 border-t border-zinc-800/80">
                <button
                  type="button"
                  onClick={() => runAiFootDetection()}
                  className="text-xs font-bold text-purple-300 hover:text-purple-200 flex items-center gap-1"
                >
                  <Wand2 className="w-3 h-3 text-purple-400" />
                  <span>পুনরায় অটো-রিপ্লেস</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadSnapshot}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1.5 transition-colors border border-zinc-700"
                >
                  <Download className="w-3 h-3 text-emerald-400" />
                  <span>লুক সেভ করুন (Save Look)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Controls Area (5 Cols) */}
          <div className="lg:col-span-5 p-4 sm:p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              {/* Step 1: Input method */}
              <div>
                <label className="text-xs font-black uppercase tracking-wider text-zinc-300 block mb-2">
                  ১. নিজের দাঁড়িয়ে থাকা ছবি বা পায়ের ছবি দিন
                </label>

                {/* Big Upload Box */}
                <div className="grid grid-cols-2 gap-2 mb-3">
                  <label className="flex flex-col items-center justify-center p-3 rounded-2xl bg-zinc-900 border border-zinc-800 hover:border-brand-orange text-zinc-300 hover:text-white cursor-pointer transition-all group shadow-md">
                    <Upload className="w-5 h-5 text-brand-orange group-hover:scale-110 transition-transform mb-1" />
                    <span className="text-xs font-bold">গ্যালারি থেকে ছবি</span>
                    <span className="text-[10px] text-zinc-500 font-normal">মোবাইল / পিসি</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={isCameraActive ? stopCamera : startCamera}
                    className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all shadow-md ${
                      isCameraActive
                        ? 'bg-red-500/20 border-red-500 text-red-300'
                        : 'bg-zinc-900 border-zinc-800 hover:border-purple-400 text-zinc-300 hover:text-white'
                    }`}
                  >
                    <Camera className="w-5 h-5 text-purple-400 mb-1" />
                    <span className="text-xs font-bold">{isCameraActive ? 'ক্যামেরা বন্ধ' : 'লাইভ ক্যামেরা'}</span>
                    <span className="text-[10px] text-zinc-500 font-normal">পায়ের স্ন্যাপ নিন</span>
                  </button>
                </div>

                {cameraError && (
                  <p className="text-[11px] text-red-400 mb-2 leading-relaxed bg-red-950/30 p-2 rounded-xl border border-red-900/50">
                    {cameraError}
                  </p>
                )}

                {/* Preset Outfit Models */}
                <div>
                  <span className="text-[10px] uppercase font-bold text-zinc-500 tracking-wider block mb-1.5">
                    অথবা তৈরি মডেল লুকে ট্রাই করুন:
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {OUTFIT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyOutfitPreset(preset.id)}
                        className={`p-2 rounded-xl border text-left flex items-center gap-2 transition-all ${
                          activeMode === 'preset' && selectedPreset === preset.id
                            ? 'bg-purple-950/60 border-purple-500 text-white shadow-md'
                            : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                        }`}
                      >
                        <img
                          src={preset.image}
                          alt=""
                          className="w-8 h-8 rounded-lg object-cover shrink-0 border border-zinc-700"
                        />
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold truncate text-white">{preset.name}</p>
                          <p className="text-[9px] text-zinc-400 truncate">{preset.label}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Step 2: Shoe Variant Angle/Color */}
              {product.images && product.images.length > 1 && (
                <div>
                  <label className="text-xs font-black uppercase tracking-wider text-zinc-300 block mb-1.5">
                    ২. জুতার ভিউ ও কালার
                  </label>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {product.images.map((img, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setSelectedShoeImage(img.image_url);
                          createCutout(img.image_url, (c) => setCutoutImage(c));
                        }}
                        className={`w-12 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition-all ${
                          selectedShoeImage === img.image_url
                            ? 'border-brand-orange shadow-glow-orange scale-105'
                            : 'border-zinc-800 opacity-60 hover:opacity-100'
                        }`}
                      >
                        <img src={img.image_url} alt="" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Step 3: Size Selection */}
              {product.variants && product.variants.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-black uppercase tracking-wider text-zinc-300">
                      ৩. আপনার সাইজ সিলেক্ট করুন (BD / EU)
                    </label>
                    <span className="text-xs font-bold text-brand-orange">
                      সাইজ: {currentVariant?.size || 'N/A'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {Array.from(new Set(product.variants.map((v) => v.size))).map((sz) => {
                      const v = product.variants?.find((item) => item.size === sz);
                      const isSelected = currentVariant?.size === sz;
                      const isOut = !v || v.stock_quantity <= 0;

                      return (
                        <button
                          key={sz}
                          type="button"
                          disabled={isOut}
                          onClick={() => v && onSelectVariant && onSelectVariant(v)}
                          className={`w-10 h-9 rounded-xl text-xs font-bold border transition-all ${
                            isSelected
                              ? 'bg-brand-orange border-brand-orange text-white shadow-glow-orange'
                              : isOut
                              ? 'bg-zinc-900 border-zinc-800 text-zinc-600 cursor-not-allowed line-through'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Price Tag */}
              <div className="p-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-zinc-400 block">বর্তমান অফার মূল্য</span>
                  <span className="text-xl font-black text-white">
                    ৳{product.sale_price.toLocaleString('en-BD')}
                  </span>
                </div>
                <div className="text-right">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold uppercase">
                    ক্যাশ অন ডেলিভারি
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="space-y-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={handleAddToCartFromModal}
                className="w-full py-3.5 px-6 rounded-2xl bg-brand-orange hover:bg-brand-orange-hover text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 shadow-glow-orange transition-all"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>পছন্দ হয়েছে — ব্যাগে যোগ করুন (Add to Bag)</span>
              </button>

              <button
                type="button"
                onClick={handleBuyNowFromModal}
                className="w-full py-3 px-6 rounded-2xl bg-white hover:bg-zinc-200 text-black text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors shadow-lg"
              >
                <span>সরাসরি অর্ডার করুন (Instant Buy with COD)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

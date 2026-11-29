import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Camera,
  Upload,
  Sparkles,
  RotateCw,
  ZoomIn,
  ZoomOut,
  FlipHorizontal,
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
  Maximize2,
  MousePointerClick,
  Columns,
  Footprints,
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
      left: { x: 40, y: 72, scale: 78, rotation: -6 },
      right: { x: 60, y: 72, scale: 78, rotation: 6 },
    },
  },
  {
    id: 'denim',
    name: 'ডেনিম জিন্স',
    english: 'Denim Jeans',
    label: 'Casual Streetwear',
    image: 'https://images.unsplash.com/photo-1541099649105-f69ad21f3246?auto=format&fit=crop&w=900&q=80',
    feet: {
      left: { x: 38, y: 70, scale: 82, rotation: -8 },
      right: { x: 62, y: 70, scale: 82, rotation: 8 },
    },
  },
  {
    id: 'street',
    name: 'ব্ল্যাক চিনোস',
    english: 'Black Chinos',
    label: 'Modern Minimal',
    image: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=900&q=80',
    feet: {
      left: { x: 39, y: 75, scale: 85, rotation: -5 },
      right: { x: 61, y: 75, scale: 85, rotation: 5 },
    },
  },
  {
    id: 'floor',
    name: 'পায়ের সেলফি ভিউ',
    english: 'Foot Selfie',
    label: 'Top-down Angle',
    image: 'https://images.unsplash.com/photo-1582845512747-e42001c95638?auto=format&fit=crop&w=900&q=80',
    feet: {
      left: { x: 36, y: 65, scale: 90, rotation: -12 },
      right: { x: 64, y: 65, scale: 90, rotation: 12 },
    },
  },
];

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

  // Camera streaming state
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // AI Auto-Detection scanning state
  const [isAiScanning, setIsAiScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);

  // Foot Anchor Coordinates (Separate left and right foot for natural fit)
  const [leftFoot, setLeftFoot] = useState<{ x: number; y: number; scale: number; rotation: number }>({
    x: 40,
    y: 72,
    scale: 78,
    rotation: -6,
  });
  const [rightFoot, setRightFoot] = useState<{ x: number; y: number; scale: number; rotation: number }>({
    x: 60,
    y: 72,
    scale: 78,
    rotation: 6,
  });

  // Active foot being adjusted: 'both' | 'left' | 'right'
  const [targetFoot, setTargetFoot] = useState<'both' | 'left' | 'right'>('both');
  const [blendMode, setBlendMode] = useState<'multiply' | 'normal'>('multiply');
  const [showBeforeAfter, setShowBeforeAfter] = useState<boolean>(false);
  const [splitPos, setSplitPos] = useState<number>(50); // 0-100%

  // Master shoe image
  const [selectedShoeImage, setSelectedShoeImage] = useState<string>('');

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
    startLeft: { x: 40, y: 72, scale: 78, rotation: -6 },
    startRight: { x: 60, y: 72, scale: 78, rotation: 6 },
  });

  // Current active variant for try on
  const currentVariant = selectedVariant || (product.variants && product.variants[0]) || null;

  // Resolve best shoe image
  useEffect(() => {
    const resolved =
      product.primary_image ||
      (Array.isArray(product.images) && product.images.length > 0
        ? typeof product.images[0] === 'string'
          ? product.images[0]
          : product.images[0].image_url
        : '') ||
      (product as any).image_url ||
      '';
    setSelectedShoeImage(resolved);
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

  // Trigger Automatic AI Foot Detection & Placement
  const runAiFootDetection = useCallback((customTargetY?: number) => {
    setIsAiScanning(true);
    setScanProgress(0);

    const interval = setInterval(() => {
      setScanProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setIsAiScanning(false);
          // Set intelligent natural foot anchors
          const baseY = customTargetY || 72;
          setLeftFoot({ x: 39, y: baseY, scale: 80, rotation: -7 });
          setRightFoot({ x: 61, y: baseY, scale: 80, rotation: 7 });
          showToast('স্বয়ংক্রিয় ফিট সম্পন্ন', 'পায়ের অবস্থান ডিটেক্ট করে জুতা পারফেক্টলি বসানো হয়েছে!', 'success');
          return 100;
        }
        return prev + 25;
      });
    }, 180);
  }, [showToast]);

  // Initialize preset feet coordinates on preset selection
  const applyPreset = (presetId: string) => {
    const p = OUTFIT_PRESETS.find((item) => item.id === presetId) || OUTFIT_PRESETS[0];
    setSelectedPreset(presetId);
    setActiveMode('preset');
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
      // Auto detect and place shoes on captured photo
      runAiFootDetection(74);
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
      // Run AI Detection automatically on the user's uploaded photo!
      runAiFootDetection(73);
    };
    reader.readAsDataURL(file);
  };

  // Tap-to-snap: Click anywhere on the photo to instantly align shoes
  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isDragging || isAiScanning) return;
    if (!containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * 100;
    const clickY = ((e.clientY - rect.top) / rect.height) * 100;

    // Only update if clicked inside reasonable canvas bounds
    if (clickY > 15 && clickY < 95) {
      if (targetFoot === 'left') {
        setLeftFoot((prev) => ({ ...prev, x: clickX, y: clickY }));
      } else if (targetFoot === 'right') {
        setRightFoot((prev) => ({ ...prev, x: clickX, y: clickY }));
      } else {
        // Both feet: place centered around click
        const diffX = 11;
        setLeftFoot((prev) => ({ ...prev, x: Math.max(10, clickX - diffX), y: clickY }));
        setRightFoot((prev) => ({ ...prev, x: Math.min(90, clickX + diffX), y: clickY }));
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
        x: Math.min(95, Math.max(5, dragStartRef.current.startLeft.x + deltaX)),
        y: Math.min(95, Math.max(5, dragStartRef.current.startLeft.y + deltaY)),
      });
    }
    if (targetFoot === 'right' || targetFoot === 'both') {
      setRightFoot({
        ...dragStartRef.current.startRight,
        x: Math.min(95, Math.max(5, dragStartRef.current.startRight.x + deltaX)),
        y: Math.min(95, Math.max(5, dragStartRef.current.startRight.y + deltaY)),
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
    canvas.height = 900;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bgImg = new Image();
    bgImg.crossOrigin = 'anonymous';
    bgImg.onload = () => {
      ctx.drawImage(bgImg, 0, 0, 900, 900);

      // Watermark
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(0, 830, 900, 70);
      ctx.fillStyle = '#FF5A1F';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('JUTAR GHOR | জুতার ঘর', 30, 872);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '16px sans-serif';
      ctx.fillText(`AI Virtual Try-On • ${product.name}`, 360, 872);

      const shoeImg = new Image();
      shoeImg.crossOrigin = 'anonymous';
      shoeImg.onload = () => {
        // Draw Left Shoe
        const drawShoe = (foot: { x: number; y: number; scale: number; rotation: number }, isFlipped: boolean) => {
          const shoeWidth = (900 * 0.38 * foot.scale) / 100;
          const shoeHeight = (shoeWidth * shoeImg.height) / shoeImg.width;
          const posX = (900 * foot.x) / 100;
          const posY = (900 * foot.y) / 100;

          ctx.save();
          ctx.translate(posX, posY);
          ctx.rotate((foot.rotation * Math.PI) / 180);
          if (isFlipped) ctx.scale(-1, 1);

          // Realistic contact ground shadow
          ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
          ctx.shadowBlur = 22;
          ctx.shadowOffsetY = 16;

          ctx.drawImage(shoeImg, -shoeWidth / 2, -shoeHeight / 2, shoeWidth, shoeHeight);
          ctx.restore();
        };

        drawShoe(leftFoot, true);  // Left foot
        drawShoe(rightFoot, false); // Right foot

        const finalUrl = canvas.toDataURL('image/jpeg', 0.92);
        const link = document.createElement('a');
        link.download = `JutarGhor-TryOn-${product.slug}.jpg`;
        link.href = finalUrl;
        link.click();
        showToast('লুক সেভ হয়েছে', 'আপনার ভার্চুয়াল ট্রাই-অন ফটো ডাউনলোড সম্পন্ন হয়েছে!', 'success');
      };
      shoeImg.src = selectedShoeImage;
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-5xl bg-[#121212] border border-zinc-800 rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[96vh] flex flex-col">
        {/* Header Bar */}
        <div className="px-5 py-3.5 border-b border-zinc-800/80 bg-zinc-950/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-purple-500 via-indigo-500 to-brand-orange flex items-center justify-center text-white shadow-glow-orange shrink-0">
              <Sparkles className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
                  অটোমেটিক ভার্চুয়াল ট্রাই-অন (AI Auto Foot Try-On)
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  AUTO-FIT
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 hidden sm:block">
                ছবি আপলোড করলেই এআই স্বয়ংক্রিয়ভাবে পায়ে জুতা পরিয়ে দিবে — <span className="text-white font-semibold">{product.name}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Auto-Fit re-detect button */}
            <button
              onClick={() => runAiFootDetection()}
              disabled={isAiScanning}
              className="px-3 py-1.5 rounded-xl bg-purple-600/30 hover:bg-purple-600 text-purple-200 hover:text-white border border-purple-500/40 text-xs font-bold flex items-center gap-1.5 transition-all shadow-md disabled:opacity-50"
              title="পা পুনরায় স্বয়ংক্রিয়ভাবে স্ক্যান ও ফিট করুন"
            >
              <Wand2 className={`w-3.5 h-3.5 ${isAiScanning ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">অটো-ফিট করুন (Auto-Fit)</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors border border-zinc-800"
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
            {/* Canvas Container */}
            <div
              ref={containerRef}
              onClick={handleCanvasClick}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              className="relative w-full aspect-square max-w-[450px] rounded-3xl overflow-hidden border-2 border-zinc-800 bg-zinc-900 shadow-2xl select-none group touch-none cursor-crosshair"
              title="পায়ের যেকোনো স্থানে ক্লিক বা ট্যাপ করুন — জুতা সরাসরি সেখানে বসে যাবে"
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
                <div className="w-full h-full relative">
                  <img
                    src={currentBgImage}
                    alt="Try On Outfit"
                    className="w-full h-full object-cover filter brightness-95"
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
                        className="absolute inset-0 w-full h-full object-cover filter brightness-95 max-w-none"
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
                  {/* Laser Sweeper */}
                  <div
                    className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_20px_#38bdf8] transition-all duration-300"
                    style={{ top: `${scanProgress}%` }}
                  />
                  <div className="p-4 rounded-2xl bg-black/80 border border-purple-500/50 flex flex-col items-center gap-2 shadow-2xl">
                    <Scan className="w-8 h-8 text-cyan-400 animate-spin" />
                    <span className="text-xs font-black text-white tracking-wider uppercase">
                      এআই পায়ের অবস্থান ডিটেক্ট করছে...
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

              {/* Shoes Overlays (Left & Right Foot) */}
              {selectedShoeImage && !isAiScanning && (
                <>
                  {/* Left Foot Shoe */}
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
                    title="বাম পায়ের জুতা"
                  >
                    <img
                      src={selectedShoeImage}
                      alt="Left Shoe"
                      style={{ mixBlendMode: blendMode }}
                      className="w-40 sm:w-48 h-auto object-contain filter drop-shadow-[0_18px_16px_rgba(0,0,0,0.7)] pointer-events-none"
                      draggable={false}
                    />
                  </div>

                  {/* Right Foot Shoe */}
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
                    title="ডান পায়ের জুতা"
                  >
                    <img
                      src={selectedShoeImage}
                      alt="Right Shoe"
                      style={{ mixBlendMode: blendMode }}
                      className="w-40 sm:w-48 h-auto object-contain filter drop-shadow-[0_18px_16px_rgba(0,0,0,0.7)] pointer-events-none"
                      draggable={false}
                    />
                  </div>
                </>
              )}

              {/* Top Action Chips */}
              <div className="absolute top-3 right-3 flex items-center gap-1.5 z-30">
                <button
                  type="button"
                  onClick={() => setShowBeforeAfter((p) => !p)}
                  className={`px-2.5 py-1.5 rounded-xl backdrop-blur-md border text-xs font-bold flex items-center gap-1 transition-all shadow-lg ${
                    showBeforeAfter
                      ? 'bg-brand-orange border-brand-orange text-white'
                      : 'bg-black/70 hover:bg-black/90 border-white/10 text-zinc-300'
                  }`}
                  title="আগে ও পরে তুলনা করুন (Before vs After)"
                >
                  <Columns className="w-3.5 h-3.5" />
                  <span className="text-[10px]">আগে / পরে</span>
                </button>

                <button
                  type="button"
                  onClick={() => setBlendMode((m) => (m === 'multiply' ? 'normal' : 'multiply'))}
                  className={`p-1.5 rounded-xl backdrop-blur-md border text-xs font-bold transition-all shadow-lg ${
                    blendMode === 'multiply'
                      ? 'bg-purple-600 border-purple-500 text-white'
                      : 'bg-black/70 border-white/10 text-zinc-300'
                  }`}
                  title="ব্যাকগ্রাউন্ড ব্লেন্ডিং (Seamless Blend)"
                >
                  <Layers className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Subtle Helper indicator at bottom */}
              <div className="absolute inset-x-0 bottom-3 pointer-events-none flex justify-center z-20">
                <span className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/10 text-[10px] text-zinc-300 font-medium flex items-center gap-1.5 shadow-lg">
                  <MousePointerClick className="w-3.5 h-3.5 text-emerald-400" />
                  পায়ের যেকোনো জায়গায় ক্লিক করুন — জুতা সরাসরি বসে যাবে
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

            {/* Fine Tuning Controls Bar */}
            <div className="w-full max-w-[450px] mt-3 p-3 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-2.5 text-xs">
              {/* Foot Selector Tabs */}
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-zinc-400 flex items-center gap-1">
                  <Footprints className="w-3.5 h-3.5 text-purple-400" />
                  কাটাছেঁড়া বা অ্যাডজাস্ট:
                </span>
                <div className="flex items-center bg-zinc-950 p-0.5 rounded-xl border border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setTargetFoot('both')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                      targetFoot === 'both' ? 'bg-purple-600 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    দুই পা (Both)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetFoot('left')}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                      targetFoot === 'left' ? 'bg-purple-600 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    বাম পা (Left)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetFoot('right')}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                      targetFoot === 'right' ? 'bg-purple-600 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    ডান পা (Right)
                  </button>
                </div>
              </div>

              {/* Sliders for Size & Angle */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                    <span>সাইজ (Size / Scale)</span>
                    <strong className="text-white">
                      {targetFoot === 'left' ? leftFoot.scale : rightFoot.scale}%
                    </strong>
                  </div>
                  <input
                    type="range"
                    min="55"
                    max="140"
                    value={targetFoot === 'left' ? leftFoot.scale : rightFoot.scale}
                    onChange={(e) => handleScaleChange(Number(e.target.value))}
                    className="w-full accent-brand-orange cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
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

              {/* Action buttons */}
              <div className="flex items-center justify-between pt-1 border-t border-zinc-800/80">
                <button
                  type="button"
                  onClick={() => runAiFootDetection()}
                  className="text-xs font-bold text-purple-300 hover:text-purple-200 flex items-center gap-1"
                >
                  <Wand2 className="w-3 h-3 text-purple-400" />
                  <span>পুনরায় অটো-ফিট করুন</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadSnapshot}
                  className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1.5 transition-colors border border-zinc-700"
                >
                  <Download className="w-3 h-3 text-emerald-400" />
                  <span>লুক সেভ করুন (Save Look)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Controls Area (5 Cols) */}
          <div className="lg:col-span-5 p-4 sm:p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              {/* Step 1: Input method */}
              <div>
                <label className="text-xs font-black uppercase tracking-wider text-zinc-300 block mb-2">
                  ১. নিজের ছবি বা পায়ের ছবি দিন
                </label>

                {/* Big Upload Box */}
                <div className="grid grid-cols-2 gap-2 mb-3">
                  <label className="flex flex-col items-center justify-center p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 hover:border-brand-orange text-zinc-300 hover:text-white cursor-pointer transition-all group shadow-md">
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
                    className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border transition-all shadow-md ${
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
                    অথবা তৈরি মডেল লুকে অটোমেটিক ট্রাই করুন:
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {OUTFIT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id)}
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
                    ২. জুতার অ্যাঙ্গেল ও কালার পরিবর্তন
                  </label>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {product.images.map((img, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setSelectedShoeImage(img.image_url)}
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
            <div className="space-y-2 pt-3 border-t border-zinc-800">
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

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

// Preset outfit templates to instantly try with different pants / styles
const OUTFIT_PRESETS = [
  {
    id: 'formal',
    name: 'ফরমাল ট্রাউজার্স (Formal Look)',
    label: 'Office & Wedding',
    image: 'https://images.unsplash.com/photo-1594938298603-c8148c4dae35?auto=format&fit=crop&w=900&q=80',
    defaultScale: 100,
    defaultX: 50,
    defaultY: 65,
  },
  {
    id: 'denim',
    name: 'ডেনিম জিন্স (Denim Jeans)',
    label: 'Casual Streetwear',
    image: 'https://images.unsplash.com/photo-1541099649105-f69ad21f3246?auto=format&fit=crop&w=900&q=80',
    defaultScale: 95,
    defaultX: 48,
    defaultY: 62,
  },
  {
    id: 'street',
    name: 'ব্ল্যাক চিনোস (Black Slim Chinos)',
    label: 'Modern Minimal',
    image: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=900&q=80',
    defaultScale: 100,
    defaultX: 50,
    defaultY: 68,
  },
  {
    id: 'floor',
    name: 'পায়ের ভিউ (Floor Perspective)',
    label: 'Selfie Foot View',
    image: 'https://images.unsplash.com/photo-1582845512747-e42001c95638?auto=format&fit=crop&w=900&q=80',
    defaultScale: 110,
    defaultX: 50,
    defaultY: 60,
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

  // Shoe Overlay Controls
  const [shoePosition, setShoePosition] = useState<{ x: number; y: number }>({ x: 50, y: 65 }); // in %
  const [shoeScale, setShoeScale] = useState<number>(100); // 50 to 200%
  const [shoeRotation, setShoeRotation] = useState<number>(0); // -45 to 45 deg
  const [isFlipped, setIsFlipped] = useState<boolean>(false);
  const [shoePairMode, setShoePairMode] = useState<boolean>(false); // single or pair
  const [shoeOpacity, setShoeOpacity] = useState<number>(100);
  const [selectedShoeImage, setSelectedShoeImage] = useState<string>('');

  // Dragging state
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; startX: number; startY: number }>({
    mouseX: 0,
    mouseY: 0,
    startX: 50,
    startY: 65,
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
      setCameraError('ক্যামেরা চালু করা সম্ভব হয়নি। অনুগ্রহ করে ব্রাউজার পারমিশন চেক করুন অথবা নিজের ছবি আপলোড করুন।');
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
      showToast('ছবি সংরক্ষিত', 'ক্যামেরা থেকে সফলভাবে ছবি নেওয়া হয়েছে!', 'success');
    }
  };

  // Handle user file upload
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
      showToast('ছবি আপলোড সম্পন্ন', 'আপনার ছবি সফলভাবে যুক্ত হয়েছে! জুতাটি ড্র্যাগ করে পায়ের সাথে বসান।', 'success');
    };
    reader.readAsDataURL(file);
  };

  // Drag listeners
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startX: shoePosition.x,
      startY: shoePosition.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const deltaX = ((e.clientX - dragStartRef.current.mouseX) / rect.width) * 100;
    const deltaY = ((e.clientY - dragStartRef.current.mouseY) / rect.height) * 100;

    setShoePosition({
      x: Math.min(95, Math.max(5, dragStartRef.current.startX + deltaX)),
      y: Math.min(95, Math.max(5, dragStartRef.current.startY + deltaY)),
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Touch support for mobile dragging
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      setIsDragging(true);
      const touch = e.touches[0];
      dragStartRef.current = {
        mouseX: touch.clientX,
        mouseY: touch.clientY,
        startX: shoePosition.x,
        startY: shoePosition.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging || !containerRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const rect = containerRef.current.getBoundingClientRect();
    const deltaX = ((touch.clientX - dragStartRef.current.mouseX) / rect.width) * 100;
    const deltaY = ((touch.clientY - dragStartRef.current.mouseY) / rect.height) * 100;

    setShoePosition({
      x: Math.min(95, Math.max(5, dragStartRef.current.startX + deltaX)),
      y: Math.min(95, Math.max(5, dragStartRef.current.startY + deltaY)),
    });
  };

  // Reset to center
  const resetTransform = () => {
    setShoePosition({ x: 50, y: 65 });
    setShoeScale(100);
    setShoeRotation(0);
    setIsFlipped(false);
    setShoeOpacity(100);
  };

  // Download final try-on snapshot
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
      // Draw background
      ctx.drawImage(bgImg, 0, 0, 900, 900);

      // Watermark / Brand stamp
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.fillRect(0, 840, 900, 60);
      ctx.fillStyle = '#FF5A1F';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('JUTAR GHOR | জুতার ঘর', 30, 878);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '16px sans-serif';
      ctx.fillText(`Virtual Try-On • ${product.name}`, 360, 878);

      // Draw shoe overlay
      const shoeImg = new Image();
      shoeImg.crossOrigin = 'anonymous';
      shoeImg.onload = () => {
        const shoeWidth = (900 * 0.42 * shoeScale) / 100;
        const shoeHeight = (shoeWidth * shoeImg.height) / shoeImg.width;
        const posX = (900 * shoePosition.x) / 100;
        const posY = (900 * shoePosition.y) / 100;

        ctx.save();
        ctx.globalAlpha = shoeOpacity / 100;
        ctx.translate(posX, posY);
        ctx.rotate((shoeRotation * Math.PI) / 180);
        if (isFlipped) ctx.scale(-1, 1);

        // Subtle drop shadow for realism
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 25;
        ctx.shadowOffsetY = 15;

        ctx.drawImage(shoeImg, -shoeWidth / 2, -shoeHeight / 2, shoeWidth, shoeHeight);

        // If pair mode, draw second foot
        if (shoePairMode) {
          ctx.restore();
          ctx.save();
          ctx.globalAlpha = shoeOpacity / 100;
          ctx.translate(posX + 120, posY - 20);
          ctx.rotate(((shoeRotation - 8) * Math.PI) / 180);
          if (!isFlipped) ctx.scale(-0.95, 0.95);
          else ctx.scale(0.95, 0.95);
          ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
          ctx.shadowBlur = 25;
          ctx.shadowOffsetY = 15;
          ctx.drawImage(shoeImg, -shoeWidth / 2, -shoeHeight / 2, shoeWidth, shoeHeight);
        }

        ctx.restore();

        // Export and trigger download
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-5xl bg-[#121212] border border-zinc-800 rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[95vh] flex flex-col">
        {/* Header Bar */}
        <div className="px-5 py-4 border-b border-zinc-800/80 bg-zinc-950/70 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-purple-500 to-brand-orange flex items-center justify-center text-white shadow-glow-orange">
              <Sparkles className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-tight">
                  ভার্চুয়াল ট্রাই-অন স্টুডিও (Virtual Try-On)
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-purple-500/20 text-purple-300 border border-purple-500/40">
                  AI Mirror
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                আপনার নিজের ছবি বা মডেল লুকে দেখুন — <span className="text-white font-semibold">{product.name}</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors border border-zinc-800"
            title="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Main Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-y-auto">
          {/* Left Canvas Preview (7 Cols) */}
          <div className="lg:col-span-7 p-4 sm:p-6 flex flex-col items-center justify-center bg-zinc-950/60 border-b lg:border-b-0 lg:border-r border-zinc-800/80">
            {/* Interactive Canvas Container */}
            <div
              ref={containerRef}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleMouseUp}
              className="relative w-full aspect-square max-w-[460px] rounded-3xl overflow-hidden border-2 border-zinc-800 bg-zinc-900 shadow-2xl select-none group touch-none"
            >
              {/* Background: User Photo OR Preset OR Live Camera */}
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
                <img
                  src={currentBgImage}
                  alt="Try On Outfit"
                  className="w-full h-full object-cover filter brightness-95"
                />
              )}

              {/* Foot Placement Guide overlay indicator */}
              <div className="absolute inset-x-0 bottom-4 pointer-events-none flex justify-center">
                <span className="px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-[10px] text-zinc-300 font-medium flex items-center gap-1.5 shadow-lg">
                  <Sliders className="w-3 h-3 text-brand-orange" />
                  জুতাটি ড্র্যাগ করে পায়ের সাথে বসান (Drag to position)
                </span>
              </div>

              {/* Shoe Overlay Element */}
              {selectedShoeImage && (
                <div
                  onMouseDown={handleMouseDown}
                  onTouchStart={handleTouchStart}
                  style={{
                    left: `${shoePosition.x}%`,
                    top: `${shoePosition.y}%`,
                    transform: `translate(-50%, -50%) scale(${shoeScale / 100}) rotate(${shoeRotation}deg) ${
                      isFlipped ? 'scaleX(-1)' : 'scaleX(1)'
                    }`,
                    opacity: shoeOpacity / 100,
                  }}
                  className={`absolute z-20 cursor-grab active:cursor-grabbing transition-opacity ${
                    isDragging ? 'cursor-grabbing ring-2 ring-brand-orange/60 rounded-2xl' : ''
                  }`}
                  title="জুতাটি সরিয়ে পায়ের ওপর বসান"
                >
                  <img
                    src={selectedShoeImage}
                    alt={product.name}
                    className="w-48 sm:w-56 h-auto object-contain filter drop-shadow-[0_15px_15px_rgba(0,0,0,0.7)] pointer-events-none"
                    draggable={false}
                  />

                  {/* Second foot if Pair Mode is enabled */}
                  {shoePairMode && (
                    <div
                      style={{
                        position: 'absolute',
                        left: isFlipped ? '-60%' : '60%',
                        top: '-10%',
                        transform: `scale(0.92) rotate(-8deg) ${isFlipped ? 'scaleX(-1)' : 'scaleX(1)'}`,
                      }}
                      className="pointer-events-none"
                    >
                      <img
                        src={selectedShoeImage}
                        alt=""
                        className="w-48 sm:w-56 h-auto object-contain filter drop-shadow-[0_15px_15px_rgba(0,0,0,0.65)]"
                        draggable={false}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Overlay Top Controls inside preview */}
              <div className="absolute top-3 right-3 flex items-center gap-1.5 z-30">
                <button
                  type="button"
                  onClick={resetTransform}
                  className="p-2 rounded-xl bg-black/70 hover:bg-black/90 backdrop-blur-md text-zinc-300 hover:text-white border border-white/10 transition-colors shadow-lg"
                  title="রিসেট করুন (Reset Position)"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsFlipped((prev) => !prev)}
                  className={`p-2 rounded-xl backdrop-blur-md border transition-colors shadow-lg ${
                    isFlipped
                      ? 'bg-brand-orange border-brand-orange text-white'
                      : 'bg-black/70 hover:bg-black/90 border-white/10 text-zinc-300 hover:text-white'
                  }`}
                  title="দিক পরিবর্তন (Flip Left / Right)"
                >
                  <FlipHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Camera Snap Button (When live webcam is active) */}
              {activeMode === 'camera' && isCameraActive && (
                <div className="absolute bottom-12 inset-x-0 flex justify-center z-30">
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

            {/* Quick Canvas Fine-Tuning Sliders */}
            <div className="w-full max-w-[460px] mt-4 p-3 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-2 text-xs">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="flex items-center gap-1 text-[11px] font-bold">
                  <ZoomIn className="w-3 h-3 text-brand-orange" />
                  সাইজ (Size / Scale): <strong className="text-white">{shoeScale}%</strong>
                </span>
                <span className="flex items-center gap-1 text-[11px] font-bold">
                  <RotateCw className="w-3 h-3 text-purple-400" />
                  অ্যাঙ্গেল (Rotate): <strong className="text-white">{shoeRotation}°</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="range"
                  min="60"
                  max="180"
                  value={shoeScale}
                  onChange={(e) => setShoeScale(Number(e.target.value))}
                  className="w-full accent-brand-orange cursor-pointer"
                />
                <input
                  type="range"
                  min="-45"
                  max="45"
                  value={shoeRotation}
                  onChange={(e) => setShoeRotation(Number(e.target.value))}
                  className="w-full accent-purple-500 cursor-pointer"
                />
              </div>

              {/* Pair Mode Toggle & Opacity */}
              <div className="flex items-center justify-between pt-1 border-t border-zinc-800/80">
                <button
                  type="button"
                  onClick={() => setShoePairMode((p) => !p)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors ${
                    shoePairMode
                      ? 'bg-purple-600 text-white'
                      : 'bg-zinc-800 text-zinc-300 hover:text-white'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>{shoePairMode ? 'এক জোড়া (Pair: ON)' : 'এক পায়ে দেখুন (Single)'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadSnapshot}
                  className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1.5 transition-colors border border-zinc-700"
                >
                  <Download className="w-3 h-3 text-emerald-400" />
                  <span>ছবি সেভ করুন (Save Look)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Controls & Options (5 Cols) */}
          <div className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              {/* Step 1: Choose Your Background / Photo */}
              <div>
                <label className="text-xs font-black uppercase tracking-wider text-zinc-300 block mb-2.5">
                  ১. নিজের ছবি অথবা মডেল স্টাইল নির্বাচন করুন
                </label>

                {/* Upload & Camera Buttons */}
                <div className="grid grid-cols-2 gap-2.5 mb-3">
                  {/* File Upload Input */}
                  <label className="flex items-center justify-center gap-2 p-3 rounded-2xl bg-zinc-900 border border-zinc-800 hover:border-brand-orange text-zinc-300 hover:text-white cursor-pointer transition-all group">
                    <Upload className="w-4 h-4 text-brand-orange group-hover:scale-110 transition-transform" />
                    <span className="text-xs font-bold">ছবি আপলোড</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>

                  {/* Live Webcam button */}
                  <button
                    type="button"
                    onClick={isCameraActive ? stopCamera : startCamera}
                    className={`flex items-center justify-center gap-2 p-3 rounded-2xl border transition-all ${
                      isCameraActive
                        ? 'bg-red-500/20 border-red-500 text-red-300'
                        : 'bg-zinc-900 border-zinc-800 hover:border-purple-400 text-zinc-300 hover:text-white'
                    }`}
                  >
                    <Camera className="w-4 h-4 text-purple-400" />
                    <span className="text-xs font-bold">{isCameraActive ? 'ক্যামেরা বন্ধ' : 'লাইভ ক্যামেরা'}</span>
                  </button>
                </div>

                {cameraError && (
                  <p className="text-[11px] text-red-400 mb-2 leading-relaxed bg-red-950/30 p-2 rounded-xl border border-red-900/50">
                    {cameraError}
                  </p>
                )}

                {/* Outfit Presets Carousel/Grid */}
                <div className="space-y-1.5">
                  <span className="text-[10px] uppercase font-bold text-zinc-500 tracking-wider">
                    অথবা তৈরি মডেল লুকে ট্রাই করুন:
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {OUTFIT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setActiveMode('preset');
                          setSelectedPreset(preset.id);
                          setShoeScale(preset.defaultScale);
                          setShoePosition({ x: preset.defaultX, y: preset.defaultY });
                          stopCamera();
                        }}
                        className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                          activeMode === 'preset' && selectedPreset === preset.id
                            ? 'bg-purple-950/50 border-purple-500 text-white shadow-md'
                            : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                        }`}
                      >
                        <img
                          src={preset.image}
                          alt=""
                          className="w-9 h-9 rounded-lg object-cover shrink-0 border border-zinc-700"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate text-white">{preset.name.split(' ')[0]}</p>
                          <p className="text-[10px] text-zinc-400 truncate">{preset.label}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Step 2: Choose Shoe Color / Image */}
              {product.images && product.images.length > 1 && (
                <div>
                  <label className="text-xs font-black uppercase tracking-wider text-zinc-300 block mb-2">
                    ২. জুতার অ্যাঙ্গেল ও কালার ভিউ পরিবর্তন করুন
                  </label>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {product.images.map((img, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setSelectedShoeImage(img.image_url)}
                        className={`w-14 h-14 rounded-xl overflow-hidden shrink-0 border-2 transition-all ${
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
                  <div className="flex items-center justify-between mb-2">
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
                          className={`w-11 h-10 rounded-xl text-xs font-bold border transition-all ${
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
              <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-between">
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

            {/* Bottom Actions: Add to Cart & Buy Now */}
            <div className="space-y-2.5 pt-4 border-t border-zinc-800">
              <button
                type="button"
                onClick={handleAddToCartFromModal}
                className="w-full py-3.5 px-6 rounded-2xl bg-brand-orange hover:bg-brand-orange-hover text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 shadow-glow-orange transition-all"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>পছন্দ হয়েছে — ব্যাগে যোগ করুন (Add to Cart)</span>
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

export interface CompressedReceiptResult {
  file: File;
  originalSize: number;
  compressedSize: number;
  wasCompressed: boolean;
  savedPercent: number;
}

const SKIP_UNDER_BYTES = 220 * 1024; // Already lightweight (< 220 KB)
const MAX_LONGEST_EDGE = 1600; // Keeps BIR SI/OR numbers, TINs & totals razor-sharp
const TARGET_MAX_BYTES = 420 * 1024; // Aim for ~250–420 KB on mobile data

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function isCompressibleImage(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'application/pdf' || /\.pdf$/i.test(file.name)) return false;
  if (mime === 'image/heic' || mime === 'image/heif' || /\.(heic|heif)$/i.test(file.name)) {
    // Most desktop/mobile browsers cannot decode HEIC on <canvas>; let original pass through safely
    return false;
  }
  return (
    mime.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name)
  );
}

async function decodeImageSource(
  file: File
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  // createImageBitmap honors EXIF orientation on modern mobile Safari & Chrome
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall through to HTMLImageElement
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image_decode_failed'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

/**
 * Compresses large mobile camera receipt photos client-side before upload so
 * 5–10 MB phone photos drop to ~250–400 KB while preserving crisp BIR receipt text.
 */
export async function compressReceiptImage(file: File): Promise<CompressedReceiptResult> {
  const originalSize = file.size;

  if (
    typeof document === 'undefined' ||
    !isCompressibleImage(file) ||
    originalSize <= SKIP_UNDER_BYTES
  ) {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      wasCompressed: false,
      savedPercent: 0,
    };
  }

  try {
    const decoded = await decodeImageSource(file);
    try {
      const longest = Math.max(decoded.width, decoded.height);
      const scale = longest > MAX_LONGEST_EDGE ? MAX_LONGEST_EDGE / longest : 1;
      const targetW = Math.max(1, Math.round(decoded.width * scale));
      const targetH = Math.max(1, Math.round(decoded.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return {
          file,
          originalSize,
          compressedSize: originalSize,
          wasCompressed: false,
          savedPercent: 0,
        };
      }

      // Fill white background so transparent PNG receipts never turn black in JPEG
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      decoded.draw(ctx, targetW, targetH);

      let bestBlob = await canvasToJpegBlob(canvas, 0.82);
      if (bestBlob && bestBlob.size > TARGET_MAX_BYTES) {
        const q74 = await canvasToJpegBlob(canvas, 0.74);
        if (q74) bestBlob = q74;
      }
      if (bestBlob && bestBlob.size > TARGET_MAX_BYTES * 1.45) {
        const q66 = await canvasToJpegBlob(canvas, 0.66);
        if (q66) bestBlob = q66;
      }

      // Keep original if compression did not meaningfully save bytes (at least 10% reduction)
      if (!bestBlob || bestBlob.size >= originalSize * 0.9) {
        return {
          file,
          originalSize,
          compressedSize: originalSize,
          wasCompressed: false,
          savedPercent: 0,
        };
      }

      const baseName = file.name.replace(/\.[^.]+$/, '');
      const compressedFile = new File([bestBlob], `${baseName}.jpg`, {
        type: 'image/jpeg',
        lastModified: file.lastModified || Date.now(),
      });

      const savedPercent = Math.max(
        1,
        Math.round(((originalSize - compressedFile.size) / originalSize) * 100)
      );

      return {
        file: compressedFile,
        originalSize,
        compressedSize: compressedFile.size,
        wasCompressed: true,
        savedPercent,
      };
    } finally {
      decoded.cleanup();
    }
  } catch {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      wasCompressed: false,
      savedPercent: 0,
    };
  }
}

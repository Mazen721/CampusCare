/**
 * Client-side image compression before upload.
 *
 * The API accepts up to 3 images of 5MB each, but Vercel rejects request
 * bodies over ~4.5MB before they ever reach Express. Compressing each
 * image to at most ~1.2MB keeps a full 3-image request well under that
 * limit while staying far below the server's per-file cap.
 */

const MAX_IMAGE_BYTES = 1_200_000;
const SKIP_BELOW_BYTES = 900_000;
const MAX_DIMENSION = 1920;

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to the <img> path below.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('image load failed'));
      image.src = url;
    });
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

/**
 * Returns a compressed copy of the image, or the original file when it is
 * already small enough or compression is not possible in this browser.
 * The server still enforces its own type/size limits either way.
 */
export async function compressImageForUpload(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= SKIP_BELOW_BYTES) {
    return file;
  }

  try {
    const bitmap = await loadBitmap(file);
    const sourceWidth = bitmap.width;
    const sourceHeight = bitmap.height;
    if (!sourceWidth || !sourceHeight) {
      return file;
    }

    let scale = Math.min(1, MAX_DIMENSION / Math.max(sourceWidth, sourceHeight));
    let quality = 0.85;
    let blob: Blob | null = null;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sourceWidth * scale));
      canvas.height = Math.max(1, Math.round(sourceHeight * scale));

      const context = canvas.getContext('2d');
      if (!context) {
        return file;
      }
      // JPEG has no transparency; paint white first so transparent PNGs
      // do not turn black.
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      blob = await canvasToBlob(canvas, quality);
      if (!blob) {
        return file;
      }
      if (blob.size <= MAX_IMAGE_BYTES) {
        break;
      }
      quality = Math.max(0.5, quality - 0.12);
      scale *= 0.8;
    }

    if ('close' in bitmap) {
      bitmap.close();
    }

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export async function compressImagesForUpload(files: File[]): Promise<File[]> {
  return Promise.all(files.map((file) => compressImageForUpload(file)));
}

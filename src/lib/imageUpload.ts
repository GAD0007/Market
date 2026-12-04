export interface CloudinarySettings {
  cloudName?: string;
  uploadPreset?: string;
}

export interface UploadedImageResult {
  url: string;
  source: 'cloudinary' | 'compressed-local';
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = objectUrl;
  });
}

async function resizeImageToBlob(
  file: File,
  maxDimension: number,
  quality: number
): Promise<{ blob: Blob; dataUrl: string }> {
  const img = await loadImageElement(file);
  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas context is unavailable.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  const mimeType = 'image/jpeg';
  const dataUrl = canvas.toDataURL(mimeType, quality);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('Failed to encode image.'))),
      mimeType,
      quality
    );
  });

  return { blob, dataUrl };
}

export function resolveCloudinarySettings(overrides?: CloudinarySettings) {
  const cloudName =
    overrides?.cloudName?.trim() || import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim() || '';
  const uploadPreset =
    overrides?.uploadPreset?.trim() || import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET?.trim() || '';
  return {
    cloudName,
    uploadPreset,
    isConfigured: Boolean(cloudName && uploadPreset),
  };
}

/**
 * Uploads an image to Cloudinary using an unsigned upload preset when configured,
 * or falls back to a resized client-side JPEG data URL (safe for Firestore Spark).
 */
export async function uploadProductImage(
  file: File,
  cloudinaryOverrides?: CloudinarySettings
): Promise<UploadedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }

  const { cloudName, uploadPreset, isConfigured } =
    resolveCloudinarySettings(cloudinaryOverrides);

  if (isConfigured) {
    const { blob } = await resizeImageToBlob(file, 1200, 0.85);
    const formData = new FormData();
    formData.append('file', blob, file.name.replace(/\.[^.]+$/, '') + '.jpg');
    formData.append('upload_preset', uploadPreset);
    formData.append('folder', 'marketmadeeasy/products');

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
      {
        method: 'POST',
        body: formData,
      }
    );

    const payload = (await response.json()) as {
      secure_url?: string;
      error?: { message?: string };
    };

    if (!response.ok || !payload.secure_url) {
      throw new Error(
        payload.error?.message ||
          'Cloudinary upload failed. Check your Cloud Name and Unsigned Preset.'
      );
    }

    return { url: payload.secure_url, source: 'cloudinary' };
  }

  const { dataUrl } = await resizeImageToBlob(file, 600, 0.76);
  if (dataUrl.length > 750_000) {
    const smaller = await resizeImageToBlob(file, 450, 0.68);
    return { url: smaller.dataUrl, source: 'compressed-local' };
  }
  return { url: dataUrl, source: 'compressed-local' };
}


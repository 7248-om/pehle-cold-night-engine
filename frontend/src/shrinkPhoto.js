import { fitWithin } from "./live/liveApi.js";

// Re-encode in the browser: smaller files, and the camera's EXIF (including GPS) is not copied.
export async function shrinkPhoto(file) {
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo.");
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error("This photo format cannot be opened here. Try a JPEG or PNG."); }
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("Could not prepare the photo.");
  return blob;
}

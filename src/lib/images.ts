import "server-only";
import { v2 as cloudinary } from "cloudinary";
import { randomUUID } from "node:crypto";
import { AppError } from "./errors";
import { MAX_IMAGE_BYTES, sniffImage } from "./image-type";

function configure() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) throw new AppError("photosNotSetUp");
  cloudinary.config({ cloud_name: CLOUDINARY_CLOUD_NAME, api_key: CLOUDINARY_API_KEY, api_secret: CLOUDINARY_API_SECRET, secure: true });
}

/** Checks the real file bytes, then stores the image as a private ("authenticated") asset. */
export async function uploadImage(file: File, folder: string): Promise<string> {
  if (file.size > MAX_IMAGE_BYTES) throw new AppError("imageTooLarge", { photo: "imageTooLarge" });
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!sniffImage(bytes)) throw new AppError("imageType", { photo: "imageType" });
  configure();
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          type: "authenticated", resource_type: "image", public_id: `${folder}/${randomUUID()}`, format: "jpg",
          transformation: { width: 600, height: 600, crop: "limit", quality: "auto", background: "white" },
        },
        (error, result) => (result ? resolve(result.public_id) : reject(error)),
      )
      .end(bytes);
  });
}

/** Fetches by signed URL on the server, so the link itself never reaches a browser. */
export async function fetchImage(publicId: string): Promise<Buffer | null> {
  configure();
  const url = cloudinary.url(publicId, { type: "authenticated", sign_url: true, format: "jpg" });
  const response = await fetch(url, { cache: "no-store" });
  return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
}

export async function deleteImage(publicId: string) {
  configure();
  await cloudinary.uploader.destroy(publicId, { type: "authenticated", invalidate: true });
}

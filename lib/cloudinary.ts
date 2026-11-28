"use server";

import { v2 as cloudinary, type UploadApiOptions } from "cloudinary";
import { MAX_LESSON_ATTACHMENT_SIZE } from "@/lib/teacher/attachment-constants";

type CloudinaryUploadOptions = {
  folder: string;
  publicId?: string;
  overwrite?: boolean;
};

const rawAttachmentExtensions = new Set([
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "doc",
  "docx",
  "ppt",
  "pptx",
]);
const mimeTypesByExtension: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

let isConfigured = false;

function getRequiredEnv(
  name:
    | "CLOUDINARY_CLOUD_NAME"
    | "CLOUDINARY_API_KEY"
    | "CLOUDINARY_API_SECRET",
) {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(
      `Missing required Cloudinary environment variable: ${name}`,
    );
  }

  return value;
}

function getCloudinary() {
  if (!isConfigured) {
    cloudinary.config({
      cloud_name: getRequiredEnv("CLOUDINARY_CLOUD_NAME"),
      api_key: getRequiredEnv("CLOUDINARY_API_KEY"),
      api_secret: getRequiredEnv("CLOUDINARY_API_SECRET"),
      secure: true,
    });

    isConfigured = true;
  }

  return cloudinary;
}

export async function uploadImage(
  file: File,
  options: CloudinaryUploadOptions,
) {
  const client = getCloudinary();
  const buffer = Buffer.from(await file.arrayBuffer());

  const uploadOptions: UploadApiOptions = {
    folder: options.folder,
    resource_type: "image",
    overwrite: options.overwrite ?? true,
    unique_filename: options.publicId ? false : true,
    use_filename: options.publicId ? false : true,
    public_id: options.publicId,
  };

  return new Promise<{ secureUrl: string; publicId: string }>(
    (resolve, reject) => {
      const stream = client.uploader.upload_stream(
        uploadOptions,
        (error, result) => {
          if (error || !result) {
            reject(error ?? new Error("Cloudinary upload failed."));
            return;
          }

          resolve({
            secureUrl: result.secure_url,
            publicId: result.public_id,
          });
        },
      );

      stream.end(buffer);
    },
  );
}

export async function uploadRawFile(
  file: File,
  options: CloudinaryUploadOptions,
) {
  const client = getCloudinary();
  const buffer = Buffer.from(await file.arrayBuffer());

  const uploadOptions: UploadApiOptions = {
    folder: options.folder,
    resource_type: "raw",
    overwrite: options.overwrite ?? true,
    unique_filename: options.publicId ? false : true,
    use_filename: options.publicId ? false : true,
    public_id: options.publicId,
  };

  return new Promise<{ secureUrl: string; publicId: string }>(
    (resolve, reject) => {
      const stream = client.uploader.upload_stream(
        uploadOptions,
        (error, result) => {
          if (error || !result) {
            reject(error ?? new Error("Cloudinary upload failed."));
            return;
          }

          resolve({
            secureUrl: result.secure_url,
            publicId: result.public_id,
          });
        },
      );

      stream.end(buffer);
    },
  );
}

export async function createRawAttachmentUploadCredentials(input: {
  teacherId: string;
  courseId: string;
  fileName: string;
}) {
  const extension = input.fileName.split(".").pop()?.toLowerCase() ?? "";

  if (!rawAttachmentExtensions.has(extension)) {
    throw new Error("Unsupported lesson attachment type.");
  }

  const client = getCloudinary();
  const cloudName = getRequiredEnv("CLOUDINARY_CLOUD_NAME");
  const apiKey = getRequiredEnv("CLOUDINARY_API_KEY");
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `tamkeen/teachers/${input.teacherId}/courses/${input.courseId}/attachments`;
  const publicId = `${folder}/attachment-${crypto.randomUUID()}.${extension}`;
  const paramsToSign = { overwrite: false, public_id: publicId, timestamp };
  const signature = client.utils.api_sign_request(
    paramsToSign,
    getRequiredEnv("CLOUDINARY_API_SECRET"),
  );

  return { apiKey, cloudName, publicId, signature, timestamp };
}

export async function getVerifiedRawAttachment(input: {
  teacherId: string;
  courseId: string;
  publicId: string;
  version: string;
  signature: string;
}) {
  const client = getCloudinary();
  const folder = `tamkeen/teachers/${input.teacherId}/courses/${input.courseId}/attachments`;
  const assetName = input.publicId.slice(folder.length + 1);

  if (
    !input.publicId.startsWith(`${folder}/`) ||
    !/^attachment-[0-9a-f-]{36}\.(pdf|jpe?g|png|webp|docx?|pptx?)$/i.test(
      assetName,
    ) ||
    !/^\d+$/.test(input.version) ||
    !isValidRawUploadResponseSignature(
      client,
      input.publicId,
      input.version,
      input.signature,
    )
  ) {
    throw new Error("Invalid Cloudinary attachment upload receipt.");
  }

  const resource = await client.api.resource(input.publicId, {
    resource_type: "raw",
  });
  const extension = assetName.split(".").pop()?.toLowerCase() ?? "";

  if (
    resource.resource_type !== "raw" ||
    resource.bytes <= 0 ||
    resource.bytes > MAX_LESSON_ATTACHMENT_SIZE ||
    !rawAttachmentExtensions.has(extension)
  ) {
    await client.uploader.destroy(input.publicId, {
      invalidate: true,
      resource_type: "raw",
    });
    throw new Error("Uploaded attachment failed validation.");
  }

  return {
    fileSize: resource.bytes as number,
    fileType: mimeTypesByExtension[extension] ?? null,
    secureUrl: resource.secure_url as string,
  };
}

function isValidRawUploadResponseSignature(
  client: typeof cloudinary,
  publicId: string,
  version: string,
  signature: string,
) {
  const apiSignRequest = client.utils.api_sign_request as unknown as (
    params: Record<string, string>,
    apiSecret: string,
    algorithm: null,
    signatureVersion: number,
  ) => string;
  const expected = apiSignRequest(
    { public_id: publicId, version },
    getRequiredEnv("CLOUDINARY_API_SECRET"),
    null,
    1,
  );

  return expected === signature;
}

export async function deleteRawFileByUrl(url?: string | null) {
  if (!url) {
    return;
  }

  const publicId = getPublicIdFromUrl(url, true);

  if (!publicId) {
    return;
  }

  const result = await getCloudinary().uploader.destroy(publicId, {
    invalidate: true,
    resource_type: "raw",
  });

  if (result.result !== "ok" && result.result !== "not found") {
    throw new Error(`Cloudinary raw asset deletion failed: ${result.result}`);
  }
}

function getPublicIdFromUrl(url: string, preserveExtension = false) {
  try {
    const parsedUrl = new URL(url);
    const uploadMarker = "/upload/";
    const markerIndex = parsedUrl.pathname.indexOf(uploadMarker);

    if (markerIndex < 0) {
      return null;
    }

    const afterUpload = parsedUrl.pathname.slice(
      markerIndex + uploadMarker.length,
    );
    const segments = afterUpload.split("/").filter(Boolean);
    const versionIndex = segments.findIndex((segment) =>
      /^v\d+$/.test(segment),
    );
    const publicIdSegments =
      versionIndex >= 0 ? segments.slice(versionIndex + 1) : segments;

    if (publicIdSegments.length === 0) {
      return null;
    }

    const path = publicIdSegments.join("/");
    const publicId = preserveExtension ? path : path.replace(/\.[^.]+$/, "");
    return publicId || null;
  } catch {
    return null;
  }
}

export async function deleteImageByUrl(url?: string | null) {
  if (!url) {
    return;
  }

  const publicId = getPublicIdFromUrl(url);

  if (!publicId) {
    return;
  }

  try {
    await getCloudinary().uploader.destroy(publicId, {
      invalidate: true,
      resource_type: "image",
    });
  } catch (error) {
    console.error("Failed to delete Cloudinary asset.", error);
  }
}

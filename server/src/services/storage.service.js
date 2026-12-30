import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { FileAsset } from '../models/index.js';
import { AppError, badRequest } from '../utils/errors.js';

const DISK_DIR = path.resolve('uploads');

if (env.cloudinaryConfigured) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET, secure: true,
  });
}

// The browser's Content-Type and the file name can both be faked, so the type comes from the bytes.
const SIGNATURES = [
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) },
  { mime: 'image/png', ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) },
  { mime: 'image/webp', ext: 'webp', test: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
  { mime: 'application/pdf', ext: 'pdf', test: (b) => b.toString('latin1', 0, 5) === '%PDF-' },
];

export function detectType(buffer, { allowPdf }) {
  const type = SIGNATURES.find((s) => s.test(buffer));
  if (!type || (type.ext === 'pdf' && !allowPdf)) {
    throw badRequest(`Upload a JPG, PNG${allowPdf ? ', WebP or PDF' : ' or WebP'} file`, 'UNSUPPORTED_FILE');
  }
  return type;
}

const resourceType = (format) => (format === 'pdf' ? 'raw' : 'image');

/** Stores a file. Private files (verification documents) are only ever served through the API. */
export async function storeFile({ file, owner, visibility }) {
  if (!file) throw badRequest('Choose a file to upload', 'UPLOAD_ERROR');
  const type = detectType(file.buffer, { allowPdf: visibility === 'private' });
  const name = `${crypto.randomUUID()}.${type.ext}`;
  const base = {
    owner, visibility, format: type.ext, mimeType: type.mime, sizeBytes: file.size,
    originalName: file.originalname.replace(/[^\w.\- ]/g, '_').slice(-100),
  };

  if (env.cloudinaryConfigured) {
    const result = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream({
        folder: `frigga-aqua/${env.APP_ENV}/${visibility}`,
        public_id: resourceType(type.ext) === 'raw' ? name : name.replace(/\.\w+$/, ''),
        resource_type: resourceType(type.ext),
        type: visibility === 'private' ? 'authenticated' : 'upload',
      }, (err, r) => (err ? reject(new AppError(502, 'STORAGE_ERROR', 'File storage is unavailable. Please try again.')) : resolve(r)))
        .end(file.buffer);
    });
    const asset = await FileAsset.create({ ...base, storage: 'cloudinary', key: result.public_id });
    return { asset, url: visibility === 'public' ? result.secure_url : undefined };
  }

  // Render's disk is wiped on every deploy, so losing documents there is refused rather than risked.
  if (env.isDeployed) throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'File uploads are not configured yet');
  await fs.mkdir(DISK_DIR, { recursive: true });
  await fs.writeFile(path.join(DISK_DIR, name), file.buffer);
  const asset = await FileAsset.create({ ...base, storage: 'disk', key: name });
  return { asset, url: visibility === 'public' ? `/api/files/public/${asset.id}` : undefined };
}

export async function readFile(asset) {
  if (asset.storage === 'disk') return fs.readFile(path.join(DISK_DIR, path.basename(asset.key)));
  const url = cloudinary.utils.private_download_url(asset.key, resourceType(asset.format) === 'raw' ? '' : asset.format, {
    resource_type: resourceType(asset.format), type: 'authenticated', expires_at: Math.floor(Date.now() / 1000) + 60,
  });
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new AppError(502, 'STORAGE_ERROR', 'File storage is unavailable. Please try again.');
  return Buffer.from(await res.arrayBuffer());
}

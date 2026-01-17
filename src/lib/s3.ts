import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const s3Client = new S3Client({
  region: process.env.AWS_REGION || 'us-east-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  },
});

const BUCKET_NAME = process.env.S3_BUCKET_NAME || '';

/**
 * Uploads a base64 image to S3 and returns the public URL
 */
export async function uploadBase64ToS3(base64Data: string): Promise<string> {
  if (!BUCKET_NAME) {
    throw new Error('S3_BUCKET_NAME environment variable is not set');
  }

  // Handle both raw base64 and data URL format
  let base64Content = base64Data;
  let contentType = 'image/png'; // default

  if (base64Data.startsWith('data:')) {
    // Extract content type and base64 content from data URL
    const matches = base64Data.match(/^data:([^;]+);base64,(.+)$/);
    if (matches) {
      contentType = matches[1];
      base64Content = matches[2];
    }
  }

  // Convert base64 to buffer
  const buffer = Buffer.from(base64Content, 'base64');

  // Generate unique filename
  const timestamp = Date.now();
  const randomId = Math.random().toString(36).substring(2, 10);
  const extension = contentType.split('/')[1] || 'png';
  const key = `generated/${timestamp}-${randomId}.${extension}`;

  // Upload to S3
  await s3Client.send(
    new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    })
  );

  // Return public URL
  const region = process.env.AWS_REGION || 'us-east-1';
  const url = `https://${BUCKET_NAME}.s3.${region}.amazonaws.com/${key}`;

  console.log('📤 Uploaded image to S3:', url);
  return url;
}

/**
 * Checks if a string is base64 image data (either raw or data URL)
 */
export function isBase64Image(str: string): boolean {
  return str.startsWith('data:image/') ||
    (str.length > 1000 && /^[A-Za-z0-9+/=]+$/.test(str.substring(0, 100)));
}

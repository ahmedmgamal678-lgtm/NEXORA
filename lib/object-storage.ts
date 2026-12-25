import { createHash, createHmac } from 'node:crypto';

const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const hmac = (key: Buffer | string, value: string) => createHmac('sha256', key).update(value).digest();
function config() {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const region = process.env.AWS_REGION;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const bucket = process.env.NEXORA_STORAGE_BUCKET;
  if (!endpoint || !region || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error('Private object storage is not configured. Set AWS_ENDPOINT_URL_S3, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY and NEXORA_STORAGE_BUCKET.');
  }
  return { endpoint: new URL(endpoint), region, accessKeyId, secretAccessKey, bucket };
}
function signedRequest(method: 'PUT' | 'GET' | 'DELETE', key: string, body?: Buffer, contentType?: string) {
  const c = config();
  const safeKey = key.split('/').map(encodeURIComponent).join('/');
  const url = new URL(c.endpoint.toString());
  url.pathname = `${url.pathname.replace(/\/$/, '')}/${encodeURIComponent(c.bucket)}/${safeKey}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = amzDate.slice(0, 8);
  const payloadHash = hash(body ?? Buffer.alloc(0));
  const headers: Record<string, string> = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) headers['content-type'] = contentType;
  const signedHeaders = Object.keys(headers).sort().join(';');
  const canonicalHeaders = Object.keys(headers).sort().map(k => `${k}:${headers[k].trim()}\n`).join('');
  const canonicalRequest = [method, url.pathname, url.searchParams.toString(), canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${date}/${c.region}/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${hash(canonicalRequest)}`;
  const kDate = hmac(`AWS4${c.secretAccessKey}`, date);
  const kRegion = hmac(kDate, c.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${c.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return { url, headers: { ...headers, Authorization: authorization } };
}
export async function putPrivateObject(key: string, bytes: Buffer, contentType: string) {
  const signed = signedRequest('PUT', key, bytes, contentType);
  const response = await fetch(signed.url, { method: 'PUT', headers: signed.headers, body: new Uint8Array(bytes), cache: 'no-store' });
  if (!response.ok) throw new Error(`Object storage upload failed (${response.status}).`);
}
export async function getPrivateObject(key: string) {
  const signed = signedRequest('GET', key);
  const response = await fetch(signed.url, { method: 'GET', headers: signed.headers, cache: 'no-store' });
  if (!response.ok) throw new Error(`Object storage download failed (${response.status}).`);
  return Buffer.from(await response.arrayBuffer());
}

export async function deletePrivateObject(key: string) {
  const signed = signedRequest('DELETE', key);
  const response = await fetch(signed.url, { method: 'DELETE', headers: signed.headers, cache: 'no-store' });
  if (!response.ok && response.status !== 404) throw new Error(`Object storage cleanup failed (${response.status}).`);
}

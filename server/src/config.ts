import dotenv from 'dotenv';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../.env');
const cwdEnvPath = path.resolve(process.cwd(), '.env');

const rootEnvExists = fs.existsSync(rootEnvPath);
const cwdEnvExists = fs.existsSync(cwdEnvPath);

if (rootEnvExists) {
  dotenv.config({ path: rootEnvPath });
}
if (cwdEnvExists && cwdEnvPath !== rootEnvPath) {
  dotenv.config({ path: cwdEnvPath });
}

const isVercel = Boolean(process.env.VERCEL);
const writableRoot = isVercel ? path.join(os.tmpdir(), 'refound-ai') : path.resolve(__dirname, '..');

export const config = {
  port: Number(process.env.PORT || 4000),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  googleCloudProject: (process.env.GOOGLE_CLOUD_PROJECT || '').trim(),
  googleCredentialsJson: (process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON || '').trim(),
  firestorePrefix: (process.env.FIRESTORE_COLLECTION_PREFIX || 'refound').trim(),
  dataDir: path.join(writableRoot, 'data'),
  uploadsDir: path.join(writableRoot, 'uploads'),
  bundledUploadsDir: path.resolve(__dirname, '../uploads'),
  isVercel,
  envFileFound: rootEnvExists || cwdEnvExists,
};

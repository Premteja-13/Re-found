import dotenv from 'dotenv';
import fs from 'node:fs';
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

export const config = {
  port: Number(process.env.PORT || 4000),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  googleCloudProject: (process.env.GOOGLE_CLOUD_PROJECT || '').trim(),
  firestorePrefix: (process.env.FIRESTORE_COLLECTION_PREFIX || 'refound').trim(),
  dataDir: path.resolve(__dirname, '../data'),
  uploadsDir: path.resolve(__dirname, '../uploads'),
  envFileFound: rootEnvExists || cwdEnvExists,
};

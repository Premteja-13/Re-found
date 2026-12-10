import path from 'node:path';
import { config } from '../config.js';
import { FirestoreRepository } from './firestoreRepository.js';
import { LocalJsonRepository } from './localRepository.js';
import { StorageRepository } from './repository.js';
import { createSeedDataset } from './seedData.js';

export function createRepository(): StorageRepository {
  const hasExplicitCreds = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  const hasJsonCreds = Boolean(config.googleCredentialsJson);
  const runningOnCloudRun = Boolean(process.env.K_SERVICE);
  const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const forceFirestore = process.env.USE_FIRESTORE === 'true';

  const useFirestore =
    Boolean(config.googleCloudProject) &&
    (hasExplicitCreds || hasJsonCreds || runningOnCloudRun || hasEmulator || forceFirestore);

  if (useFirestore) {
    return new FirestoreRepository(
      config.googleCloudProject,
      config.firestorePrefix,
      createSeedDataset,
      config.googleCredentialsJson,
    );
  }

  return new LocalJsonRepository(
    path.join(config.dataDir, 'store.json'),
    createSeedDataset,
  );
}

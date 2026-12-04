import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';

export function getFirebaseAdminApp(): App {
  const existingApp = getApps()[0];
  if (existingApp) return existingApp;

  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccount) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured.');

  return initializeApp({ credential: cert(JSON.parse(serviceAccount)) });
}

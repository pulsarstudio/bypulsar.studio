// Server only. On Firebase (Cloud Run) the function's own service account
// signs in; locally the emulators do (FIRESTORE_EMULATOR_HOST and
// FIREBASE_STORAGE_EMULATOR_HOST), so no key file ever exists.

import { getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { proposals } from "../../config";

function setting(name: "PROPOSALS_BUCKET" | "PROPOSALS_PROJECT"): string {
  const built = import.meta.env[name] as string | undefined;
  return (built ?? process.env[name] ?? "").trim();
}

function app(): App {
  return (
    getApps()[0] ??
    initializeApp({
      projectId: setting("PROPOSALS_PROJECT") || proposals.projectId,
      storageBucket: setting("PROPOSALS_BUCKET") || proposals.bucket,
    })
  );
}

let firestore: Firestore | undefined;

export function db(): Firestore {
  if (!firestore) {
    firestore = getFirestore(app());
    firestore.settings({ ignoreUndefinedProperties: true });
  }
  return firestore;
}

export const bucket = () => getStorage(app()).bucket();

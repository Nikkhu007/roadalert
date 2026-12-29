"use client";

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  query,
  setDoc,
  where,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import { CATEGORY_META, type HazardCategory, type HazardSeverity, type HazardStatus } from "./constants";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
};

const DATABASE_ID = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID ?? "roadalert-db";

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

function getInstances(): { app: FirebaseApp; auth: Auth; db: Firestore } | null {
  if (typeof window === "undefined" || !isFirebaseConfigured()) {
    return null;
  }
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    cachedAuth = getAuth(cachedApp);
    cachedDb = getFirestore(cachedApp, DATABASE_ID);
  }
  return { app: cachedApp!, auth: cachedAuth!, db: cachedDb! };
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const u = cachedAuth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({ providerId: p.providerId, email: p.email })) ?? [],
    },
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface CloudHazard {
  id: string;
  title: string;
  description: string;
  category: HazardCategory;
  severity: HazardSeverity;
  status: HazardStatus;
  lat: number;
  lng: number;
  area: string;
  landmark: string;
  reporterId: string;
  reporterName: string;
  confirmCount: number;
  clearCount: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export function observeFirebaseAuth(cb: (user: User | null) => void): () => void {
  const inst = getInstances();
  if (!inst) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(inst.auth, cb);
}

export async function signInWithGooglePopup(): Promise<User | null> {
  if (typeof window !== "undefined") {
    const url = new URL(window.location.href);
    if (url.hostname === "127.0.0.1") {
      url.hostname = "localhost";
      window.location.replace(url.toString());
      return null;
    }
  }
  const inst = getInstances();
  if (!inst) {
    throw new Error("Firebase is not configured in this environment.");
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(inst.auth, provider);
  const u = cred.user;

  // Ensure user profile doc exists in Firestore with rider role & trustScore 10 (matches firestore.rules)
  const userRef = doc(inst.db, "users", u.uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const displayName = (u.displayName || u.email?.split("@")[0] || "Rider").slice(0, 60);
      await setDoc(userRef, {
        displayName: displayName.length >= 2 ? displayName : "Rider",
        role: "rider",
        trustScore: 10,
        createdAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${u.uid}`);
  }
  return u;
}

export async function signOutFirebase(): Promise<void> {
  const inst = getInstances();
  if (!inst) return;
  await signOut(inst.auth);
}

export function subscribeToCloudHazards(
  onData: (hazards: CloudHazard[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const inst = getInstances();
  if (!inst) {
    return () => {};
  }
  const q = query(
    collection(inst.db, "hazards"),
    where("status", "in", ["active", "resolved", "expired"]),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: CloudHazard[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CloudHazard, "id">),
      }));
      onData(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, "hazards");
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    },
  );
}

export async function createCloudHazard(input: {
  id: string;
  title: string;
  description: string;
  category: HazardCategory;
  severity: HazardSeverity;
  lat: number;
  lng: number;
  area: string;
  landmark: string;
}): Promise<CloudHazard> {
  const inst = getInstances();
  if (!inst) throw new Error("Firebase not configured");
  const u = inst.auth.currentUser;
  if (!u) throw new Error("Sign in with Google first to save to Firestore.");

  const now = new Date();
  const ttlMin = CATEGORY_META[input.category].defaultTtlMin;
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + ttlMin * 60_000).toISOString();
  const reporterName = (u.displayName || u.email?.split("@")[0] || "Rider").slice(0, 60);

  const docData = {
    title: input.title,
    description: input.description,
    category: input.category,
    severity: input.severity,
    status: "active" as const,
    lat: input.lat,
    lng: input.lng,
    area: input.area,
    landmark: input.landmark,
    reporterId: u.uid,
    reporterName: reporterName.length >= 2 ? reporterName : "Rider",
    confirmCount: 1,
    clearCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
    expiresAt,
  };

  try {
    await setDoc(doc(inst.db, "hazards", input.id), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `hazards/${input.id}`);
  }
  return { id: input.id, ...docData };
}

export async function voteCloudHazard(hazardId: string, vote: "confirm" | "clear"): Promise<void> {
  const inst = getInstances();
  if (!inst) throw new Error("Firebase not configured");
  const u = inst.auth.currentUser;
  if (!u) throw new Error("Sign in with Google to vote in cloud sync mode.");

  const path = `hazards/${hazardId}/votes/${u.uid}`;
  try {
    await setDoc(doc(inst.db, "hazards", hazardId, "votes", u.uid), {
      vote,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

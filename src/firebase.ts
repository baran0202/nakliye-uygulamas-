import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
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
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase bağlantısı kurulamadı. Lütfen yapılandırmayı kontrol edin.');
    }
  }
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

export async function persistContractToFirestore(params: {
  contractId: string;
  contractType: 'driver_onboarding_agreement' | 'son_hak_apology_commitment';
  deviceInfo: string;
}): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  const path = `contracts/${params.contractId}`;
  try {
    await setDoc(doc(db, 'contracts', params.contractId), {
      contractId: params.contractId,
      uid: user.uid,
      contractType: params.contractType,
      scrolledToBottom: true,
      deviceInfo: params.deviceInfo.slice(0, 300),
      acceptedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function persistBookingToFirestore(params: {
  bookingId: string;
  driverId: string;
  serviceType: 'nakliye' | 'kurye' | 'taksi' | 'paylasimli';
  originLabel: string;
  destinationLabel: string;
  distanceKm: number;
  durationMin: number;
  totalPrice: number;
  pinCode: string;
}): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  const path = `bookings/${params.bookingId}`;
  try {
    await setDoc(doc(db, 'bookings', params.bookingId), {
      bookingId: params.bookingId,
      customerUid: user.uid,
      driverUid: user.uid,
      driverId: params.driverId,
      serviceType: params.serviceType,
      originLabel: params.originLabel.slice(0, 160),
      destinationLabel: params.destinationLabel.slice(0, 160),
      distanceKm: Math.max(0.1, Number(params.distanceKm.toFixed(2))),
      durationMin: Math.max(1, Math.round(params.durationMin)),
      totalPrice: Math.max(0, Math.round(params.totalPrice)),
      pinCode: params.pinCode,
      pinVerified: false,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function persistSosToFirestore(params: {
  alertId: string;
  reporterName: string;
  reporterRole: 'customer' | 'driver';
  lat: number;
  lng: number;
  note: string;
}): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  const path = `sosAlerts/${params.alertId}`;
  try {
    await setDoc(doc(db, 'sosAlerts', params.alertId), {
      alertId: params.alertId,
      reporterUid: user.uid,
      reporterName: params.reporterName.slice(0, 80),
      reporterRole: params.reporterRole,
      lat: params.lat,
      lng: params.lng,
      note: params.note.slice(0, 300),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

void testConnection();

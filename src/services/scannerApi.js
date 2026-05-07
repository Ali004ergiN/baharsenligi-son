/**
 * src/services/scannerApi.js
 *
 * Scanner.jsx içindeki Firebase yazma işlemlerini Cloud Function çağrılarına dönüştürür.
 * Bileşen artık doğrudan db'ye yazmaz; sadece bu dosyadaki fonksiyonları çağırır.
 */

import { auth } from './firebase';

const BASE_URL = import.meta.env.VITE_FUNCTIONS_URL; // örn. https://europe-west1-YOUR_PROJECT.cloudfunctions.net

// Mevcut Firebase Auth kullanıcısının ID token'ını döner.
// Backend playerId'yi artık body'den değil, bu token'dan türetiyor.
async function getAuthToken() {
  const user = auth.currentUser;
  if (!user) throw new Error('not_authenticated');
  return user.getIdToken();
}

// ─────────────────────────────────────────────
// processScan — processCode() fonksiyonunun yerini alır
// ─────────────────────────────────────────────

/**
 * QR kodu veya manuel kodu sunucuya gönderir; puan / görev sonucunu döner.
 *
 * @param {{
 *   code: string,
 *   isManual?: boolean,
 *   userLat?: number,
 *   userLon?: number
 * }} params
 *
 * @returns {Promise<{
 *   success: boolean,
 *   error?: string,
 *   message?: string,
 *   point?: number,
 *   streak?: number,
 *   multiplier?: number,
 *   questCompleted?: boolean,
 *   newlyClaimed?: string[],
 *   questIcon?: string,
 *   isNewGlobalScan?: boolean
 * }>}
 */
export async function processScan({ code, isManual = false, userLat, userLon }) {
  const body = { code, isManual };
  if (typeof userLat === 'number') body.userLat = userLat;
  if (typeof userLon === 'number') body.userLon = userLon;

  const token = await getAuthToken();
  const res = await fetch(`${BASE_URL}/processScan`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  return res.json();
}

// ─────────────────────────────────────────────
// expireQuest — QuestCountdown onExpiry() çağrısının yerini alır
// ─────────────────────────────────────────────

/**
 * Süresi dolan görevin sunucuda pasife alınmasını tetikler.
 * QuestCountdown bileşenindeki doğrudan DB update() çağrısını kaldırıp
 * buraya yönlendirin.
 *
 * @param {string} questId
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function expireQuest(questId) {
  const token = await getAuthToken();
  const res = await fetch(`${BASE_URL}/expireQuest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ questId }),
  });

  return res.json();
}

// ─────────────────────────────────────────────
// getUserLocation — verifyUserLocation yardımcısının sarmalayıcısı
// ─────────────────────────────────────────────

/**
 * Tarayıcıdan GPS koordinatlarını alır.
 * Konum gerektiren bir QR taranmadan önce çağrılır ve
 * dönen koordinatlar processScan() çağrısına eklenir.
 *
 * @returns {Promise<{ok: boolean, lat?: number, lon?: number, error?: string}>}
 */
export function getUserLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      return resolve({ ok: false, error: 'unsupported' });
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ ok: true, lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => {
        const errorMap = { 1: 'denied', 2: 'unavailable', 3: 'timeout' };
        resolve({ ok: false, error: errorMap[err.code] || 'unknown' });
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  });
}

/**
 * Firebase Cloud Functions — Scanner Backend
 *
 * Bu dosya Scanner.jsx içindeki tüm iş mantığını backend'e taşır.
 * Güvenlik, veri bütünlüğü ve hile önleme için kritiktir.
 *
 * Kurulum:
 *   npm install firebase-functions firebase-admin
 *   firebase deploy --only functions
 */

const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onValueWritten } = require('firebase-functions/v2/database');
const admin = require('firebase-admin');
const { getAuth } = require('firebase-admin/auth');

// admin init index.js'de yapılıyor
function getDb() { return admin.database(); }

// uid → username eşlemesi değişmez; function instance ömrü boyunca cache'le.
// Bu sayede her tarama için fazladan `uids/{uid}` okuma yapılmaz.
const uidUsernameCache = new Map();

/**
 * Authorization: Bearer <idToken> header'ından kullanıcıyı doğrular ve
 * RTDB'deki username'i döner. Frontend'in body'de gönderdiği playerId'ye
 * artık güvenilmez; playerId yalnızca token'dan türetilir.
 *
 * @returns {Promise<{ok: true, uid: string, username: string} | {ok: false, status: number, error: string}>}
 */
async function verifyAuthAndGetUsername(req) {
  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!idToken) return { ok: false, status: 401, error: 'no_token' };

  let uid;
  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    uid = decoded.uid;
  } catch {
    return { ok: false, status: 401, error: 'invalid_token' };
  }

  if (uidUsernameCache.has(uid)) {
    return { ok: true, uid, username: uidUsernameCache.get(uid) };
  }

  const snap = await getDb().ref(`uids/${uid}`).get();
  const username = snap.exists() ? snap.val().username : null;
  if (!username) return { ok: false, status: 403, error: 'no_username_mapping' };

  uidUsernameCache.set(uid, username);
  return { ok: true, uid, username };
}

// ─────────────────────────────────────────────
// YARDIMCI FONKSİYONLAR
// ─────────────────────────────────────────────

/**
 * İki GPS koordinatı arasındaki mesafeyi metre cinsinden hesaplar.
 * Haversine formülü — Scanner.jsx/locationUtils.js'teki verifyUserLocation'ın
 * sunucu tarafı karşılığı.
 *
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 * @returns {number} metre cinsinden mesafe
 */
function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000; // Dünya yarıçapı metre
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(a));
}

/**
 * Oyuncunun banlı olup olmadığını kontrol eder.
 * Scanner.jsx'teki onValue(banRef) dinleyicisinin sunucu karşılığı.
 *
 * @param {string} playerId
 * @returns {Promise<boolean>}
 */
async function isPlayerBanned(playerId) {
  const snap = await getDb().ref(`players/${playerId}/banned`).get();
  return snap.val() === true;
}

/**
 * Sunucu taraflı tarama hız sınırı.
 * Scanner.jsx'teki localStorage tabanlı 3 saniyelik beklemeni sunucuda uygular.
 * localStorage manipülasyon hilesini tamamen engeller.
 *
 * @param {string} playerId
 * @param {number} nowMs  — Date.now()
 * @returns {Promise<{ok: boolean, waitMs?: number}>}
 */
async function checkScanRateLimit(playerId, nowMs) {
  const rlRef = getDb().ref(`rateLimits/scan/${playerId}`);
  const snap = await rlRef.get();
  const lastScanTime = snap.exists() ? snap.val() : 0;
  const elapsed = nowMs - lastScanTime;

  if (elapsed < 3000) {
    return { ok: false, waitMs: 3000 - elapsed };
  }

  await rlRef.set(nowMs);
  return { ok: true };
}

/**
 * QR / manuel kodu validCodes koleksiyonuna göre doğrular.
 * Scanner.jsx processCode() içindeki Firebase get() çağrılarının karşılığı.
 *
 * @param {string}  cleanCode — tarama veya manuel giriş değeri
 * @param {boolean} isManual  — true ise manualCode alanına göre arama yapılır
 * @returns {Promise<{ok: boolean, qrKey?: string, point?: number, codeData?: object, error?: string}>}
 */
async function resolveCode(cleanCode, isManual) {
  if (isManual) {
    // Manuel girişte tüm validCodes taranır, manualCode alanı eşleştirilir
    const snap = await getDb().ref('validCodes').get();
    if (!snap.exists()) return { ok: false, error: 'no_valid_codes' };

    let result = null;
    snap.forEach((child) => {
      if (child.val().manualCode === cleanCode.toUpperCase()) {
        result = { qrKey: child.key, point: child.val().point || 1, codeData: child.val() };
      }
    });

    return result ? { ok: true, ...result } : { ok: false, error: 'invalid_code' };
  }

  // Kamera taramasında doğrudan anahtara bakılır
  const snap = await getDb().ref(`validCodes/${cleanCode}`).get();
  if (!snap.exists()) return { ok: false, error: 'invalid_code' };

  const codeData = snap.val();
  return { ok: true, qrKey: cleanCode, point: codeData.point || 1, codeData };
}

/**
 * Görev (quest) ilerleme ve tamamlama mantığı.
 * Scanner.jsx processCode() içindeki quests.forEach bloğunun sunucu karşılığı.
 *
 * @param {object[]} activeQuests        — Firebase'den çekilen aktif görevler
 * @param {string}   matchedQrKey        — Doğrulanan QR anahtarı
 * @param {number}   basePoint           — Kodun temel puanı
 * @param {object}   currentQuestProgress — Oyuncunun mevcut ilerleme nesnesi
 * @param {string[]} currentClaimed       — Oyuncunun tamamladığı görev ID'leri
 * @param {number}   nowMs
 * @returns {{
 *   updatedQuestProgress: object,
 *   updatedClaimed: string[],
 *   newlyClaimed: string[],
 *   totalEarnedPoints: number,
 *   appliedMultiplier: number,
 *   questIcon: string,
 *   hasQuestProgressed: boolean
 * }}
 */
function evaluateQuestProgress(
  activeQuests,
  matchedQrKey,
  basePoint,
  currentQuestProgress,
  currentClaimed,
  nowMs
) {
  const questProgress = JSON.parse(JSON.stringify(currentQuestProgress)); // derin kopya
  const claimed = [...currentClaimed];

  let newlyClaimed = [];
  let totalEarnedPoints = basePoint;
  let appliedMultiplier = 1;
  let questIcon = '🚀';
  let hasQuestProgressed = false;

  const upperKey = matchedQrKey.toUpperCase();

  activeQuests.forEach((quest) => {
    // Süre dolmuş ya da önceden tamamlanmış görevleri atla
    if (claimed.includes(quest.id)) return;

    // ── RESET LOGIC ──────────────────────────────────────────────────────────
    // Scanner.jsx'te frontend'de yapılan reset mantığını sunucuda uygula.
    // Eğer görev yeniden başlatıldıysa (startTime > lastUpdate) oyuncunun
    // ilerlemesini sıfırla ve claimedQuests'ten çıkar.
    const qStartTime = quest.startTime || quest.activatedAt || 0;
    const qProg = questProgress[quest.id] || { count: 0, collectedCodes: [], lastUpdate: 0 };

    if (qStartTime > (qProg.lastUpdate || 0)) {
      questProgress[quest.id] = { count: 0, collectedCodes: [], lastUpdate: nowMs };
      const claimedIdx = claimed.indexOf(quest.id);
      if (claimedIdx > -1) claimed.splice(claimedIdx, 1);
    }

    if (!questProgress[quest.id]) {
      questProgress[quest.id] = { count: 0, collectedCodes: [], lastUpdate: nowMs };
    }
    if (!questProgress[quest.id].collectedCodes) {
      questProgress[quest.id].collectedCodes = [];
    }

    // ── KOD ÇÖZÜMLEME ────────────────────────────────────────────────────────
    let requiredCodes = [];
    if (Array.isArray(quest.codes)) requiredCodes = quest.codes;
    else if (quest.codes && typeof quest.codes === 'object') requiredCodes = Object.keys(quest.codes);
    else if (typeof quest.codes === 'string')
      requiredCodes = quest.codes.split(',').map((c) => c.trim()).filter(Boolean);

    const upperRequired = requiredCodes.map((c) => c.toUpperCase());
    let progressedThisQuest = false;

    if (upperRequired.length > 0) {
      // Spesifik kod gerektiren görev
      if (
        upperRequired.includes(upperKey) &&
        !questProgress[quest.id].collectedCodes.includes(upperKey)
      ) {
        questProgress[quest.id].collectedCodes.push(upperKey);
        questProgress[quest.id].lastUpdate = nowMs;
        progressedThisQuest = true;
      }
    } else {
      // Genel görev — herhangi bir kod sayılır
      const requiredCount = quest.required || 1;
      if (questProgress[quest.id].count < requiredCount) {
        questProgress[quest.id].count += 1;
        questProgress[quest.id].lastUpdate = nowMs;
        progressedThisQuest = true;
      }
    }

    if (!progressedThisQuest) return;

    hasQuestProgressed = true;
    const multiplier = Number(quest.points || 1);
    totalEarnedPoints = basePoint * multiplier;
    appliedMultiplier = multiplier;
    questIcon = quest.icon || '🚀';

    // ── TAMAMLAMA KONTROLÜ ───────────────────────────────────────────────────
    const isCompleted =
      upperRequired.length > 0
        ? upperRequired.every((c) => questProgress[quest.id].collectedCodes.includes(c))
        : questProgress[quest.id].count >= (quest.required || 1);

    if (isCompleted) {
      newlyClaimed.push(quest.id);
      claimed.push(quest.id);
    }
  });

  return {
    updatedQuestProgress: questProgress,
    updatedClaimed: claimed,
    newlyClaimed,
    totalEarnedPoints,
    appliedMultiplier,
    questIcon,
    hasQuestProgressed,
  };
}

// ─────────────────────────────────────────────
// CLOUD FUNCTION 1: processScan
// ─────────────────────────────────────────────

/**
 * POST /processScan
 *
 * Scanner.jsx'teki processCode() fonksiyonunun tamamını karşılar.
 * Frontend artık sadece bu endpoint'i çağırır; Firebase'e doğrudan yazmaz.
 *
 * Request body:
 * {
 *   playerId: string,   — localStorage'daki currentPlayer
 *   code:     string,   — ham QR değeri veya manuel kod
 *   isManual: boolean,  — manuel giriş mi?
 *   userLat:  number?,  — tarayıcıdan alınan enlem (sadece gerektiğinde)
 *   userLon:  number?   — tarayıcıdan alınan boylam (sadece gerektiğinde)
 * }
 *
 * Response:
 * {
 *   success:          boolean,
 *   error?:           string,       — hata kodu
 *   message?:         string,       — kullanıcıya gösterilecek mesaj
 *   point?:           number,
 *   streak?:          number,
 *   multiplier?:      number,
 *   questCompleted?:  boolean,
 *   newlyClaimed?:    string[],
 *   questIcon?:       string
 * }
 */
exports.processScan = onRequest({ region: 'europe-west1' }, async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    return res.status(204).send('');
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  // Kimlik doğrulama: playerId artık body'den değil, ID token'dan türetilir.
  const auth = await verifyAuthAndGetUsername(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ success: false, error: auth.error });
  }
  const playerId = auth.username;

  const { code, isManual = false, userLat, userLon } = req.body;

  if (!code) {
    return res.status(400).json({ success: false, error: 'missing_fields' });
  }

  const cleanCode = String(code).trim();
  const nowMs = Date.now();

  try {
    // ── 1. BAN KONTROLÜ ──────────────────────────────────────────────────────
    if (await isPlayerBanned(playerId)) {
      return res.status(403).json({
        success: false,
        error: 'banned',
        message: 'Hesabınız yasaklandı.',
      });
    }

    // ── 2. SUNUCU TARAFLI HIZ SINIRI ─────────────────────────────────────────
    const rlResult = await checkScanRateLimit(playerId, nowMs);
    if (!rlResult.ok) {
      return res.status(429).json({
        success: false,
        error: 'rate_limited',
        message: `Çok hızlı! ${Math.ceil(rlResult.waitMs / 1000)} saniye bekle.`,
      });
    }

    // ── 3. KOD DOĞRULAMA ────────────────────────────────────────────────────
    const codeResult = await resolveCode(cleanCode, isManual);
    if (!codeResult.ok) {
      return res.status(422).json({
        success: false,
        error: codeResult.error,
        message: 'Geçersiz kod! 🚫',
      });
    }

    const { qrKey, point: basePoint, codeData } = codeResult;

    // ── 4. KİLL-SWİTCH: Admin kodu kapattıysa ───────────────────────────────
    if (codeData.disabled === true) {
      return res.status(422).json({
        success: false,
        error: 'code_disabled',
        message: 'Bu QR geçici olarak kapatıldı! 🚧',
      });
    }

    // ── 5. KONUM DOĞRULAMA ──────────────────────────────────────────────────
    // Sunucu tarafında yapılır; frontend koordinat tahrifi engellenmiş olur.
    const hasGeoTarget =
      typeof codeData.lat === 'number' && typeof codeData.lon === 'number';

    if (hasGeoTarget) {
      if (typeof userLat !== 'number' || typeof userLon !== 'number') {
        return res.status(422).json({
          success: false,
          error: 'location_required',
          message: '📍 Bu kod için konum izni gerekli.',
        });
      }

      const tolerance = typeof codeData.radius === 'number' ? codeData.radius : 50;
      const distance = Math.round(haversineDistance(userLat, userLon, codeData.lat, codeData.lon));

      if (distance > tolerance) {
        return res.status(422).json({
          success: false,
          error: 'too_far',
          distance,
          message: `🚫 Hedeften ${distance}m uzaktasın. Yaklaşman gerekiyor!`,
        });
      }
    }

    // ── 6. OYUNCU VERİSİ ────────────────────────────────────────────────────
    const [playerSnap, questsSnap] = await Promise.all([
      getDb().ref(`players/${playerId}`).get(),
      getDb().ref('quests').get(),
    ]);

    if (!playerSnap.exists()) {
      return res.status(404).json({ success: false, error: 'player_not_found' });
    }

    const playerData = playerSnap.val();
    const currentScans = Array.isArray(playerData.scans) ? playerData.scans : [];
    const currentDetails = Array.isArray(playerData.scanDetails) ? playerData.scanDetails : [];
    const currentClaimed = Array.isArray(playerData.claimedQuests) ? playerData.claimedQuests : [];
    const currentQuestProgress = playerData.questProgress || {};

    const isNewGlobalScan = !currentScans.includes(qrKey);

    // ── 7. GÖREV İLERLEMESİ ─────────────────────────────────────────────────
    const activeQuests = questsSnap.exists()
      ? Object.entries(questsSnap.val())
          .filter(([, q]) => q.active === true || String(q.active).trim() === 'true')
          .map(([id, q]) => ({ id, ...q }))
      : [];

    const {
      updatedQuestProgress,
      updatedClaimed,
      newlyClaimed,
      totalEarnedPoints,
      appliedMultiplier,
      questIcon,
      hasQuestProgressed,
    } = evaluateQuestProgress(
      activeQuests,
      qrKey,
      isNewGlobalScan ? basePoint : 0,
      currentQuestProgress,
      currentClaimed,
      nowMs
    );

    // Yeni tarama yok ve görev ilerlemesi yok → çift tarama
    if (!isNewGlobalScan && !hasQuestProgressed) {
      return res.status(409).json({
        success: false,
        error: 'already_scanned',
        message: 'Bu logoyu zaten topladın! ✅',
      });
    }

    // ── 8. VERİTABANI YAZIMI ────────────────────────────────────────────────
    const newScansArray = isNewGlobalScan ? [...currentScans, qrKey] : currentScans;
    const currentTimeString = new Date().toLocaleString('tr-TR');
    const newStreak = (playerData.streak || 0) + 1;
    const newMaxStreak = Math.max(playerData.maxStreak || 0, newStreak);
    const newTotalScore = (playerData.totalScore || 0) + totalEarnedPoints;

    const updates = {
      [`players/${playerId}/scans`]: newScansArray,
      [`players/${playerId}/scanDetails`]: [
        ...currentDetails,
        { code: qrKey, time: currentTimeString, point: totalEarnedPoints, ts: nowMs },
      ],
      [`players/${playerId}/lastScan`]: qrKey,
      [`players/${playerId}/lastTime`]: currentTimeString,
      [`players/${playerId}/timestamp`]: nowMs,
      [`players/${playerId}/totalScore`]: newTotalScore,
      [`players/${playerId}/streak`]: newStreak,
      [`players/${playerId}/maxStreak`]: newMaxStreak,
      [`players/${playerId}/claimedQuests`]: updatedClaimed,
      [`players/${playerId}/questProgress`]: updatedQuestProgress,
      [`leaderboard/${playerId}`]: {
        username: playerData.username || playerId,
        totalScore: newTotalScore,
        timestamp: nowMs,
      },
    };

    await getDb().ref().update(updates);

    return res.status(200).json({
      success: true,
      point: totalEarnedPoints,
      streak: newStreak,
      multiplier: appliedMultiplier,
      questCompleted: newlyClaimed.length > 0,
      newlyClaimed,
      questIcon,
      isNewGlobalScan,
    });

  } catch (err) {
    console.error('processScan error:', err);
    return res.status(500).json({ success: false, error: 'server_error', message: err.message });
  }
});

// ─────────────────────────────────────────────
// CLOUD FUNCTION 2: expireQuest
// ─────────────────────────────────────────────

/**
 * POST /expireQuest
 *
 * QuestCountdown bileşeninin süre dolduğunda yaptığı
 *   update(ref(db, `quests/${questId}`), { active: false })
 * işleminin güvenli sunucu karşılığı.
 *
 * Frontend'den doğrudan DB yazmak yerine bu endpoint çağrılır;
 * böylece başka oyuncuların questlerini kapatması engellenir.
 *
 * Request body: { questId: string }
 */
exports.expireQuest = onRequest({ region: 'europe-west1' }, async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    return res.status(204).send('');
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  // Anonim çağrılar engellenir; sadece giriş yapmış kullanıcı tetikleyebilir.
  const auth = await verifyAuthAndGetUsername(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ success: false, error: auth.error });
  }

  const { questId } = req.body;
  if (!questId) return res.status(400).json({ success: false, error: 'missing_questId' });

  try {
    const snap = await getDb().ref(`quests/${questId}`).get();
    if (!snap.exists()) return res.status(404).json({ success: false, error: 'quest_not_found' });

    const quest = snap.val();

    // Süre gerçekten dolmuş mu? Sunucu saatiyle kontrol et.
    if (quest.expiresAt && Date.now() < quest.expiresAt) {
      return res.status(409).json({
        success: false,
        error: 'not_expired_yet',
        message: 'Görevin süresi henüz dolmadı.',
      });
    }

    await getDb().ref(`quests/${questId}`).update({ active: false });

    return res.status(200).json({ success: true, questId });
  } catch (err) {
    console.error('expireQuest error:', err);
    return res.status(500).json({ success: false, error: 'server_error', message: err.message });
  }
});

// ─────────────────────────────────────────────
// CLOUD FUNCTION 3: scheduledQuestExpiry (Cron)
// ─────────────────────────────────────────────

/**
 * Her 5 dakikada bir çalışır; expiresAt değeri geçmiş aktif görevleri kapatır.
 * Asıl tetikleyici frontend QuestCountdown bileşeni — kullanıcı sayfayı açık
 * tuttuğu sürece quest süresi dolar dolmaz `expireQuest` çağrısı gider.
 * Bu cron yalnızca emniyet ağı: hiçbir kullanıcı sayfayı açık tutmadığında
 * dahi quest'in en geç 5 dakika içinde pasife alınmasını garantiler.
 */
exports.scheduledQuestExpiry = onSchedule(
  { schedule: 'every 5 minutes', region: 'europe-west1' },
  async () => {
    const now = Date.now();
    const snap = await getDb().ref('quests').get();
    if (!snap.exists()) return;

    const updates = {};
    snap.forEach((child) => {
      const quest = child.val();
      if (quest.active === true && quest.expiresAt && now >= quest.expiresAt) {
        updates[`quests/${child.key}/active`] = false;
      }
    });

    if (Object.keys(updates).length > 0) {
      await getDb().ref().update(updates);
      console.log(`Expired quests:`, Object.keys(updates));
    }
  }
);

// ─────────────────────────────────────────────
// CLOUD FUNCTION 4: onPlayerBanned (DB Trigger)
// ─────────────────────────────────────────────

/**
 * Bir oyuncu banlandığında Firebase Realtime DB tetikleyicisi devreye girer.
 * Scanner.jsx'teki onValue(banRef) + alert() + navigate('/') akışının
 * sunucu tarafı logu. (Frontend dinleyicisi kalmaya devam edebilir.)
 *
 * Ek olarak: banlanan oyuncunun token'larını iptal eder (opsiyonel).
 */
exports.onPlayerBanned = onValueWritten(
  { ref: '/players/{playerId}/banned', region: 'us-central1' },
  async (event) => {
    const { playerId } = event.params;
    const isBanned = event.data.after.val();

    if (isBanned !== true) return;

    console.log(`Player banned: ${playerId}`);

    // İsteğe bağlı: oyuncunun aktif session'larını iptal et
    try {
      await admin.auth().revokeRefreshTokens(playerId);
    } catch (err) {
      // playerId ≠ auth UID ise hata verebilir, görmezden gel
      console.warn(`Token revocation skipped for ${playerId}:`, err.message);
    }
  }
);
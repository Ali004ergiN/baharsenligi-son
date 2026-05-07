/**
 * MapPage Backend Functions - Updated
 * Firebase Admin SDK ile yazılmış geliştirilmiş backend servisi.
 */

const admin = require('firebase-admin');
function getDb() {
  return admin.database();
}

// ─────────────────────────────────────────────────
// YARDIMCI FONKSİYONLAR
// ─────────────────────────────────────────────────

/**
 * Görevin codes alanını normalize eder.
 * Frontend'deki 3'lü mantığı (array, object, string) tekilleştirir.
 */
function normalizeCodes(codes) {
  if (!codes) return [];
  if (Array.isArray(codes)) return codes.map(c => c.toUpperCase());
  if (typeof codes === 'object') return Object.keys(codes).map(c => c.toUpperCase());
  if (typeof codes === 'string')
    return codes.split(',').map(c => c.trim().toUpperCase()).filter(Boolean);
  return [];
}

// ─────────────────────────────────────────────────
// 1. GÖREV & SINYAL YÖNETİMİ
// ─────────────────────────────────────────────────

/**
 * Tüm aktif görevleri döndürür. 
 * Frontend'deki "allQuests" mantığına uygun olarak her görevi tüm detaylarıyla çeker.
 */
async function getActiveQuests() {
  const snap = await getDb().ref('quests').once('value');
  const data = snap.val() || {};

  return Object.entries(data)
    .filter(([, q]) => q.active === true || String(q.active).trim() === 'true')
    .map(([id, q]) => ({
      id,
      ...q,
      mapPointId : Number(q.mapPointId),
      codes      : normalizeCodes(q.codes),
      points     : q.points || q.multiplier || 1, // Frontend "multiplier" veya "points" kullanıyor
      required   : q.required || 1
    }));
}

/**
 * Belirli bir harita noktasına (mapPointId) bağlı aktif görevleri filtreler.
 */
async function getQuestsByPoint(mapPointId) {
  const allActive = await getActiveQuests();
  return allActive.filter(q => q.mapPointId === Number(mapPointId));
}

// ─────────────────────────────────────────────────
// 2. QR KOD TARAMA & GELİŞMİŞ İLERLEME
// ─────────────────────────────────────────────────

/**
 * QR taramasını kaydeder ve etkilenen TÜM görevleri günceller.
 * MapPage'deki çoklu görev (allQuests.filter) mantığını simüle eder.
 */
async function recordQRScan(playerId, code, location = null) {
  const upperCode = code.toUpperCase().trim();
  const now = Date.now();

  // 1. ScanDetails Güncelleme (Duplicate Kontrolü)
  const detailsRef = getDb().ref(`players/${playerId}/scanDetails`);
  const detailsSnap = await detailsRef.once('value');
  const details = detailsSnap.val() || [];
  
  const scanArray = Array.isArray(details) ? details : Object.values(details);
  const alreadyScanned = scanArray.some(d => d.code === upperCode);

  if (!alreadyScanned) {
    const entry = { code: upperCode, timestamp: now };
    if (location) entry.location = location;
    await detailsRef.set([...scanArray, entry]);
  }

  // 2. Eşleşen Görevleri Bul ve Güncelle
  const activeQuests = await getActiveQuests();
  // Kodun dahil olduğu tüm aktif görevleri bul
  const matchedQuests = activeQuests.filter(q => q.codes.includes(upperCode));

  let updatedQuestIds = [];

  for (const quest of matchedQuests) {
    const progressRef = getDb().ref(`players/${playerId}/questProgress/${quest.id}`);
    const progressSnap = await progressRef.once('value');
    const progress = progressSnap.val() || { count: 0, collectedCodes: [] };

    const collected = progress.collectedCodes || [];
    if (!collected.includes(upperCode)) {
      await progressRef.update({
        count: (progress.count || 0) + 1,
        collectedCodes: [...collected, upperCode],
        lastUpdated: now
      });
      updatedQuestIds.push(quest.id);
    }
  }

  return { 
    alreadyScanned, 
    questUpdated: updatedQuestIds.length > 0, 
    updatedQuestIds 
  };
}

/**
 * Oyuncunun bir bölgedeki hem genel hem de görev bazlı ilerlemesini döndürür.
 * MapPage Detail Sheet mantığının backend karşılığı.
 */
async function getFullLocationProgress(playerId, locationTitle, mapPointId) {
  const [scanSnap, metaSnap, quests] = await Promise.all([
    getDb().ref(`players/${playerId}/scanDetails`).once('value'),
    getDb().ref(`MetaData/${locationTitle}`).once('value'),
    getQuestsByPoint(mapPointId)
  ]);

  const userScans = (scanSnap.val() || []).map(s => s.code);
  const meta = metaSnap.val() || {};
  const locCodes = normalizeCodes(meta.codes);

  // Genel Lokasyon İlerlemesi (Sarı Bar)
  const locationProgress = {
    collected: locCodes.filter(c => userScans.includes(c)).length,
    total: locCodes.length,
    label: "TOPLAM QR"
  };

  // Görev İlerlemesi (Mor Barlar)
  const questProgresses = await Promise.all(quests.map(async (q) => {
    const pSnap = await getDb().ref(`players/${playerId}/questProgress/${q.id}`).once('value');
    const p = pSnap.val() || { count: 0, collectedCodes: [] };
    
    return {
      questId: q.id,
      title: q.title || q.name || "GÖREV İLERLEMESİ",
      collected: q.codes.length > 0 ? (p.collectedCodes || []).length : (p.count || 0),
      total: q.codes.length > 0 ? q.codes.length : q.required,
      isQuest: true
    };
  }));

  return { locationProgress, questProgresses };
}

// ─────────────────────────────────────────────────
// 3. SKOR & LİDERLİK (Dinamik Puanlama)
// ─────────────────────────────────────────────────

async function getLeaderboard() {
  const [playersSnap, activeQuests] = await Promise.all([
    getDb().ref('players').once('value'),
    getActiveQuests(),
  ]);

  const players = playersSnap.val() || {};
  const board = [];

  for (const [playerId, playerData] of Object.entries(players)) {
    const details = playerData.scanDetails || [];
    const questProgress = playerData.questProgress || {};
    const totalScans = Array.isArray(details) ? details.length : Object.keys(details).length;

    let bonusPoints = 0;
    let completedQuestsCount = 0;

    for (const quest of activeQuests) {
      const qp = questProgress[quest.id] || { collectedCodes: [] };
      const required = quest.codes.length || quest.required;
      const collectedCount = (qp.collectedCodes || []).length || qp.count || 0;

      if (collectedCount >= required) {
        completedQuestsCount++;
        // x2, x3 gibi multiplier veya direkt points eklemesi
        bonusPoints += (quest.points || 1); 
      }
    }

    board.push({
      playerId,
      totalScans,
      completedQuestsCount,
      score: totalScans + bonusPoints
    });
  }

  return board.sort((a, b) => b.score - a.score);
}

// ─────────────────────────────────────────────────
// EXPORT
// ─────────────────────────────────────────────────

module.exports = {
  // Görevler
  getActiveQuests,
  getQuestsByPoint,
  
  // Tarama
  recordQRScan,
  getFullLocationProgress,
  
  // Sistem
  setGlobalHint: async (msg) => getDb().ref('systemSettings/globalHint').set({ message: msg, updatedAt: Date.now() }),
  getLeaderboard,
  
  // Metadata
  setLocationMetadata: (title, codes) => getDb().ref(`MetaData/${title}`).set({ codes: normalizeCodes(codes), updatedAt: Date.now() })
};
const { onRequest } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const { getAuth } = require('firebase-admin/auth');

const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp();
}

// ─────────────────────────────────────────────
// YARDIMCI: Firebase Auth token doğrulama
// Leaderboard.jsx'te localStorage'dan alınan
// currentPlayer güvensizdi; artık sunucu tarafında
// Firebase ID token ile doğrulama yapılıyor.
// ─────────────────────────────────────────────
async function verifyToken(req, res) {
  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!idToken) {
    res.status(401).json({ error: 'Yetkilendirme başlığı eksik.' });
    return null;
  }

  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    return decoded; // { uid, email, name, ... }
  } catch {
    res.status(401).json({ error: 'Geçersiz veya süresi dolmuş token.' });
    return null;
  }
}

// ─────────────────────────────────────────────
// 1. GET /leaderboard
//
// Önceki durum (Leaderboard.jsx):
//   - Firebase'e doğrudan client bağlantısı (onValue)
//   - Sıralama mantığı client'ta çalışıyordu
//   - Kimlik doğrulama yoktu
//
// Yeni durum:
//   - Admin SDK ile güvenli okuma
//   - Sıralama + truncate sunucuda yapılır
//   - ID token ile kimlik doğrulama zorunlu
// ─────────────────────────────────────────────
exports.getLeaderboard = onRequest(
  { cors: true, region: 'europe-west1' },
  async (req, res) => {
    if (req.method !== 'GET') {
      return res.status(405).json({ error: 'Sadece GET destekleniyor.' });
    }

    const user = await verifyToken(req, res);
    if (!user) return;

    try {
      const db = getDatabase();
      const snapshot = await db.ref('leaderboard').once('value');
      const data = snapshot.val() || {};

      // Sıralama: önce totalScore (azalan), eşitse timestamp (artan)
      const sorted = Object.entries(data)
        .map(([key, info]) => ({
          username: info.username || key,
          score: info.totalScore || 0,
          timestamp: info.timestamp || Infinity,
        }))
        .sort((a, b) =>
          b.score !== a.score
            ? b.score - a.score
            : a.timestamp - b.timestamp
        )
        .map((player, index) => ({
          rank: index + 1,
          username: player.username,
          // Uzun adları kısalt (client'ta yapılıyordu, artık burada)
          displayName:
            player.username.length > 14
              ? player.username.substring(0, 11) + '...'
              : player.username,
          score: player.score,
        }));

      return res.status(200).json({ players: sorted });
    } catch (err) {
      console.error('getLeaderboard hatası:', err);
      return res.status(500).json({ error: 'Sıralama tablosu alınamadı.' });
    }
  }
);

// ─────────────────────────────────────────────
// 2. POST /updateScore
//
// Önceki durum:
//   - Skor güncellemesi tamamen client'tan yapılıyordu;
//     kullanıcı istediği değeri yazabilirdi.
//
// Yeni durum:
//   - Skor yalnızca sunucu tarafında arttırılır
//   - İstek gövdesinden gelen "delta" değeri validate edilir
//   - uid, token'dan alınır; client'ın gönderdiğine güvenilmez
// ─────────────────────────────────────────────
exports.updateScore = onRequest(
  { cors: true, region: 'europe-west1' },
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Sadece POST destekleniyor.' });
    }

    const user = await verifyToken(req, res);
    if (!user) return;

    const { delta } = req.body;

    if (
      typeof delta !== 'number' ||
      !Number.isInteger(delta) ||
      delta <= 0 ||
      delta > 1000 // tek istekte maksimum kazanılabilecek skor
    ) {
      return res.status(400).json({ error: 'Geçersiz delta değeri.' });
    }

    try {
      const db = getDatabase();
      const playerRef = db.ref(`leaderboard/${user.uid}`);

      await playerRef.transaction((current) => {
        if (!current) {
          return {
            username: user.name || user.email,
            totalScore: delta,
            timestamp: Date.now(),
          };
        }
        return {
          ...current,
          totalScore: (current.totalScore || 0) + delta,
          timestamp: current.timestamp, // ilk kayıt zamanı korunur
        };
      });

      const updated = await playerRef.once('value');
      return res.status(200).json({ score: updated.val().totalScore });
    } catch (err) {
      console.error('updateScore hatası:', err);
      return res.status(500).json({ error: 'Skor güncellenemedi.' });
    }
  }
);

// ─────────────────────────────────────────────
// 3. GET /verifySession
//
// Önceki durum (Leaderboard.jsx):
//   - useEffect içinde localStorage.getItem('currentPlayer')
//     boşsa navigate('/') yapılıyordu; kolayca atlatılabilir.
//
// Yeni durum:
//   - Firebase ID token sunucuda doğrulanır
//   - Geçerliyse kullanıcı bilgisi döner; geçersizse 401
// ─────────────────────────────────────────────
exports.verifySession = onRequest(
  { cors: true, region: 'europe-west1' },
  async (req, res) => {
    if (req.method !== 'GET') {
      return res.status(405).json({ error: 'Sadece GET destekleniyor.' });
    }

    const user = await verifyToken(req, res);
    if (!user) return;

    return res.status(200).json({
      uid: user.uid,
      username: user.name || user.email,
    });
  }
);

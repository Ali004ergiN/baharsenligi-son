np/**
 * MapPage Express API Routes (mapApi.js)
 * * Bu dosya, `mapBackend.js` dosyasında tanımlanan geliştirilmiş backend fonksiyonlarını
 * bir Express.js API'si olarak dışarıya açar. Mobil veya web frontend uygulamanızdan (örn. MapPage.jsx)
 * bu endpoint'leri çağırarak harita, görev ve QR tarama işlemlerini gerçekleştirebilirsiniz.
 * * Örnek Kullanım:
 * const express = require('express');
 * const app = express();
 * const mapApi = require('./mapApi');
 * * app.use(express.json());
 * app.use('/api/map', mapApi);
 */

const express = require('express');
const router = express.Router();
const mapBackend = require('./mapBackend');

// Kimlik doğrulama ara yazılımı (Middleware) - İhtiyacınıza göre özelleştirebilirsiniz
const requireAuth = (req, res, next) => {
  const playerId = req.headers['player-id'] || req.query.playerId || req.body.playerId;
  if (!playerId) {
    return res.status(401).json({
      success: false,
      message: 'Yetkilendirme hatası: Player ID (Oyuncu Kimliği) başlıkta (headers) veya gövdede (body) eksik.'
    });
  }
  req.playerId = playerId;
  next();
};

// ─────────────────────────────────────────────────
// 1. GÖREV & SINYAL ENDPOINT'LERİ
// ─────────────────────────────────────────────────

/**
 * @route   GET /api/map/quests/active
 * @desc    Tüm aktif görevleri ve ilişkili harita noktalarını getirir (Radar ekranındaki sinyaller için)
 * @access  Public/Private
 */
router.get('/quests/active', async (req, res) => {
  try {
    const activeQuests = await mapBackend.getActiveQuests();
    res.status(200).json({
      success: true,
      data: activeQuests
    });
  } catch (error) {
    console.error('Aktif görevler getirilirken hata:', error);
    res.status(500).json({ success: false, message: 'Aktif görevler listelenemedi.', error: error.message });
  }
});

/**
 * @route   GET /api/map/points/:pointId/quests
 * @desc    Belirli bir harita noktasına (mapPointId) bağlı aktif görevleri getirir
 * @access  Public/Private
 */
router.get('/points/:pointId/quests', async (req, res) => {
  try {
    const pointId = req.params.pointId;
    const quests = await mapBackend.getQuestsByPoint(pointId);
    res.status(200).json({
      success: true,
      data: quests
    });
  } catch (error) {
    console.error(`Nokta #${pointId} görevleri getirilirken hata:`, error);
    res.status(500).json({ success: false, message: 'Noktaya ait görevler listelenemedi.', error: error.message });
  }
});

// ─────────────────────────────────────────────────
// 2. QR TARAMA & OYUNCU İLERLEME ENDPOINT'LERİ
// ─────────────────────────────────────────────────

/**
 * @route   POST /api/map/scan
 * @desc    Oyuncu bir QR kod taradığında çağrılır. Tarama geçmişine ekler ve aktif görevleri tetikler.
 * @access  Private (Headers: player-id)
 */
router.post('/scan', requireAuth, async (req, res) => {
  try {
    const { code, location } = req.body;
    const playerId = req.playerId;

    if (!code) {
      return res.status(400).json({ success: false, message: 'QR kod içeriği (code) zorunludur.' });
    }

    const result = await mapBackend.recordQRScan(playerId, code, location);

    res.status(200).json({
      success: true,
      message: result.alreadyScanned ? 'Kod daha önce taranmıştı.' : 'QR kod başarıyla kaydedildi.',
      ...result
    });
  } catch (error) {
    console.error('QR taraması kaydedilirken hata:', error);
    res.status(500).json({ success: false, message: 'QR taraması işlenemedi.', error: error.message });
  }
});

/**
 * @route   GET /api/map/progress/:locationTitle/:pointId
 * @desc    Oyuncunun belirli bir bölgedeki genel (Sarı bar) ve görev bazlı (Mor barlar) ilerlemesini döner
 * @access  Private (Headers: player-id)
 */
router.get('/progress/:locationTitle/:pointId', requireAuth, async (req, res) => {
  try {
    const playerId = req.playerId;
    const { locationTitle, pointId } = req.params;

    const progressData = await mapBackend.getFullLocationProgress(playerId, locationTitle, pointId);

    res.status(200).json({
      success: true,
      data: progressData
    });
  } catch (error) {
    console.error('İlerleme verisi getirilirken hata:', error);
    res.status(500).json({ success: false, message: 'İlerleme durumu sorgulanamadı.', error: error.message });
  }
});

// ─────────────────────────────────────────────────
// 3. GLOBAL HİNT & SKOR ENDPOINT'LERİ
// ─────────────────────────────────────────────────

/**
 * @route   POST /api/map/hint
 * @desc    HUD ekranında gösterilen global ipucunu (Kovan Bildirisi) günceller
 * @access  Admin (Opsiyonel olarak admin kontrolü eklenmelidir)
 */
router.post('/hint', async (req, res) => {
  try {
    const { message } = req.body;
    if (!message) {
      return res.status(400).json({ success: false, message: 'Mesaj alanı zorunludur.' });
    }

    await mapBackend.setGlobalHint(message);
    res.status(200).json({
      success: true,
      message: 'Global ipucu başarıyla güncellendi.'
    });
  } catch (error) {
    console.error('Global ipucu güncellenirken hata:', error);
    res.status(500).json({ success: false, message: 'İpucu güncellenemedi.', error: error.message });
  }
});

/**
 * @route   GET /api/map/leaderboard
 * @desc    Oyuncuların toplam QR taramaları ve tamamladıkları görevlere göre liderlik tablosunu getirir
 * @access  Public
 */
router.get('/leaderboard', async (req, res) => {
  try {
    const leaderboard = await mapBackend.getLeaderboard();
    res.status(200).json({
      success: true,
      data: leaderboard
    });
  } catch (error) {
    console.error('Liderlik tablosu getirilirken hata:', error);
    res.status(500).json({ success: false, message: 'Liderlik tablosu listelenemedi.', error: error.message });
  }
});

// ─────────────────────────────────────────────────
// 4. ADMIN & METADATA ENDPOINT'LERİ
// ─────────────────────────────────────────────────

/**
 * @route   POST /api/map/metadata
 * @desc    Bir lokasyona ait geçerli QR kod listesini (veya metadata) ayarlar
 * @access  Admin
 */
router.post('/metadata', async (req, res) => {
  try {
    const { locationTitle, codes } = req.body;
    if (!locationTitle || !codes) {
      return res.status(400).json({ success: false, message: 'Lokasyon başlığı ve kodlar zorunludur.' });
    }

    await mapBackend.setLocationMetadata(locationTitle, codes);
    res.status(200).json({
      success: true,
      message: `${locationTitle} için metadata başarıyla güncellendi.`
    });
  } catch (error) {
    console.error('Metadata güncellenirken hata:', error);
    res.status(500).json({ success: false, message: 'Metadata güncellenemedi.', error: error.message });
  }
});

module.exports = router;

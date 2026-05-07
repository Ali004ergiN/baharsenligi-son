/**
 * HIVE - QR HUNTING GAME BACKEND (index.js)
 * Bu dosya Firebase Cloud Functions üzerinde çalışır.
 */

const functions = require("firebase-functions/v1");
const admin = require("firebase-admin");

// Bölge tanımı
const region = "europe-west1";

// Uygulamayı başlat
if (!admin.apps.length) {
    admin.initializeApp();
}

const db = { ref: (...args) => admin.database().ref(...args) };

/**
 * handleQRScan: QR kod okutulduğunda puan, streak ve log kayıtlarını yönetir.
 * Güvenlik için 'transaction' kullanarak puan hilesini ve çakışmaları önler.
 */
exports.handleQRScan = functions.region(region).https.onCall(async (data, context) => {
    // 1. Yetkilendirme Kontrolü
    // Kullanıcı giriş yapmamışsa işlemi reddet
    if (!context.auth) {
        throw new functions.https.HttpsError(
            'unauthenticated', 
            'Bu işlemi yapmak için giriş yapmalısınız.'
        );
    }

    const { qrCodeId } = data;
    const uid = context.auth.uid; // Giriş yapan kullanıcının ID'si

    // QR Kod ID kontrolü
    if (!qrCodeId) {
        throw new functions.https.HttpsError(
            'invalid-argument', 
            'Geçersiz QR kod verisi.'
        );
    }

    try {
        // Tüm güncellemeleri tek bir 'transaction' içinde yapıyoruz
        // Bu sayede veri tutarlılığı %100 sağlanır
        const result = await db.ref().transaction((root) => {
            // Veritabanı boşsa veya yüklenmemişse
            if (!root) return root;

            // Veri yollarını tanımla
            const player = root.players && root.players[uid];
            const qrInfo = root.MetaData && root.MetaData.activeValidCodes && root.MetaData.activeValidCodes[qrCodeId];

            // A) QR Kod Geçerlilik Kontrolü
            if (!qrInfo) {
                console.log(`Geçersiz QR denemesi: ${qrCodeId}`);
                return; // İşlemi iptal et (null döndürür)
            }

            // B) Mükerrer Okuma Kontrolü
            // Eğer bu QR zaten kullanıcının scanDetails listesinde varsa işlem yapma
            if (player && player.scanDetails && player.scanDetails[qrCodeId]) {
                console.log(`Kullanıcı ${uid} bu kodu zaten okutmuş: ${qrCodeId}`);
                return; 
            }

            // C) Değerleri Hazırla
            const pointsToAdd = qrInfo.value || 10;
            const currentScore = (player && player.totalScore) || 0;
            const currentStreak = (player && player.streak) || 0;
            const currentMaxStreak = (player && player.maxStreak) || 0;

            const newStreak = currentStreak + 1;
            const newTotalScore = currentScore + pointsToAdd;

            // D) Veri Yapısını Güncelle
            if (!root.players) root.players = {};
            if (!root.players[uid]) {
                root.players[uid] = {
                    totalScore: 0,
                    streak: 0,
                    maxStreak: 0,
                    scanDetails: {}
                };
            }

            // Yeni değerleri ata
            root.players[uid].totalScore = newTotalScore;
            root.players[uid].streak = newStreak;
            root.players[uid].maxStreak = Math.max(currentMaxStreak, newStreak);
            
            // Okuma detayını ekle
            if (!root.players[uid].scanDetails) root.players[uid].scanDetails = {};
            root.players[uid].scanDetails[qrCodeId] = {
                timestamp: admin.database.ServerValue.TIMESTAMP,
                points: pointsToAdd,
                codeName: qrInfo.name || 'Unknown Logo'
            };

            return root; // Güncellenmiş veriyi kaydet
        });

        // İşlem başarılı mı kontrol et
        if (!result.committed) {
            return { success: false, message: "Kod zaten okutulmuş veya geçersiz." };
        }

        return { 
            success: true, 
            message: "Puan başarıyla eklendi!",
            addedPoints: result.snapshot.child(`players/${uid}/scanDetails/${qrCodeId}/points`).val()
        };

    } catch (error) {
        console.error("Cloud Function Hatası:", error);
        throw new functions.https.HttpsError('internal', 'Sunucu tarafında bir hata oluştu.');
    }
});
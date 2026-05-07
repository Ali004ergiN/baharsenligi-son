/**
 * HIVE - QR HUNTING GAME API SERVICE
 * Created for: Dark Luxury UI / Hive Project
 * Functionality: Bridges the Frontend with Firebase Cloud Functions
 */

import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from './firebase'; // Firebase yapılandırma dosyanızın yolu

// Firebase Functions servisini başlat
const functions = getFunctions(app);

/**
 * handleQRScan Cloud Function çağrısı
 * Bu fonksiyon, backend tarafındaki puan hesaplama, streak ve kayıt işlemlerini tetikler.
 */
const handleQRScanCallable = httpsCallable(functions, 'handleQRScan');

/**
 * QR Kod okutma işlemini başlatan API fonksiyonu.
 * * @param {string} qrCodeId - Okutulan QR kodun benzersiz kimliği.
 * @returns {Promise<{success: boolean, data: any, error: string|null}>}
 */
export const processQRScan = async (qrCodeId) => {
  if (!qrCodeId) {
    return {
      success: false,
      data: null,
      error: "QR kod verisi eksik."
    };
  }

  try {
    // Backend fonksiyonunu çağır
    const response = await handleQRScanCallable({ qrCodeId });

    // Cloud Functions başarılı bir şekilde döndüğünde
    return {
      success: true,
      data: response.data,
      error: null
    };

  } catch (error) {
    // Hata yönetimi (Hata mesajlarını kullanıcı dostu hale getiriyoruz)
    console.error("HIVE_API_ERROR [processQRScan]:", error);

    let errorMessage = "Beklenmedik bir hata oluştu. Lütfen tekrar deneyin.";

    // Firebase spesifik hata kodları
    switch (error.code) {
      case 'unauthenticated':
        errorMessage = "İşlem yapabilmek için giriş yapmalısınız.";
        break;
      case 'permission-denied':
        errorMessage = "Bu işlemi yapmak için yetkiniz bulunmuyor.";
        break;
      case 'not-found':
        errorMessage = "Geçersiz veya süresi dolmuş QR kod.";
        break;
      case 'resource-exhausted':
        errorMessage = "Çok fazla deneme yaptınız, lütfen biraz bekleyin.";
        break;
      case 'internal':
        errorMessage = "Sunucu tarafında bir hata oluştu. Lütfen yöneticiyle iletişime geçin.";
        break;
      default:
        errorMessage = error.message || errorMessage;
    }

    return {
      success: false,
      data: null,
      error: errorMessage
    };
  }
};

/**
 * İleride eklenebilecek diğer API servisleri için yer tutucu.
 * Örn: Leaderboard çekme, Profil güncelleme vb.
 */
export const apiService = {
  processQRScan,
  // getLeaderboard: async () => { ... }
};

export default apiService;
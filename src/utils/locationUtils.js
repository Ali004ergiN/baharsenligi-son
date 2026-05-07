// İki coğrafi koordinat arasındaki mesafeyi METRE cinsinden hesaplar (Haversine formülü).
// Dünyanın küre olduğunu varsayar — birkaç metre hata payı yeterli hassasiyet.
export const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 6371e3; // Dünya yarıçapı (metre)
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

// Tarayıcıdan kullanıcının anlık GPS konumunu okur ve hedef ile karşılaştırır.
// Dönüş şekli (her zaman resolve eder, reject etmez):
//   { ok: true,  distance: 23, accuracy: 12, userLat, userLon, tolerance: 50 }
//   { ok: false, error: 'denied' | 'unavailable' | 'timeout' | 'unsupported' | 'insecure' | 'too_far',
//                message: 'okunabilir Türkçe mesaj',
//                distance?: 124, accuracy?: 18 }
export const verifyUserLocation = (targetLat, targetLon, toleranceM = 50) => {
  return new Promise((resolve) => {
    // 1. Tarayıcı geolocation'ı destekliyor mu?
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({
        ok: false,
        error: 'unsupported',
        message: 'Tarayıcınız konum özelliğini desteklemiyor.',
      });
      return;
    }

    // 2. Secure context kontrolü (HTTPS veya localhost zorunlu).
    const isSecure = typeof window !== 'undefined' && window.isSecureContext;
    if (!isSecure) {
      resolve({
        ok: false,
        error: 'insecure',
        message: 'Konum doğrulama HTTPS gerektiriyor (mobil cihazda http üzerinden çalışmaz).',
      });
      return;
    }

    // 3. GPS oku
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const userLat = position.coords.latitude;
        const userLon = position.coords.longitude;
        const accuracy = position.coords.accuracy || 0;

        const distance = calculateDistance(userLat, userLon, targetLat, targetLon);

        // GPS'in raporladığı hassasiyeti tolerans'a ekleyelim — büyük hassasiyet
        // hatası varsa kullanıcıyı haksız yere reddetmeyelim. Ama 30m'lik bir
        // tavana koyalım ki sınırsız esnetilemesin.
        const accuracyAllowance = Math.min(accuracy, 30);
        const effectiveTolerance = toleranceM + accuracyAllowance;
        const ok = distance <= effectiveTolerance;

        resolve({
          ok,
          error: ok ? null : 'too_far',
          message: ok
            ? null
            : `Hedeften ${Math.round(distance)} metre uzaktasın. Tarama için yaklaşman gerekiyor!`,
          distance: Math.round(distance),
          accuracy: Math.round(accuracy),
          userLat,
          userLon,
          tolerance: toleranceM,
        });
      },
      (err) => {
        let error = 'unknown';
        let message = 'Konum alınamadı.';
        if (err && err.code === 1) {
          error = 'denied';
          message = 'Konum izni reddedildi. QR taramak için konum izni gerekli.';
        } else if (err && err.code === 2) {
          error = 'unavailable';
          message = 'GPS sinyali alınamıyor. Açık alana çıkıp tekrar dene.';
        } else if (err && err.code === 3) {
          error = 'timeout';
          message = 'Konum alma zaman aşımına uğradı. Tekrar dene.';
        }
        resolve({ ok: false, error, message });
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 10000, // son 10 saniyedeki sabit ölçümü kullanılabilir
      }
    );
  });
};

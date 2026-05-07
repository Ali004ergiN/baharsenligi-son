/**
 * Firebase Cloud Functions — Welcome.jsx Backend
 *
 * Karşılık verilen frontend fonksiyonları:
 *   handleRegister       → POST /registerUser
 *   handleVerifyCode     → POST /verifyAndCreateUser
 *   handleLogin          → POST /loginUser
 *   handleForgotPassword → POST /forgotPassword
 *   handleSubmitTicket   → POST /submitTicket
 *
 * Taşınan yardımcı mantıklar:
 *   • E-posta doğrulama (regex + tekrar eden rakam kontrolü)
 *   • 6 haneli doğrulama kodu üretimi ve geçici hafızada saklama
 *   • Gerçek e-posta gönderimi (Nodemailer / SendGrid)
 *   • Rate limiting (artık localStorage değil, sunucu tarafı)
 *   • Cihaz/IP ban kontrolü
 *   • Firebase Admin işlemleri (kullanıcı oluşturma, DB yazma)
 */

const functions = require("firebase-functions/v1");
const admin     = require("firebase-admin");
const nodemailer = require("nodemailer");

// Bölge tanımı — tüm fonksiyonlar europe-west1'e deploy edilir
const region = "europe-west1";

if (!admin.apps.length) {
  admin.initializeApp();
}
const db = { ref: (...args) => admin.database().ref(...args) };

// ─── E-posta gönderici ayarları ─────────────────────────────────────────────
// functions/.env dosyasından okunur
const smtpHost = process.env.SMTP_HOST || "";
const smtpPort = parseInt(process.env.SMTP_PORT || "587", 10);
const smtpUser = process.env.SMTP_USER || "";
const smtpPass = process.env.SMTP_PASS || "";

const isTestMode = !smtpUser || !smtpPass;

const transporter = isTestMode
  ? null
  : nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });

/**
 * E-posta gönderir; SMTP ayarları yoksa test modunda konsola yazar.
 */
async function sendMail(mailOptions) {
  if (isTestMode) {
    console.warn("⚠️ SMTP ayarları eksik — TEST MODU. E-posta gönderilmedi.");
    console.log("📧 Mail içeriği:", JSON.stringify(mailOptions, null, 2));
    return;
  }
  await transporter.sendMail(mailOptions);
}

// ─── Geçici Doğrulama Kodu Deposu ───────────────────────────────────────────
// Önceden bellek-içi Map kullanılıyordu; Cloud Functions'ın birden fazla
// instance'ta çalıştığı durumlarda kayıt instance'ı ile doğrulama instance'ı
// farklı olabildiğinden "doğrulama isteği bulunamadı" hatasına yol açıyordu.
// Artık RTDB üzerinde paylaşımlı olarak tutuluyor.

function emailToKey(email) {
  return email.replace(/@/g, "_at_").replace(/\./g, "_dot_");
}

/**
 * Firebase RTDB path anahtarı olarak kullanılmak üzere IP adresini temizler.
 * RTDB path'inde ".", "#", "$", "[", "]", ":" karakterleri yasaktır.
 * IPv4 noktaları ve IPv6 iki nokta üst üsteleri alt çizgiye dönüştürülür.
 */
function sanitizeIp(ip) {
  return (ip || "unknown").replace(/[.\[\]#$:]/g, "_");
}

async function setPendingVerification(email, payload) {
  await db.ref(`pendingVerifications/${emailToKey(email)}`).set(payload);
}

async function getPendingVerification(email) {
  const snap = await db.ref(`pendingVerifications/${emailToKey(email)}`).once("value");
  return snap.exists() ? snap.val() : null;
}

async function deletePendingVerification(email) {
  await db.ref(`pendingVerifications/${emailToKey(email)}`).remove();
}

// ─── Yardımcı fonksiyonlar ──────────────────────────────────────────────────

const EMAIL_REGEX = /^c(19|20|21|22|23|24|25)\d{5}@student\.cankaya\.edu\.tr$/i;

function isValidStudentEmail(email) {
  return EMAIL_REGEX.test(email);
}

function hasRepeatingDigits(email) {
  const numberPart = email.split("@")[0].slice(1);
  return /(.)\1{4,}/.test(numberPart);
}

// Firebase RTDB path'lerinde ".", "#", "$", "[", "]" yasaktır;
// e-posta veya IP'yi rate-limit anahtarı yapmadan önce bu karakterleri temizle.
function sanitizeKey(key) {
  return String(key || "unknown").replace(/[.#$[\]/]/g, "_");
}

/**
 * Sunucu taraflı rate limit.
 * Firebase Realtime DB'de `rateLimits/{key}` yolunu kullanır.
 * @returns {{ blocked: boolean, remainingSeconds: number }}
 */
async function checkRateLimit(key, maxAttempts = 3, windowMs = 60_000, blockMs = 60_000) {
  const ref  = db.ref(`rateLimits/${sanitizeKey(key)}`);
  const snap = await ref.once("value");
  const data = snap.val() || { attempts: 0, firstAttempt: Date.now(), blockedUntil: 0 };
  const now  = Date.now();

  if (data.blockedUntil && now < data.blockedUntil) {
    return { blocked: true, remainingSeconds: Math.ceil((data.blockedUntil - now) / 1000) };
  }
  return { blocked: false, remainingSeconds: 0 };
}

async function recordRateLimitAttempt(key, maxAttempts = 3, windowMs = 60_000, blockMs = 60_000) {
  const ref  = db.ref(`rateLimits/${sanitizeKey(key)}`);
  const snap = await ref.once("value");
  const now  = Date.now();
  const data = snap.val() || { attempts: 0, firstAttempt: now, blockedUntil: 0 };

  let { attempts, firstAttempt } = data;
  if (now - firstAttempt > windowMs) { attempts = 0; firstAttempt = now; }

  attempts += 1;
  const blockedUntil = attempts >= maxAttempts ? now + blockMs : 0;
  await ref.set({ attempts, firstAttempt, blockedUntil });
  return { blocked: blockedUntil > 0, remainingSeconds: blockedUntil > 0 ? Math.ceil(blockMs / 1000) : 0 };
}

async function clearRateLimit(key) {
  await db.ref(`rateLimits/${sanitizeKey(key)}`).remove();
}

// ─── 1. KULLANICI KAYIT BAŞLATMA ─────────────────────────────────────────────
/**
 * Frontend handleRegister() fonksiyonunun ağır iş yükünü üstlenir:
 *   - Girdi doğrulama
 *   - Kullanıcı adı / e-posta çakışma kontrolü
 *   - Ban kontrolü
 *   - 6 haneli kod üretimi
 *   - Gerçek e-posta gönderimi
 */
exports.registerUser = functions.region(region).https.onCall(async (data, context) => {
  const { email, username, password } = data;

  if (!email || !username || !password) {
    throw new functions.https.HttpsError("invalid-argument", "Tüm alanlar zorunludur.");
  }

  const trimmedEmail    = email.trim().toLowerCase();
  const trimmedUsername = username.trim();

  // ── E-posta format kontrolü
  if (!isValidStudentEmail(trimmedEmail)) {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "Geçerli bir öğrenci e-postası giriniz. (Örn: c2428033@student.cankaya.edu.tr)"
    );
  }
  if (hasRepeatingDigits(trimmedEmail)) {
    throw new functions.https.HttpsError("invalid-argument", "Geçersiz e-posta adresi.");
  }
  if (password.trim().length < 6) {
    throw new functions.https.HttpsError("invalid-argument", "Şifre en az 6 karakter olmalıdır.");
  }

  // ── Rate limit kontrolü
  const ip    = sanitizeIp(context.rawRequest?.ip);
  const rlKey = `register_${ip}`;
  const rl    = await checkRateLimit(rlKey);
  if (rl.blocked) {
    throw new functions.https.HttpsError(
      "resource-exhausted",
      `Çok fazla deneme. ${rl.remainingSeconds} saniye bekleyin.`
    );
  }

  // ── Kullanıcı adı müsaitliği
  const playerSnap = await db.ref(`players/${trimmedUsername}`).once("value");
  if (playerSnap.exists()) {
    await recordRateLimitAttempt(rlKey);
    throw new functions.https.HttpsError("already-exists", "Bu kullanıcı adı kullanılıyor.");
  }

  // ── E-posta ban kontrolü
  const emailKey  = trimmedEmail.replace(/@/g, "_at_").replace(/\./g, "_dot_");
  const emailSnap = await db.ref(`emails/${emailKey}`).once("value");
  if (emailSnap.exists() && emailSnap.val().banned) {
    throw new functions.https.HttpsError("permission-denied", "Bu e-posta adresi engellenmiştir. 🚫");
  }

  // ── 6 haneli doğrulama kodu üret
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  await setPendingVerification(trimmedEmail, {
    code,
    username: trimmedUsername,
    password: password.trim(),
    expiresAt: Date.now() + 10 * 60 * 1000, // 10 dakika geçerli
  });

  // ── Gerçek e-posta gönder
  await sendMail({
    from: `"Kovan 🐝" <${smtpUser}>`,
    to: trimmedEmail,
    subject: "Kovan — E-posta Doğrulama Kodunuz",
    html: `
      <div style="font-family:sans-serif;max-width:400px;margin:auto">
        <h2 style="color:#FFC107">🐝 Kovan'a Hoş Geldin!</h2>
        <p>Kayıt işlemini tamamlamak için aşağıdaki <strong>6 haneli kodu</strong> kullan:</p>
        <div style="font-size:2.5rem;font-weight:900;letter-spacing:8px;color:#111;
                    background:#FFC107;padding:16px;border-radius:8px;text-align:center">
          ${code}
        </div>
        <p style="color:#666;font-size:0.85rem;margin-top:12px">
          Bu kod 10 dakika geçerlidir. Eğer bu isteği sen yapmadıysan, görmezden gel.
        </p>
      </div>
    `,
  });

  return { success: true, message: "Doğrulama kodu e-postanıza gönderildi." };
});

// ─── 2. KOD DOĞRULAMA VE HESAP AÇMA ─────────────────────────────────────────
/**
 * Frontend handleVerifyCode() fonksiyonunu karşılar.
 * Kodu sunucuda doğrular; başarılıysa Firebase Auth kullanıcısı ve
 * Realtime DB kayıtlarını (players / leaderboard / uids) oluşturur.
 */
exports.verifyAndCreateUser = functions.region(region).https.onCall(async (data, context) => {
  const { email, code } = data;
  const trimmedEmail = email?.trim().toLowerCase();

  if (!trimmedEmail || !code) {
    throw new functions.https.HttpsError("invalid-argument", "E-posta ve kod zorunludur.");
  }

  const pending = await getPendingVerification(trimmedEmail);

  // ── Kayıt bulunamadı veya süresi dolmuş
  if (!pending) {
    throw new functions.https.HttpsError(
      "not-found",
      "Doğrulama isteği bulunamadı veya süresi dolmuştu. Lütfen tekrar kayıt olun."
    );
  }
  if (Date.now() > pending.expiresAt) {
    await deletePendingVerification(trimmedEmail);
    throw new functions.https.HttpsError("deadline-exceeded", "Kodun süresi doldu. Tekrar kayıt ol.");
  }

  // ── Yanlış kod — deneme sayacı
  const attemptKey = `verify_${trimmedEmail}`;
  if (code !== pending.code) {
    const result = await recordRateLimitAttempt(attemptKey, 5, 10 * 60_000, 5 * 60_000);
    if (result.blocked) {
      await deletePendingVerification(trimmedEmail);
      throw new functions.https.HttpsError(
        "resource-exhausted",
        `Çok fazla yanlış deneme. ${result.remainingSeconds} saniye engellendi.`
      );
    }
    throw new functions.https.HttpsError("unauthenticated", "Hatalı doğrulama kodu.");
  }

  // ── Kod doğru: Firebase Auth kullanıcısı oluştur
  const { username, password } = pending;
  let uid;
  try {
    const userRecord = await admin.auth().createUser({ email: trimmedEmail, password });
    uid = userRecord.uid;
  } catch (err) {
    console.error("createUser error:", err.code, err.message);

    // Yarım kalmış / RTDB'den temizlenmiş Auth kalıntısını otomatik onar.
    // Email kodu zaten doğrulandığı için email sahibi olduğu kanıtlanmış durumda;
    // yeniden create akışına izin veriyoruz (password-reset benzeri güven seviyesi).
    if (err.code === "auth/email-already-exists") {
      try {
        const existing = await admin.auth().getUserByEmail(trimmedEmail);
        const oldUid = existing.uid;

        // RTDB'de tamamlanmış kayıt var mı?
        const uidSnap = await db.ref(`uids/${oldUid}`).once("value");
        if (uidSnap.exists()) {
          // Gerçekten kayıtlı — yeniden kayıt engelle
          throw new functions.https.HttpsError("already-exists", "Bu e-posta zaten kullanılıyor.");
        }

        // Auth'da yetim kayıt — sil ve yeniden yarat
        await admin.auth().deleteUser(oldUid);
        const userRecord = await admin.auth().createUser({ email: trimmedEmail, password });
        uid = userRecord.uid;
      } catch (recoveryErr) {
        if (recoveryErr instanceof functions.https.HttpsError) throw recoveryErr;
        console.error("orphan auth recovery failed:", recoveryErr);
        throw new functions.https.HttpsError("already-exists", "Bu e-posta zaten kullanılıyor.");
      }
    } else if (err.code === "auth/invalid-password") {
      throw new functions.https.HttpsError("invalid-argument", "Şifre Firebase tarafından reddedildi (en az 6 karakter olmalı).");
    } else if (err.code === "auth/invalid-email") {
      throw new functions.https.HttpsError("invalid-argument", "E-posta adresi geçersiz.");
    } else {
      throw new functions.https.HttpsError("internal", `Hesap oluşturulamadı: ${err.message}`);
    }
  }

  // ── Realtime DB'ye yaz (players / leaderboard / uids)
  const now = Date.now();
  try {
    await db.ref().update({
      [`players/${username}`]: {
        uid, email: trimmedEmail, username,
        scans: [], lastScan: null, lastTime: null,
        timestamp: now, totalScore: 0,
      },
      [`leaderboard/${username}`]: { username, totalScore: 0, timestamp: now },
      [`uids/${uid}`]: { username },
    });
  } catch (err) {
    console.error("RTDB write error:", err.message);
    throw new functions.https.HttpsError("internal", `Veritabanı yazımı başarısız: ${err.message}`);
  }

  // ── Temizlik
  await deletePendingVerification(trimmedEmail);
  await clearRateLimit(attemptKey);
  await clearRateLimit(`register_${sanitizeIp(context.rawRequest?.ip)}`);

  // Frontend signInWithEmailAndPassword ile login oluyor; customToken'a ihtiyaç yok
  return { success: true, username };
});

// ─── 3. GİRİŞ (LOGIN) ────────────────────────────────────────────────────────
/**
 * Frontend handleLogin() içindeki Firebase DB çağrılarını (players okuma,
 * loginAttempts yazma, ban kontrolü) backend'e taşır.
 * signInWithEmailAndPassword işlemi hâlâ frontend'de Firebase Client SDK
 * ile yapılır; bu endpoint sadece e-postayı ve ban durumunu döndürür.
 */
exports.loginUser = functions.region(region).https.onCall(async (data, context) => {
  const { username, deviceId } = data;
  const trimmedUser = username?.trim();

  if (!trimmedUser) {
    throw new functions.https.HttpsError("invalid-argument", "Kullanıcı adı boş olamaz.");
  }

  // ── IP + cihaz bazlı rate limit
  const ip    = sanitizeIp(context.rawRequest?.ip);
  const rlKey = `login_${ip}_${deviceId || "nodevice"}`;
  const rl    = await checkRateLimit(rlKey);
  if (rl.blocked) {
    throw new functions.https.HttpsError(
      "resource-exhausted",
      `Çok fazla başarısız giriş. ${rl.remainingSeconds} saniye bekleyin.`
    );
  }

  // ── Kullanıcı varlık ve ban kontrolü
  const playerSnap = await db.ref(`players/${trimmedUser}`).once("value");
  if (!playerSnap.exists()) {
    await recordRateLimitAttempt(rlKey);
    throw new functions.https.HttpsError("not-found", "Kullanıcı adı bulunamadı.");
  }

  const player = playerSnap.val();
  if (player.banned) {
    throw new functions.https.HttpsError(
      "permission-denied",
      "Hesabınız kovan kurallarını ihlal ettiği için engellenmiştir."
    );
  }

  // ── Frontend'in signIn yapabilmesi için e-postayı dön
  return { success: true, email: player.email };
});

/**
 * Başarılı login sonrası frontend buraya bildirir;
 * sunucu rate limit sayacını sıfırlar ve loginAttempts logunu temizler.
 */
exports.onLoginSuccess = functions.region(region).https.onCall(async (data, context) => {
  const { deviceId } = data;
  const ip    = sanitizeIp(context.rawRequest?.ip);
  const rlKey = `login_${ip}_${deviceId || "nodevice"}`;
  await clearRateLimit(rlKey);
  await db.ref(`loginAttempts/${deviceId}`).remove();
  return { success: true };
});

/**
 * Başarısız login (yanlış şifre) sonrası frontend bunu çağırır;
 * sunucu sayacını artırır.
 */
exports.onLoginFailure = functions.region(region).https.onCall(async (data, context) => {
  const { deviceId } = data;
  const ip    = sanitizeIp(context.rawRequest?.ip);
  const rlKey = `login_${ip}_${deviceId || "nodevice"}`;
  const result = await recordRateLimitAttempt(rlKey);

  // Login denemeleri logunu Firebase'e de yaz (admin paneli için)
  const now = Date.now();
  await db.ref(`loginAttempts/${deviceId}`).transaction((current) => {
    const c = current || { count: 0, firstAttempt: now };
    return { count: c.count + 1, firstAttempt: c.firstAttempt, lastAttempt: now };
  });

  return result; // { blocked, remainingSeconds }
});

// ─── 4. ŞİFRE SIFIRLAMA ─────────────────────────────────────────────────────
/**
 * Frontend handleForgotPassword() fonksiyonunu karşılar.
 * Kullanıcı adı/e-posta eşleşmesini DB'de doğrular,
 * ardından Firebase Auth üzerinden reset maili gönderir.
 */
exports.forgotPassword = functions.region(region).https.onCall(async (data, context) => {
  const { username, email } = data;
  const trimmedUser  = username?.trim();
  const trimmedEmail = email?.trim().toLowerCase();

  if (!trimmedUser || !trimmedEmail) {
    throw new functions.https.HttpsError("invalid-argument", "Kullanıcı adı ve e-posta zorunludur.");
  }

  const playerSnap = await db.ref(`players/${trimmedUser}`).once("value");
  if (!playerSnap.exists()) {
    throw new functions.https.HttpsError("not-found", "Böyle bir kullanıcı bulunamadı.");
  }

  const playerEmail = playerSnap.val().email;
  if (playerEmail !== trimmedEmail) {
    throw new functions.https.HttpsError("unauthenticated", "Kayıtlı e-posta adresi eşleşmiyor.");
  }

  // Firebase Auth üzerinden sıfırlama bağlantısı oluştur ve gönder
  const resetLink = await admin.auth().generatePasswordResetLink(playerEmail);

  await sendMail({
    from: `"Kovan 🐝" <${smtpUser}>`,
    to:   playerEmail,
    subject: "Kovan — Şifre Sıfırlama",
    html: `
      <div style="font-family:sans-serif;max-width:400px;margin:auto">
        <h2 style="color:#FFC107">🐝 Şifre Sıfırlama</h2>
        <p>Aşağıdaki bağlantıya tıklayarak şifreni sıfırlayabilirsin:</p>
        <a href="${resetLink}"
           style="display:inline-block;background:#FFC107;color:#111;padding:12px 24px;
                  border-radius:8px;font-weight:700;text-decoration:none;margin:8px 0">
          Şifremi Sıfırla →
        </a>
        <p style="color:#666;font-size:0.85rem">
          Bu isteği sen yapmadıysan bu e-postayı görmezden gelebilirsin.
        </p>
      </div>
    `,
  });

  return { success: true, message: "Şifre sıfırlama bağlantısı e-postanıza gönderildi." };
});

// ─── 5. DESTEK TALEBİ (TICKET) ───────────────────────────────────────────────
/**
 * Frontend handleSubmitTicket() fonksiyonunu karşılar.
 * Rate limiting artık sunucu tarafında (IP bazlı);
 * localStorage'daki `last_ticket_time` kullanılmaz.
 */
exports.submitTicket = functions.region(region).https.onCall(async (data, context) => {
  const { email, subject, message } = data;

  if (!email || !subject || !message) {
    throw new functions.https.HttpsError("invalid-argument", "E-posta, konu ve mesaj zorunludur.");
  }

  // ── IP bazlı rate limit (1 dakika / 1 talep)
  const ip    = sanitizeIp(context.rawRequest?.ip);
  const rlKey = `ticket_${ip}`;
  const rl    = await checkRateLimit(rlKey, 1, 60_000, 60_000);
  if (rl.blocked) {
    throw new functions.https.HttpsError(
      "resource-exhausted",
      `Yeni bir talep göndermek için ${rl.remainingSeconds} saniye bekleyin.`
    );
  }

  const now = Date.now();
  await db.ref("tickets").push({
    email:      email.trim(),
    subject:    subject.trim(),
    message:    message.trim(),
    status:     "Açık",
    timestamp:  now,
    dateString: new Date(now).toLocaleString("tr-TR"),
    ip,
  });

  await recordRateLimitAttempt(rlKey, 1, 60_000, 60_000);

  // ── İsteğe bağlı: admin'e bildirim e-postası
  await sendMail({
    from:    `"Kovan Bot 🐝" <${smtpUser}>`,
    to:      smtpUser, // admin adresi
    subject: `[Kovan Destek] ${subject.trim()}`,
    html:    `<b>Gönderen:</b> ${email}<br><b>Konu:</b> ${subject}<br><hr>${message}`,
  });

  return { success: true, message: "Talebiniz alındı. En kısa sürede incelenecektir." };
});
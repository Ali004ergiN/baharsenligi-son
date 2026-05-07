/**
 * Firebase Cloud Functions — welcomeApi.js
 * Welcome.jsx dosyasındaki frontend fonksiyonları için backend servisleri.
 */

const functions = require("firebase-functions");
const admin = require("firebase-admin");
const nodemailer = require("nodemailer");

if (admin.apps.length === 0) {
  admin.initializeApp();
}
const db = admin.database();

// --- E-posta Gönderici Ayarları ---
// Bu ayarların firebase functions:config:set mail.user="..." mail.pass="..." ile yapıldığı varsayılır.
const mailConfig = functions.config().mail || { user: "test@gmail.com", pass: "password" };
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: mailConfig.user, pass: mailConfig.pass },
});

// --- Bellek İçi Doğrulama Deposu ---
// Not: Production ortamında Redis veya Firestore önerilir.
const pendingVerifications = new Map();

// --- Yardımcı Fonksiyonlar ---
const EMAIL_REGEX = /^c(19|20|21|22|23|24|25)\d{5}@student\.cankaya\.edu\.tr$/i;

function isValidStudentEmail(email) {
  return EMAIL_REGEX.test(email);
}

function hasRepeatingDigits(email) {
  const numberPart = email.split("@")[0].slice(1);
  return /(.)\1{4,}/.test(numberPart);
}

/**
 * Sunucu tarafı Rate Limit kontrolü (Realtime DB kullanarak)
 */
async function checkRateLimit(key, maxAttempts = 3, windowMs = 60000, blockMs = 60000) {
  const ref = db.ref(`rateLimits/${key}`);
  const snap = await ref.once("value");
  const data = snap.val() || { attempts: 0, firstAttempt: Date.now(), blockedUntil: 0 };
  const now = Date.now();

  if (data.blockedUntil && now < data.blockedUntil) {
    return { blocked: true, remainingSeconds: Math.ceil((data.blockedUntil - now) / 1000) };
  }
  return { blocked: false, remainingSeconds: 0 };
}

async function recordRateLimitAttempt(key, maxAttempts = 3, windowMs = 60000, blockMs = 60000) {
  const ref = db.ref(`rateLimits/${key}`);
  const snap = await ref.once("value");
  const now = Date.now();
  const data = snap.val() || { attempts: 0, firstAttempt: now, blockedUntil: 0 };

  let { attempts, firstAttempt } = data;
  if (now - firstAttempt > windowMs) {
    attempts = 0;
    firstAttempt = now;
  }

  attempts += 1;
  const blockedUntil = attempts >= maxAttempts ? now + blockMs : 0;
  await ref.set({ attempts, firstAttempt, blockedUntil });
  return { blocked: blockedUntil > 0, remainingSeconds: blockedUntil > 0 ? Math.ceil(blockMs / 1000) : 0 };
}

// --- 1. Kullanıcı Kayıt Başlatma (registerUser) ---
exports.registerUser = functions.https.onCall(async (data, context) => {
  const { email, username, password } = data;

  if (!email || !username || !password) {
    throw new functions.https.HttpsError("invalid-argument", "Tüm alanlar zorunludur.");
  }

  const trimmedEmail = email.trim().toLowerCase();
  const trimmedUsername = username.trim();

  // Format Kontrolleri
  if (!isValidStudentEmail(trimmedEmail)) {
    throw new functions.https.HttpsError("invalid-argument", "Geçerli bir öğrenci e-postası giriniz.");
  }
  if (hasRepeatingDigits(trimmedEmail)) {
    throw new functions.https.HttpsError("invalid-argument", "Geçersiz e-posta adresi.");
  }

  // Rate Limit Kontrolü
  const ip = context.rawRequest?.ip || "unknown";
  const rlKey = `register_${ip}`;
  const rl = await checkRateLimit(rlKey);
  if (rl.blocked) {
    throw new functions.https.HttpsError("resource-exhausted", `Çok fazla deneme. ${rl.remainingSeconds} sn bekleyin.`);
  }

  // Kullanıcı ve Ban Kontrolü
  const playerSnap = await db.ref(`players/${trimmedUsername}`).once("value");
  if (playerSnap.exists()) {
    await recordRateLimitAttempt(rlKey);
    throw new functions.https.HttpsError("already-exists", "Bu kullanıcı adı kullanılıyor.");
  }

  // Doğrulama Kodu Üretimi
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  pendingVerifications.set(trimmedEmail, {
    code,
    username: trimmedUsername,
    password: password.trim(),
    expiresAt: Date.now() + 10 * 60 * 1000,
  });

  // E-posta Gönderimi
  await transporter.sendMail({
    from: `"Kovan 🐝" <${mailConfig.user}>`,
    to: trimmedEmail,
    subject: "Kovan — E-posta Doğrulama Kodunuz",
    html: `<div style="font-family:sans-serif;text-align:center;">
            <h2>🐝 Kovan'a Hoş Geldin!</h2>
            <p>Kodunuz:</p>
            <h1 style="background:#FFC107; padding:10px;">${code}</h1>
           </div>`,
  });

  return { success: true, message: "Kod gönderildi." };
});

// --- 2. Kod Doğrulama ve Hesap Oluşturma (verifyAndCreateUser) ---
exports.verifyAndCreateUser = functions.https.onCall(async (data, context) => {
  const { email, code } = data;
  const trimmedEmail = email?.trim().toLowerCase();
  const pending = pendingVerifications.get(trimmedEmail);

  if (!pending || code !== pending.code) {
    throw new functions.https.HttpsError("unauthenticated", "Hatalı veya süresi dolmuş kod.");
  }

  // Firebase Auth Kullanıcısı Oluşturma
  const userRecord = await admin.auth().createUser({
    email: trimmedEmail,
    password: pending.password,
  });

  // DB Kayıtlarını Oluşturma (players, leaderboard, uids)[cite: 2]
  const now = Date.now();
  const updates = {};
  updates[`players/${pending.username}`] = {
    uid: userRecord.uid,
    email: trimmedEmail,
    username: pending.username,
    totalScore: 0,
    timestamp: now
  };
  updates[`leaderboard/${pending.username}`] = { username: pending.username, totalScore: 0, timestamp: now };
  updates[`uids/${userRecord.uid}`] = { username: pending.username };

  await db.ref().update(updates);
  pendingVerifications.delete(trimmedEmail);

  return { success: true, username: pending.username };
});

// --- 3. Destek Talebi (submitTicket) ---
exports.submitTicket = functions.https.onCall(async (data, context) => {
  const { email, subject, message } = data;
  const ip = context.rawRequest?.ip || "unknown";

  // IP Bazlı Rate Limit[cite: 1]
  const rlKey = `ticket_${ip}`;
  const rl = await checkRateLimit(rlKey, 1, 60000, 60000);
  if (rl.blocked) {
    throw new functions.https.HttpsError("resource-exhausted", "Dakikada sadece bir talep gönderebilirsiniz.");
  }

  await db.ref("tickets").push({
    email,
    subject,
    message,
    status: "Açık",
    ip,
    timestamp: Date.now(),
  });

  await recordRateLimitAttempt(rlKey, 1, 60000, 60000);
  return { success: true };
});
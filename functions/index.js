const admin = require("firebase-admin");

// Initialize Firebase Admin once
if (!admin.apps.length) {
  admin.initializeApp();
}

/**
 * Bu dosya tüm Cloud Function modüllerini tek bir çatı altında toplar ve dışa aktarır.
 * Firebase CLI bu dosyayı baz alarak tüm fonksiyonları deploy eder.
 */

// 1. Scanner Modülü
const scanner = require("./scanner");
exports.processScan = scanner.processScan;
exports.expireQuest = scanner.expireQuest;
exports.scheduledQuestExpiry = scanner.scheduledQuestExpiry;
exports.onPlayerBanned = scanner.onPlayerBanned;

// 2. Welcome / Auth Modülü
const welcome = require("./welcome");
exports.registerUser = welcome.registerUser;
exports.verifyAndCreateUser = welcome.verifyAndCreateUser;
exports.loginUser = welcome.loginUser;
exports.onLoginSuccess = welcome.onLoginSuccess;
exports.onLoginFailure = welcome.onLoginFailure;
exports.forgotPassword = welcome.forgotPassword;
exports.submitTicket = welcome.submitTicket;

// 3. Leaderboard Modülü
const leaderboard = require("./leaderboard.functions");
exports.getLeaderboard = leaderboard.getLeaderboard;
exports.verifySession = leaderboard.verifySession;

// 4. Profile / Map modülleri kaldırıldı.
// - profileBackend.handleQRScan: processScan ile çakışan eski versiyon, root-level
//   RTDB transaction içeriyordu (her tarama tüm DB'yi indirip yazıyor — maliyet faciası).
// - mapBackend: sadece utility'ler tanımlamış, dışa açılan endpoint yok.

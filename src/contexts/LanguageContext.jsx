// src/contexts/LanguageContext.jsx
import React, { createContext, useState, useContext, useEffect } from 'react';

const translations = {
  tr: {
    // Welcome Sayfası
    brandTitle: "Çankaya",
    brandSpan: "Logo Avı",
    subtitle: "Bahar Şenliği 2026",
    installApp: "Uygulamayı Telefona Kur",
    joinGame: "Oyuna Katıl",
    login: "Giriş Yap",
    cancel: "Vazgeç",
    register: "Kayıt Ol",
    connecting: "Bağlanıyor...",
    loggingIn: "Giriş Yapılıyor...",
    emailPlaceholder: "Öğrenci Maili (c...)",
    usernamePlaceholder: "Kullanıcı Adı",
    passwordPlaceholder: "Şifre (en az 6 karakter)",
    passwordLoginPlaceholder: "Şifre",
    forgotPassword: "Şifremi Unuttum",
    forgotPasswordDesc: "Şifreni sıfırlamak için kullanıcı adını ve okul mailini doğrula. Sana bir sıfırlama bağlantısı göndereceğiz.",
    sendReset: "Şifremi Sıfırla",
    sending: "Gönderiliyor...",
    goBack: "Geri Dön",
    ticketBtn: "TICKET",
    ticketDesc: "Karşılaştığın sorunu bize bildir.",
    ticketSubject: "Konu (Örn: Şifremi unuttum)",
    ticketMessage: "Mesajınızı detaylıca yazın...",
    sendTicket: "Talebi Gönder",
    
    // Scanner Sayfası
    scannerTitle: "Logo Radarı",
    collectedLogos: "Toplanan Logolar",
    openCamera: "KAMERAYI AÇ",
    stopCamera: "DURDUR",
    manualCodePlaceholder: "Manuel kod gir...",
    send: "GÖNDER",
    newlyAdded: "YENİ EKLENDİ",
    hiveRecord: "KOVAN KAYDI",
    viewLeaderboard: "SIRALAMAYI GÖR",
    
    // Leaderboard Sayfası
    hiveLeaderboard: "Kovan",
    hiveLeaderboardSpan: "Sıralaması",
    mostLogos: "En çok logo toplayan Arılar",
    loadingData: "Veriler Yükleniyor...",
    noBees: "Henüz uçuşa geçen arı yok.",
    you: "(Sen)",
    yourRank: "Sıralaman:",
    points: "Puan",
    returnToRadar: "Radara Dön",

    // Profile Sayfası
    profileTitle: "Arı Profili",
    loadingProfile: "Profil Yükleniyor...",
    memberSinceLabel: "Bahar Şenliği 2026 Üyesi",
    totalScoreLabel: "Toplam Puan",
    rankLabel: "Sıralama",
    beesUnit: "Arı",
    collectedLogosShort: "Logolar",
    streakBest: "Streak",
    best: "Rekor:",
    performanceDetails: "Performans Detayları",
    completedQuestsLabel: "Tamamlanan Görev",
    avgPointsLabel: "Ort. Puan / Tarama",
    mostActiveHourLabel: "En Aktif Saat",
    firstScanLabel: "İlk Tarama",
    lastScanLabel: "Son Tarama",
    gameDurationLabel: "Oyun Süresi",
    logoCollectionLabel: "Logo Koleksiyonu",
    collected: "Toplandı",
    missing: "Eksik",
    questHistoryLabel: "Görev Geçmişi",
    completedTag: "Tamamlandı",
    inProgressTag: "Beklemede",
    recentActivityLabel: "Son Aktiviteler",
    logoutLabel: "Çıkış Yap",
    noStatsYet: "Henüz veri yok. İlk tarmanı yap!"
  },
  en: {
    // Welcome Sayfası
    brandTitle: "Cankaya",
    brandSpan: "Logo Avı",
    subtitle: "Spring Fest 2026",
    installApp: "Install App on Phone",
    joinGame: "Join Game",
    login: "Login",
    cancel: "Cancel",
    register: "Sign Up",
    connecting: "Connecting...",
    loggingIn: "Logging in...",
    emailPlaceholder: "Student Email (c...)",
    usernamePlaceholder: "Username",
    passwordPlaceholder: "Password (min 6 chars)",
    passwordLoginPlaceholder: "Password",
    forgotPassword: "Forgot Password",
    forgotPasswordDesc: "Verify your username and school email to reset your password. We will send you a reset link.",
    sendReset: "Reset Password",
    sending: "Sending...",
    goBack: "Go Back",
    ticketBtn: "TICKET",
    ticketDesc: "Report an issue you are facing.",
    ticketSubject: "Subject (e.g. Forgot password)",
    ticketMessage: "Write your message in detail...",
    sendTicket: "Submit Ticket",
    
    // Scanner Sayfası
    scannerTitle: "Logo Radar",
    collectedLogos: "Collected Logos",
    openCamera: "OPEN CAMERA",
    stopCamera: "STOP",
    manualCodePlaceholder: "Enter manual code...",
    send: "SEND",
    newlyAdded: "NEWLY ADDED",
    hiveRecord: "HIVE RECORD",
    viewLeaderboard: "VIEW LEADERBOARD",
    
    // Leaderboard Sayfası
    hiveLeaderboard: "Hive",
    hiveLeaderboardSpan: "Leaderboard",
    mostLogos: "Bees with the most logos",
    loadingData: "Loading data...",
    noBees: "No bees have taken flight yet.",
    you: "(You)",
    yourRank: "Your Rank:",
    points: "Points",
    returnToRadar: "Return to Radar",

    // Profile Page
    profileTitle: "Bee Profile",
    loadingProfile: "Loading profile...",
    memberSinceLabel: "Spring Fest 2026 Member",
    totalScoreLabel: "Total Score",
    rankLabel: "Rank",
    beesUnit: "Bees",
    collectedLogosShort: "Logos",
    streakBest: "Streak",
    best: "Best:",
    performanceDetails: "Performance Details",
    completedQuestsLabel: "Completed Quests",
    avgPointsLabel: "Avg. Pts / Scan",
    mostActiveHourLabel: "Most Active Hour",
    firstScanLabel: "First Scan",
    lastScanLabel: "Last Scan",
    gameDurationLabel: "Play Time",
    logoCollectionLabel: "Logo Collection",
    collected: "Collected",
    missing: "Missing",
    questHistoryLabel: "Quest History",
    completedTag: "Completed",
    inProgressTag: "In Progress",
    recentActivityLabel: "Recent Activity",
    logoutLabel: "Logout",
    noStatsYet: "No data yet. Make your first scan!"
  }
};

const LanguageContext = createContext();

export const useLanguage = () => useContext(LanguageContext);

export const LanguageProvider = ({ children }) => {
  const [language, setLanguage] = useState(localStorage.getItem('appLanguage') || 'tr');

  useEffect(() => {
    localStorage.setItem('appLanguage', language);
  }, [language]);

  const t = (key) => {
    return translations[language][key] || key; 
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};
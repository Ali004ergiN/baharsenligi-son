// src/pages/Scanner.jsx
import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { ref, get, onValue, query, limitToLast } from 'firebase/database';
import { db, auth } from '../services/firebase';
import { getIdToken } from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import confetti from 'canvas-confetti';

// ── Cloud Function URL'leri ──────────────────────────────────────────────────
// Bölge: europe-west1  |  Proje ID'nizi buraya yazın.
const FUNCTIONS_BASE = 'https://europe-west1-chain-baed8.cloudfunctions.net';
const PROCESS_SCAN_URL = `${FUNCTIONS_BASE}/processScan`;
const EXPIRE_QUEST_URL = `${FUNCTIONS_BASE}/expireQuest`;

// ── Yardımcı: ID Token al ───────────────────────────────────────────────────
async function getAuthHeader() {
  const user = auth.currentUser;
  if (!user) return {};
  const token = await getIdToken(user);
  return { Authorization: `Bearer ${token}` };
}

// GPS konum doğrulaması devre dışı — kullanıcıdan konum izni istenmiyor.
// Kod taraması sadece ID token + QR doğruluğu üzerinden yapılır.

// ─────────────────────────────────────────────────────────────────────────────
// ALT BİLEŞENLER
// ─────────────────────────────────────────────────────────────────────────────

const CountUp = ({ end, duration = 1000 }) => {
  const [count, setCount] = React.useState(0);

  React.useEffect(() => {
    if (end === 0) { setCount(0); return; }

    let startTimestamp = null;
    let requestRef;

    const step = (timestamp) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const progress = Math.min((timestamp - startTimestamp) / duration, 1);
      setCount(Math.floor(progress * end));
      if (progress < 1) {
        requestRef = window.requestAnimationFrame(step);
      }
    };

    requestRef = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(requestRef);
  }, [end, duration]);

  return <>{count}</>;
};

// ── QuestCountdown: süre dolunca expireQuest Cloud Function'ını çağır ────────
const QuestCountdown = ({ expiresAt, questId, onExpiry, language }) => {
  const [timeLeft, setTimeLeft] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);
  const expiredCalledRef = useRef(false);

  useEffect(() => {
    const calculateTime = () => {
      const difference = expiresAt - Date.now();
      if (difference <= 0) {
        if (expiredCalledRef.current) return false; // tek çağrı garantisi
        expiredCalledRef.current = true;
        setTimeLeft(language === 'tr' ? 'SÜRE DOLDU' : 'TIME IS UP');
        setIsUrgent(true);

        // Backend expireQuest CF'ini çağır — RTDB rules client write'a izin vermez
        getAuthHeader()
          .then((headers) =>
            fetch(EXPIRE_QUEST_URL, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...headers },
              body: JSON.stringify({ questId }),
            })
          )
          .then(() => {
            if (onExpiry) onExpiry();
          })
          .catch((err) => console.error('Quest kapatılamadı:', err));

        return false;
      }

      setIsUrgent(difference < 300000);

      const hours = Math.floor((difference / (1000 * 60 * 60)) % 24);
      const minutes = Math.floor((difference / 1000 / 60) % 60);
      const seconds = Math.floor((difference / 1000) % 60);

      const parts = [];
      if (hours > 0) parts.push(String(hours).padStart(2, '0'));
      parts.push(String(minutes).padStart(2, '0'));
      parts.push(String(seconds).padStart(2, '0'));

      setTimeLeft(parts.join(':'));
      return true;
    };

    calculateTime();
    const timer = setInterval(() => {
      const active = calculateTime();
      if (!active) clearInterval(timer);
    }, 1000);

    return () => clearInterval(timer);
  }, [expiresAt, questId, language]);

  return (
    <span style={{
      fontSize: '0.75rem',
      color: isUrgent ? '#ff4b2b' : '#ffffff',
      fontWeight: 'bold',
      marginTop: '2px',
      display: 'flex',
      alignItems: 'center',
      gap: '4px',
      textShadow: isUrgent ? '0 0 5px rgba(255, 75, 43, 0.5)' : 'none'
    }}>
      <span style={{ fontSize: '0.9rem' }}>⏱️</span> {timeLeft}
    </span>
  );
};

const QuestProgressBar = ({ collected, required, language, label, showLabel = true }) => {
  const [width, setWidth] = useState(0);
  const percentage = Math.min((collected / required) * 100, 100);

  useEffect(() => {
    const timer = setTimeout(() => {
      setWidth(percentage);
    }, 100);
    return () => clearTimeout(timer);
  }, [percentage]);

  return (
    <div style={{ width: '100%', marginTop: '10px' }}>
      {showLabel && (
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.9rem', fontWeight: '900', color: 'white' }}>
          <span style={{ color: '#d48dff' }}>{label || (language === 'tr' ? 'İLERLEME' : 'PROGRESS')}</span>
          <span style={{ color: 'white' }}>{collected} / {required}</span>
        </div>
      )}
      <div style={{
        width: '100%',
        height: '16px',
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        borderRadius: '10px',
        overflow: 'hidden',
        boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.3)',
        border: '1px solid rgba(255,255,255,0.05)'
      }}>
        <div style={{
          width: `${width}%`,
          height: '100%',
          background: 'linear-gradient(90deg, #6a11cb 0%, #c471ed 100%)',
          borderRadius: '10px',
          transition: 'width 1.5s cubic-bezier(0.4, 0, 0.2, 1)',
          position: 'relative',
          overflow: 'hidden',
          boxShadow: '0 0 15px rgba(196, 113, 237, 0.5)'
        }}>
          <div style={{
            position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
            background: 'linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.4), transparent)',
            animation: 'shimmerSlide 2s infinite'
          }}></div>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// ANA BİLEŞEN
// ─────────────────────────────────────────────────────────────────────────────

function Scanner() {
  const { language, t } = useLanguage();

  const currentPlayerName = (localStorage.getItem('currentPlayer') || '').trim();
  const avatarLetter = (Array.from(currentPlayerName)[0] || '?').toUpperCase();

  const [message, setMessage] = useState('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [scannedLogos, setScannedLogos] = useState([]);
  const [scanHistory, setScanHistory] = useState([]);

  const [claimedQuests, setClaimedQuests] = useState([]);
  const [questProgressState, setQuestProgressState] = useState({});

  const [showModal, setShowModal] = useState(false);
  const [modalData, setModalData] = useState({ point: 0, streak: 0, questCompleted: false, multiplier: 1, icon: '🚀' });

  const [showQuestModal, setShowQuestModal] = useState(false);
  const [completedQuestData, setCompletedQuestData] = useState({ title: '', icon: '' });

  const [showQuestEndedModal, setShowQuestEndedModal] = useState(false);
  const [questEndedData, setQuestEndedData] = useState({ title: '', icon: '', collected: 0, required: 0 });

  const [showAllQuests, setShowAllQuests] = useState(false);
  const [quests, setQuests] = useState([]);
  const [totalLogos, setTotalLogos] = useState(10);
  const navigate = useNavigate();
  const html5QrCodeRef = useRef(null);
  const lastScannedRef = useRef(null);
  const [globalHint, setGlobalHint] = useState('');

  // Leaderboard Rate Limit Kontrolü
  const [lbBlocked, setLbBlocked] = useState(false);
  const checkLeaderboardLimit = () => {
    const now = Date.now();
    const raw = localStorage.getItem('rl_leaderboard_access');
    const data = raw ? JSON.parse(raw) : { attempts: 0, firstAttempt: now, blockedUntil: 0 };

    if (data.blockedUntil && now < data.blockedUntil) {
      setLbBlocked(true);
      return false;
    }
    setLbBlocked(false);
    return true;
  };

  // Navigasyon Rate Limit Kontrolü (Profile ve Map için)
  const [navBlocked, setNavBlocked] = useState(false);
  const checkNavigationLimit = () => {
    const now = Date.now();
    const raw = localStorage.getItem('rl_nav_limit');
    const data = raw ? JSON.parse(raw) : { attempts: 0, firstAttempt: now, blockedUntil: 0 };

    if (data.blockedUntil && now < data.blockedUntil) {
      setNavBlocked(true);
      const remaining = Math.ceil((data.blockedUntil - now) / 1000);
      alert(language === 'tr' ? `Çok fazla geçiş yaptınız! ${remaining} saniye bekleyin.` : `Too many transitions! Wait ${remaining} seconds.`);
      return false;
    }

    let newAttempts = data.attempts + 1;
    let firstAttempt = data.firstAttempt;

    if (now - data.firstAttempt > 60000) {
      newAttempts = 1;
      firstAttempt = now;
    }

    let blockedUntil = 0;
    if (newAttempts >= 5) {
      blockedUntil = now + 60000;
      setNavBlocked(true);
    }

    localStorage.setItem('rl_nav_limit', JSON.stringify({ attempts: newAttempts, firstAttempt, blockedUntil }));
    return true;
  };

  useEffect(() => {
    const checkNavStatus = () => {
      const now = Date.now();
      const raw = localStorage.getItem('rl_nav_limit');
      if (raw) {
        const data = JSON.parse(raw);
        if (data.blockedUntil && now < data.blockedUntil) setNavBlocked(true);
        else setNavBlocked(false);
      }
    };
    checkNavStatus();
    const interval = setInterval(checkNavStatus, 3000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    checkLeaderboardLimit();
    const interval = setInterval(checkLeaderboardLimit, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const currentPlayer = localStorage.getItem('currentPlayer');
    if (!currentPlayer) navigate('/');
  }, [navigate]);

  // ── Firebase okuma / dinleme ───────────────────────────────────────────────
  useEffect(() => {
    const currentPlayer = localStorage.getItem('currentPlayer');
    if (currentPlayer) {
      get(ref(db, `players/${currentPlayer}/scans`)).then((snap) => {
        if (snap.exists()) setScannedLogos(snap.val());
      });

      const historyQuery = query(ref(db, `players/${currentPlayer}/scanDetails`), limitToLast(5));
      get(historyQuery).then((snap) => {
        if (snap.exists()) {
          const details = Object.values(snap.val()).reverse();
          setScanHistory(details);
        } else {
          get(ref(db, `players/${currentPlayer}/scans`)).then(sSnap => {
            if (sSnap.exists()) {
              const scans = sSnap.val();
              setScanHistory([...scans].map(code => ({ code, time: '--:--' })).reverse().slice(0, 5));
            }
          });
        }
      });

      const questsRef = ref(db, 'quests');
      get(questsRef).then((snapshot) => {
        const data = snapshot.val();
        if (data) {
          const loadedQuests = Object.keys(data).map(key => ({ id: key, ...data[key] }));
          setQuests(loadedQuests);
        }
      });

      // Ban dinleyici
      const banRef = ref(db, `players/${currentPlayer}/banned`);
      const unsubscribeBan = onValue(banRef, (snap) => {
        if (snap.val() === true) {
          localStorage.setItem('isDeviceBanned', 'true');
          localStorage.removeItem('currentPlayer');
          alert(language === 'tr' ? "Kuralları ihlal ettiğiniz için anında uzaklaştırıldınız! 🚫" : "You have been instantly banned! 🚫");
          navigate('/');
        }
      });

      // Quest progress dinleyici
      const qpRef = ref(db, `players/${currentPlayer}/questProgress`);
      const unsubscribeQP = onValue(qpRef, (snap) => {
        if (snap.exists()) setQuestProgressState(snap.val());
        else setQuestProgressState({});
      });

      const cqRef = ref(db, `players/${currentPlayer}/claimedQuests`);
      const unsubscribeCQ = onValue(cqRef, (snap) => {
        if (snap.exists()) setClaimedQuests(snap.val());
        else setClaimedQuests([]);
      });

      // Son tarama dinleyici
      const lastScanRef = ref(db, `players/${currentPlayer}/lastScan`);
      let isInitialLastScan = true;
      const unsubscribeLastScan = onValue(lastScanRef, (snap) => {
        if (isInitialLastScan) { isInitialLastScan = false; return; }

        const newCode = snap.val();
        if (newCode) {
          const lastDetailQuery = query(ref(db, `players/${currentPlayer}/scanDetails`), limitToLast(1));
          get(lastDetailQuery).then(s => {
            if (s.exists()) {
              const details = s.val();
              const lastItem = Object.values(details)[0];
              setScanHistory(prev => {
                if (prev.length > 0 && prev[0].ts === lastItem.ts) return prev;
                const newHistory = [lastItem, ...prev];
                return newHistory.slice(0, 5);
              });
              setScannedLogos(prev => prev.includes(newCode) ? prev : [...prev, newCode]);
            }
          });
        }
      });

      const validCodesRef = ref(db, 'validCodes');
      const unsubscribeValidCodes = onValue(validCodesRef, (snapshot) => {
        if (snapshot.exists()) setTotalLogos(Object.keys(snapshot.val()).length);
        else setTotalLogos(0);
      });

      const hintRef = ref(db, 'systemSettings/globalHint');
      const unsubscribeHint = onValue(hintRef, snap => {
        if (snap.exists()) setGlobalHint(snap.val().message);
        else setGlobalHint('');
      });

      return () => {
        unsubscribeBan();
        unsubscribeLastScan();
        unsubscribeQP();
        unsubscribeCQ();
        unsubscribeValidCodes();
        unsubscribeHint();
      };
    }
  }, [navigate, language]);

  useEffect(() => {
    return () => {
      if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
        html5QrCodeRef.current.stop().then(() => {
          html5QrCodeRef.current.clear();
        }).catch(err => console.error(err));
      }
    };
  }, []);

  // Kamera başlatma — isCameraActive true olduğunda QR scanner'ı kur,
  // false olduğunda mevcut bir tarayıcı varsa temiz şekilde durdur.
  useEffect(() => {
    if (!isCameraActive) return;

    let cancelled = false;
    const startScanner = async () => {
      try {
        setMessage(language === 'tr' ? 'Kamera hazırlanıyor...' : 'Preparing camera...');
        const html5QrCode = new Html5Qrcode('reader');
        html5QrCodeRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: (vw, vh) => {
              const size = Math.floor(Math.min(vw, vh) * 0.75);
              return { width: size, height: size };
            },
          },
          (decodedText) => {
            const text = decodedText.trim();
            if (lastScannedRef.current !== text) {
              lastScannedRef.current = text;
              processCode(text, false);
              setTimeout(() => { lastScannedRef.current = null; }, 3000);
            }
          },
          () => { /* her decode hatasında loglamayalım, gürültülü olur */ },
        );

        if (cancelled) {
          // Component bu arada kapatıldıysa hemen durdur
          await html5QrCode.stop().catch(() => {});
          await html5QrCode.clear().catch(() => {});
          return;
        }
        setMessage('');
      } catch (err) {
        console.error('Camera start failed:', err);
        const msg = err?.message || String(err);
        const isPermission = /permission|denied|notallowed/i.test(msg);
        setMessage(
          isPermission
            ? (language === 'tr'
                ? 'Kamera izni verilmedi. Tarayıcı ayarlarından izin verip sayfayı yenile.'
                : 'Camera permission denied. Allow it in browser settings and reload.')
            : (language === 'tr'
                ? 'Kamera başlatılamadı: ' + msg
                : 'Could not start camera: ' + msg)
        );
        setIsCameraActive(false);
      }
    };

    startScanner();

    return () => {
      cancelled = true;
    };
    // processCode'u dependency'e koymuyoruz; useCallback'le sarmamış halde her
    // render'da yeni referans olur ve kamera sürekli reset olur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCameraActive, language]);

  // ── processCode ──────────────────────────────────────────────────────────
  const processCode = async (cleanCode, isManual = false) => {
    const currentPlayer = localStorage.getItem('currentPlayer');
    if (!currentPlayer) return;

    setMessage(language === 'tr' ? '⏳ İşleniyor...' : '⏳ Processing...');

    try {
      const headers = await getAuthHeader();

      const response = await fetch(PROCESS_SCAN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          code: cleanCode,
          isManual,
        }),
      });

      const data = await response.json();

      if (!data.success) {
        switch (data.error) {
          case 'banned':
            localStorage.setItem('isDeviceBanned', 'true');
            localStorage.removeItem('currentPlayer');
            alert(language === 'tr' ? 'Kuralları ihlal ettiğiniz için anında uzaklaştırıldınız! 🚫' : 'You have been instantly banned! 🚫');
            navigate('/');
            return;
          case 'rate_limited':
            setMessage(language === 'tr' ? data.message || 'Çok hızlı! Biraz bekle.' : 'Too fast! Wait a moment.');
            return;
          case 'invalid_code':
          case 'no_valid_codes':
            setMessage(language === 'tr' ? (isManual ? 'Geçersiz kod! 🚫' : 'Bu petek boş! Geçersiz kod.') : 'Invalid code! 🚫');
            return;
          case 'code_disabled':
            setMessage(language === 'tr' ? 'Bu QR geçici olarak kapatıldı! 🚧' : 'This QR is temporarily disabled! 🚧');
            return;
          case 'location_required':
            setMessage(language === 'tr' ? '📍 Bu kod için konum izni gerekli. Lütfen konuma izin ver.' : '📍 Location permission required for this code.');
            return;
          case 'too_far':
            setMessage(language === 'tr' ? (data.message || '🚫 Hedeften çok uzaktasın!') : (data.message || '🚫 You are too far from the target!'));
            return;
          case 'already_scanned':
            if (scannedLogos.length >= totalLogos) {
              setMessage(language === 'tr' ? 'Tüm logoları topladın! 🎉' : 'All collected! 🎉');
            } else {
              setMessage(language === 'tr' ? 'Bu logoyu zaten topladın! ✅' : 'Already collected! ✅');
            }
            return;
          case 'no_token':
          case 'invalid_token':
            setMessage(language === 'tr' ? 'Oturum süresi doldu. Lütfen tekrar giriş yapın.' : 'Session expired. Please log in again.');
            navigate('/');
            return;
          default:
            setMessage(data.message || (language === 'tr' ? 'Bir hata oluştu.' : 'An error occurred.'));
            return;
        }
      }

      const {
        point: totalEarnedPoints,
        streak: newStreak,
        multiplier: appliedMultiplier,
        questCompleted,
        newlyClaimed,
        questIcon,
      } = data;

      if (questCompleted && newlyClaimed && newlyClaimed.length > 0) {
        const lastQuestId = newlyClaimed[newlyClaimed.length - 1];
        const completedQuest = quests.find(q => q.id === lastQuestId);
        if (completedQuest) {
          setCompletedQuestData({
            title: completedQuest.title || completedQuest.name || (language === 'tr' ? 'Bilinmeyen Görev' : 'Unknown Quest'),
            icon: completedQuest.icon || '🏆',
          });
        }
      }

      if (isCameraActive) stopCamera();

      setModalData({
        point: totalEarnedPoints,
        streak: newStreak,
        questCompleted: questCompleted || false,
        multiplier: appliedMultiplier,
        icon: questIcon || '🚀',
        scannedCode: cleanCode,
      });
      setShowModal(true);
      setMessage('');

    } catch (error) {
      console.error('processCode fetch error:', error);
      setMessage(language === 'tr' ? 'Sunucuya bağlanılamadı. İnternet bağlantını kontrol et.' : 'Could not reach server. Check your connection.');
    }
  };

  const handleQuestExpiry = (quest) => {
    if (!quest) return;
    const isCompleted = claimedQuests.includes(quest.id);

    let requiredCodes = [];
    if (Array.isArray(quest.codes)) requiredCodes = quest.codes;
    else if (quest.codes && typeof quest.codes === 'object') requiredCodes = Object.keys(quest.codes);
    else if (typeof quest.codes === 'string') requiredCodes = quest.codes.split(',').map(c => c.trim()).filter(Boolean);

    const upperRequiredCodes = requiredCodes.map(c => c.toUpperCase());
    const requiredCount = upperRequiredCodes.length > 0 ? upperRequiredCodes.length : (quest.required || 1);

    const progressObj = questProgressState[quest.id] || { count: 0, collectedCodes: [] };
    const collectedCount = upperRequiredCodes.length > 0
      ? (progressObj.collectedCodes || []).length
      : (progressObj.count || 0);

    setQuestEndedData({
      title: quest.title || quest.name || (language === 'tr' ? 'Bilinmeyen Görev' : 'Unknown Quest'),
      icon: quest.icon || '⏰',
      collected: isCompleted ? requiredCount : collectedCount,
      required: requiredCount,
    });
    setShowQuestEndedModal(true);
  };

  const startCamera = () => setIsCameraActive(true);
  const stopCamera = () => {
    const showClosedToast = () => {
      setMessage(language === 'tr' ? "Kamera kapatıldı." : "Camera closed.");
      // Mesajı 2 saniye sonra otomatik temizle
      setTimeout(() => {
        setMessage((current) => {
          const closedTr = "Kamera kapatıldı.";
          const closedEn = "Camera closed.";
          return current === closedTr || current === closedEn ? '' : current;
        });
      }, 2000);
    };

    if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
      html5QrCodeRef.current.stop().then(() => {
        html5QrCodeRef.current.clear();
        setIsCameraActive(false);
        showClosedToast();
      }).catch(err => console.error(err));
    } else {
      setIsCameraActive(false);
    }
  };

  useEffect(() => {
    if (showModal) {
      const colors = ['#FFC107', '#c471ed', '#ffffff'];
      confetti({ particleCount: 150, spread: 70, origin: { y: 0.6 }, colors, zIndex: 10000 });
      setTimeout(() => {
        confetti({ particleCount: 50, angle: 60, spread: 55, origin: { x: 0 }, colors, zIndex: 10000 });
        confetti({ particleCount: 50, angle: 120, spread: 55, origin: { x: 1 }, colors, zIndex: 10000 });
      }, 250);
    }
  }, [showModal]);

  return (
    <div className="mobile-app-container">
      <style>{`
        @keyframes shimmerSlide {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
        .shimmer-effect {
          position: absolute; top: 0; left: 0; width: 100%; height: 100%;
          background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.6), transparent);
          animation: shimmerSlide 1.5s infinite;
        }
        @keyframes pulseGlow {
          0% { transform: scale(1); box-shadow: 0 0 5px rgba(255, 193, 7, 0.2); }
          50% { transform: scale(1.05); box-shadow: 0 0 20px rgba(255, 193, 7, 0.6); }
          100% { transform: scale(1); box-shadow: 0 0 5px rgba(255, 193, 7, 0.2); }
        }
      `}</style>

      {/* TEBRİKLER MODALI */}
      {showModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100dvh',
          backgroundColor: 'rgba(18, 18, 18, 0.98)', zIndex: 9999,
          display: 'flex', flexDirection: 'column', justifyContent: 'center',
          alignItems: 'center', padding: '20px', overflowY: 'auto', boxSizing: 'border-box'
        }}>
          <div style={{ fontSize: 'clamp(3.5rem, 15vw, 5rem)', marginBottom: '10px' }}>{modalData.icon || (modalData.questCompleted ? '🎉' : '🏋️‍♂️')}</div>
          <h1 style={{ color: 'white', fontSize: 'clamp(1.5rem, 8vw, 2.5rem)', margin: '0 0 5px 0', textTransform: 'uppercase', textAlign: 'center', letterSpacing: '2px', fontFamily: 'Montserrat, sans-serif', fontWeight: '900' }}>
            {modalData.questCompleted ? (language === 'tr' ? 'GÖREV TAMAMLANDI!' : 'QUEST COMPLETED!') : (language === 'tr' ? 'TEBRİKLER!' : 'CONGRATULATIONS!')}
          </h1>
          <p style={{ color: '#888', margin: '0 0 20px 0', fontSize: 'clamp(0.8rem, 4vw, 1rem)', fontWeight: 'bold' }}>
            {language === 'tr' ? 'Harika Bir Tarama!' : 'That Counts!'}
          </p>

          <div style={{ backgroundColor: 'rgba(255,193,7,0.05)', border: '1px solid rgba(255,193,7,0.3)', borderRadius: '20px', padding: 'clamp(15px, 5vw, 30px)', width: '100%', maxWidth: '300px', textAlign: 'center', marginBottom: '20px' }}>
            <p style={{ color: 'var(--bee-yellow)', margin: '0 0 10px 0', fontSize: '0.9rem', fontWeight: '900', textTransform: 'uppercase', letterSpacing: '1px' }}>
              {language === 'tr' ? 'Kazanılan Puan' : 'Points Earned'}
            </p>
            <h2 style={{ color: 'white', margin: 0, fontSize: 'clamp(2.5rem, 12vw, 4rem)', fontWeight: '900', textShadow: '0 0 20px rgba(255,193,7,0.5)' }}>
              <CountUp end={modalData.point} /> <span style={{ fontSize: '2rem' }}>{language === 'tr' ? 'Puan' : 'Pts'}</span>
            </h2>
          </div>

          {modalData.multiplier > 1 && (
            <div style={{
              background: 'linear-gradient(135deg, rgba(196, 113, 237, 0.25) 0%, rgba(196, 113, 237, 0.05) 100%)',
              border: '1.5px solid rgba(196, 113, 237, 0.6)', borderRadius: '16px', padding: '8px 20px',
              color: '#d48dff', fontWeight: '900', marginBottom: '15px', fontSize: 'clamp(0.8rem, 4vw, 0.95rem)',
              textTransform: 'uppercase', letterSpacing: '1.5px', boxShadow: '0 8px 25px rgba(0, 0, 0, 0.4), inset 0 0 15px rgba(196, 113, 237, 0.2)',
              backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', gap: '8px', width: 'auto', maxWidth: '90%'
            }}>
              <span style={{ fontSize: '1.2rem' }}>✨</span>
              <span style={{ textAlign: 'center' }}>{language === 'tr' ? 'GÖREV ÇARPANI' : 'QUEST MULTIPLIER'}: x{modalData.multiplier}</span>
              <span style={{ fontSize: '1.2rem' }}>🔥</span>
            </div>
          )}

          <div style={{
            backgroundColor: 'rgba(255,255,255,0.05)', padding: '8px 20px', borderRadius: '30px',
            color: 'var(--bee-yellow)', fontWeight: '900', marginBottom: '20px',
            border: '1.5px solid var(--bee-yellow)', animation: 'pulseGlow 2s infinite ease-in-out',
            display: 'flex', alignItems: 'center', gap: '8px', fontSize: 'clamp(0.9rem, 4.5vw, 1.1rem)',
            textShadow: '0 0 10px rgba(255, 193, 7, 0.5)'
          }}>
            <span>Streak ({modalData.streak}) !</span>
            <span style={{ fontSize: '1.4rem' }}>🔥</span>
          </div>

          {/* Yeni Eklenen: Tarama Sonrası Quest İlerlemesi */}
          {modalData.scannedCode && (
            <div style={{ width: '100%', maxWidth: '300px', marginBottom: '20px', backgroundColor: 'rgba(0,0,0,0.3)', padding: '15px', borderRadius: '20px', border: '1px solid rgba(196, 113, 237, 0.2)' }}>
              {quests.filter(q => {
                let codes = [];
                if (Array.isArray(q.codes)) codes = q.codes;
                else if (q.codes && typeof q.codes === 'object') codes = Object.keys(q.codes);
                else if (typeof q.codes === 'string') codes = q.codes.split(',').map(c => c.trim());
                return codes.map(c => c.toUpperCase()).includes(modalData.scannedCode.toUpperCase());
              }).map(q => {
                const isCompleted = claimedQuests.includes(q.id);
                const progressObj = questProgressState[q.id] || { count: 0, collectedCodes: [] };
                
                let requiredCodes = [];
                if (Array.isArray(q.codes)) requiredCodes = q.codes;
                else if (q.codes && typeof q.codes === 'object') requiredCodes = Object.keys(q.codes);
                else if (typeof q.codes === 'string') requiredCodes = q.codes.split(',').map(c => c.trim()).filter(Boolean);
                const upperRequired = requiredCodes.map(c => c.toUpperCase());
                
                const collectedCount = upperRequired.length > 0 
                  ? (progressObj.collectedCodes || []).length 
                  : (progressObj.count || 0);
                const requiredCount = upperRequired.length > 0 ? upperRequired.length : (q.required || 1);
                const displayCollected = isCompleted ? requiredCount : collectedCount;

                return (
                  <QuestProgressBar 
                    key={q.id}
                    collected={displayCollected}
                    required={requiredCount}
                    language={language}
                    label={q.title || q.name}
                  />
                );
              })}
            </div>
          )}

          <button
            onClick={() => { setShowModal(false); if (modalData.questCompleted) setShowQuestModal(true); }}
            style={{ width: '100%', maxWidth: '300px', padding: '16px', backgroundColor: 'var(--bee-yellow)', color: 'black', border: 'none', borderRadius: '15px', fontSize: 'clamp(1rem, 5vw, 1.2rem)', fontWeight: '900', cursor: 'pointer', boxShadow: '0 5px 20px rgba(255,193,7,0.4)', textTransform: 'uppercase' }}>
            {modalData.questCompleted ? (language === 'tr' ? 'GÖREVİ GÖR' : 'VIEW QUEST') : (language === 'tr' ? 'KOVANIMIZA DÖN' : 'RETURN TO HIVE')}
          </button>
        </div>
      )}

      {/* GÖREV TAMAMLAMA KUTLAMA MODALI */}
      {showQuestModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100dvh',
          background: 'radial-gradient(circle, #4a00e0 0%, #1a0033 100%)', zIndex: 10000,
          display: 'flex', flexDirection: 'column', justifyContent: 'center',
          alignItems: 'center', padding: '20px', textAlign: 'center', overflowY: 'auto', boxSizing: 'border-box'
        }}>
          <div style={{ fontSize: 'clamp(4rem, 20vw, 7rem)', marginBottom: '10px', filter: 'drop-shadow(0 0 20px rgba(196, 113, 237, 0.8))', animation: 'pulseGlow 2s infinite' }}>{completedQuestData.icon}</div>

          <h1 style={{ color: 'white', fontSize: 'clamp(1.5rem, 7vw, 2.8rem)', margin: '0', textTransform: 'uppercase', letterSpacing: '2px', fontWeight: '950', textShadow: '0 0 20px rgba(196, 113, 237, 1)', wordBreak: 'break-word', padding: '0 10px' }}>
            {language === 'tr' ? 'TEBRİKLER!' : 'CONGRATULATIONS!'}
          </h1>

          <div style={{ margin: '20px 0', padding: '15px', borderTop: '1px solid rgba(196, 113, 237, 0.3)', borderBottom: '1px solid rgba(196, 113, 237, 0.3)', width: '100%', maxWidth: '400px' }}>
            <p style={{ color: '#d48dff', fontSize: 'clamp(0.9rem, 4vw, 1.1rem)', fontWeight: 'bold', margin: '0 0 10px 0', letterSpacing: '2px' }}>
              {language === 'tr' ? 'BİR GÖREVİ DAHA BİTİRDİNİZ' : 'YOU COMPLETED ANOTHER QUEST'}
            </p>
            <h2 style={{ color: 'white', fontSize: 'clamp(1.2rem, 6vw, 1.8rem)', margin: 0, textTransform: 'uppercase', fontWeight: '900', lineHeight: '1.2' }}>
              "{completedQuestData.title}"
            </h2>
            <p style={{ color: '#aaa', marginTop: '12px', fontSize: 'clamp(0.8rem, 3.5vw, 0.95rem)' }}>
              {language === 'tr' ? 'Görevini başarıyla tamamladınız!' : 'You have successfully completed the quest!'}
            </p>
          </div>

          <button
            onClick={() => setShowQuestModal(false)}
            style={{
              padding: '16px 40px', background: 'linear-gradient(135deg, #c471ed 0%, #12c2e9 100%)',
              color: '#fff', border: 'none', borderRadius: '30px', fontWeight: '950',
              fontSize: 'clamp(1rem, 5vw, 1.2rem)', cursor: 'pointer', textTransform: 'uppercase',
              boxShadow: '0 10px 30px rgba(196, 113, 237, 0.4)', transition: 'all 0.3s', width: 'auto', minWidth: '200px'
            }}
            onMouseDown={(e) => e.target.style.transform = 'scale(0.95)'}
            onMouseUp={(e) => e.target.style.transform = 'scale(1)'}
          >
            {language === 'tr' ? 'HARİKA!' : 'AWESOME!'}
          </button>
        </div>
      )}

      {/* GÖREV SÜRESİ BİTTİ ÖZET MODALI */}
      {showQuestEndedModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100dvh',
          background: 'rgba(26, 0, 51, 0.75)', backdropFilter: 'blur(20px)', zIndex: 10001,
          display: 'flex', flexDirection: 'column', justifyContent: 'center',
          alignItems: 'center', padding: '20px', boxSizing: 'border-box'
        }}>
          <div style={{
            backgroundColor: 'rgba(255, 255, 255, 0.05)', backdropFilter: 'blur(10px)',
            border: '1px solid rgba(196, 113, 237, 0.3)', borderRadius: '30px',
            padding: 'clamp(25px, 7vw, 40px) clamp(20px, 5vw, 30px)',
            width: '90%', maxWidth: '380px', textAlign: 'center',
            boxShadow: '0 25px 60px rgba(0, 0, 0, 0.8), inset 0 0 20px rgba(196, 113, 237, 0.1)',
            position: 'relative', overflow: 'hidden', margin: 'auto'
          }}>
            <div style={{ fontSize: '5rem', marginBottom: '15px', filter: 'drop-shadow(0 0 20px rgba(196, 113, 237, 0.8))' }}>{questEndedData.icon}</div>

            <h1 style={{ color: 'white', fontSize: '1.8rem', fontWeight: '900', margin: '0 0 10px 0', textTransform: 'uppercase', letterSpacing: '1px', textShadow: '0 0 10px rgba(196, 113, 237, 0.5)' }}>
              {language === 'tr' ? 'GÖREV BİTTİ' : 'QUEST ENDED'}
            </h1>
            <h2 style={{ color: '#d48dff', fontSize: '1.2rem', fontWeight: '700', margin: '0 0 25px 0' }}>{questEndedData.title}</h2>

            <div style={{ backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: '20px', padding: '20px', marginBottom: '30px', border: '1px solid rgba(196, 113, 237, 0.2)' }}>
              <QuestProgressBar collected={questEndedData.collected} required={questEndedData.required} language={language} />
            </div>

            <button
              onClick={() => setShowQuestEndedModal(false)}
              style={{
                width: '100%', padding: '16px',
                background: 'linear-gradient(135deg, #6a11cb 0%, #c471ed 100%)',
                color: 'white', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '15px',
                fontSize: '1.1rem', fontWeight: '900', cursor: 'pointer',
                boxShadow: '0 10px 20px rgba(0,0,0,0.4)', textTransform: 'uppercase', transition: 'transform 0.2s'
              }}
              onMouseDown={(e) => e.target.style.transform = 'scale(0.95)'}
              onMouseUp={(e) => e.target.style.transform = 'scale(1)'}
            >
              {language === 'tr' ? 'TAMAM' : 'OK'}
            </button>
          </div>
        </div>
      )}

      <div className="app-card">
        <div className="flex-fixed">

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '20px', marginBottom: '20px', width: '100%' }}>
            <button
              onClick={() => navigate('/')}
              style={{ width: '40px', height: '40px', borderRadius: '50%', backgroundColor: 'rgba(255, 193, 7, 0.1)', border: '2px solid rgba(255, 193, 7, 0.4)', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 0, margin: 0, cursor: 'pointer', flexShrink: 0 }}
              aria-label="home"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="var(--bee-yellow)" xmlns="http://www.w3.org/2000/svg">
                <path d="M10 20V14H14V20H19V12H22L12 3L2 12H5V20H10Z" />
              </svg>
            </button>

            <h2 style={{ flex: 1, margin: 0, fontSize: '1.15rem', textTransform: 'uppercase', letterSpacing: '1px', fontWeight: '900', textAlign: 'center', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span style={{ color: 'white', textShadow: '0 0 15px rgba(255, 255, 255, 0.5)' }}>
                {t('scannerTitle').split(' ')[0]}
              </span>
              <span style={{ color: 'var(--bee-yellow)', textShadow: '0 0 15px rgba(255, 193, 7, 0.6)' }}>
                {' ' + t('scannerTitle').split(' ').slice(1).join(' ')}
              </span>
            </h2>

            <button
              onClick={() => checkNavigationLimit() && navigate('/profile')}
              disabled={navBlocked}
              style={{
                width: '40px', height: '40px', borderRadius: '50%',
                backgroundColor: navBlocked ? 'rgba(255, 59, 48, 0.1)' : 'rgba(255, 193, 7, 0.1)',
                border: navBlocked ? '2px solid rgba(255, 59, 48, 0.4)' : '2px solid rgba(255, 193, 7, 0.4)',
                display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 0, margin: 0,
                cursor: navBlocked ? 'not-allowed' : 'pointer', flexShrink: 0
              }}
              aria-label="profile"
              title={language === 'tr' ? 'Profilim' : 'My Profile'}
            >
              <div style={{
                width: '30px', height: '30px', borderRadius: '50%',
                background: navBlocked ? '#444' : 'linear-gradient(135deg, var(--bee-yellow) 0%, #ffa000 100%)',
                display: 'flex', justifyContent: 'center', alignItems: 'center',
                fontSize: '0.9rem', fontWeight: '900', color: navBlocked ? '#888' : '#000',
                flexShrink: 0, boxShadow: navBlocked ? 'none' : '0 0 8px rgba(255, 193, 7, 0.5)'
              }}>
                {avatarLetter}
              </div>
            </button>

            <button
              onClick={() => checkNavigationLimit() && navigate('/map')}
              disabled={navBlocked}
              style={{
                width: '40px', height: '40px', borderRadius: '50%',
                backgroundColor: navBlocked ? 'rgba(255, 59, 48, 0.1)' : 'rgba(255, 193, 7, 0.1)',
                border: navBlocked ? '2px solid rgba(255, 59, 48, 0.4)' : '2px solid rgba(255, 193, 7, 0.4)',
                display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 0, margin: 0,
                cursor: navBlocked ? 'not-allowed' : 'pointer', flexShrink: 0
              }}
              aria-label="map"
            >
              <span style={{ fontSize: '1.2rem', filter: navBlocked ? 'grayscale(1)' : 'none' }}>🗺️</span>
            </button>
          </div>

          {/* GLOBAL BROADCAST */}
          {globalHint && (
            <div style={{
              background: 'rgba(255, 193, 7, 0.12)', border: '1.5px solid rgba(255, 193, 7, 0.4)',
              borderRadius: '16px', padding: '12px 16px', marginBottom: '20px',
              display: 'flex', gap: '12px', alignItems: 'center', animation: 'pulseGlow 2s infinite',
              boxShadow: '0 4px 20px rgba(255, 193, 7, 0.15)', backdropFilter: 'blur(10px)'
            }}>
              <div style={{
                width: '36px', height: '36px', borderRadius: '50%', backgroundColor: 'rgba(255, 193, 7, 0.2)',
                display: 'flex', justifyContent: 'center', alignItems: 'center', fontSize: '1.4rem', flexShrink: 0,
                boxShadow: '0 0 10px rgba(255, 193, 7, 0.3)'
              }}>📢</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.6rem', color: 'var(--bee-yellow)', fontWeight: '950', letterSpacing: '1.5px', textTransform: 'uppercase' }}>KOVAN BİLDİRİSİ</div>
                <div style={{ fontSize: '0.88rem', color: '#fff', fontWeight: '700', lineHeight: '1.3' }}>{globalHint}</div>
              </div>
            </div>
          )}

          {/* AKTİF GÖREVLER */}
          {(() => {
            const activeQuests = quests
              .filter(q => {
                const isActive = q.active === true || String(q.active).trim().toLowerCase() === 'true' || q.active === 1 || q.active === '1';
                return isActive;
              })
              .sort((a, b) => {
                const progA = questProgressState[a.id]?.lastUpdate || 0;
                const progB = questProgressState[b.id]?.lastUpdate || 0;
                return progB - progA;
              });
            if (activeQuests.length === 0) return null;

            return (
              <div style={{ marginBottom: '15px' }}>
                {activeQuests.slice(0, showAllQuests ? activeQuests.length : 1).map((quest) => {
                  const isCompleted = claimedQuests.includes(quest.id);

                  let requiredCodes = [];
                  if (Array.isArray(quest.codes)) requiredCodes = quest.codes;
                  else if (quest.codes && typeof quest.codes === 'object') requiredCodes = Object.keys(quest.codes);
                  else if (typeof quest.codes === 'string') requiredCodes = quest.codes.split(',').map(c => c.trim()).filter(Boolean);

                  const upperRequiredCodes = requiredCodes.map(c => c.toUpperCase());
                  const requiredCount = upperRequiredCodes.length > 0 ? upperRequiredCodes.length : (quest.required || 1);

                  const progressObj = questProgressState[quest.id] || { count: 0, collectedCodes: [] };
                  const collectedCount = upperRequiredCodes.length > 0
                    ? (progressObj.collectedCodes || []).length
                    : (progressObj.count || 0);

                  const progressCount = isCompleted ? requiredCount : collectedCount;
                  const questProgress = (progressCount / requiredCount) * 100;

                  return (
                    <div key={quest.id} style={{ marginBottom: '15px', opacity: isCompleted ? 0.6 : 1, transition: 'all 0.4s ease' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '1.2rem' }}>{isCompleted ? '✅' : (quest.icon || '🚀')}</span>
                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <span style={{ color: isCompleted ? '#4CAF50' : '#c471ed', fontWeight: '900', fontSize: '1.1rem', textTransform: 'uppercase', textDecoration: isCompleted ? 'line-through' : 'none' }}>
                              {quest.name || quest.title || quest.id}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {quest.expiresAt && (
                                <QuestCountdown
                                  expiresAt={quest.expiresAt}
                                  questId={quest.id}
                                  onExpiry={() => handleQuestExpiry(quest)}
                                  language={language}
                                />
                              )}
                              {quest.duration && (
                                <span style={{ fontSize: '0.75rem', color: '#aaa', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '3px', marginTop: '2px' }}>
                                  ⏳ {quest.duration} {language === 'tr' ? 'dk' : 'min'}
                                </span>
                              )}
                            </div>
                          </div>
                          <span style={{ backgroundColor: isCompleted ? 'rgba(76, 175, 80, 0.15)' : 'rgba(196, 113, 237, 0.15)', color: isCompleted ? '#4CAF50' : '#c471ed', padding: '3px 10px', borderRadius: '12px', fontSize: '0.8rem', fontWeight: 'bold' }}>
                            x{quest.points || quest.multiplier || 0}
                          </span>
                        </div>
                      </div>
                      <QuestProgressBar 
                        collected={progressCount} 
                        required={requiredCount} 
                        language={language} 
                        showLabel={false}
                      />
                    </div>
                  );
                })}

                {activeQuests.length > 1 && (
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: '10px' }}>
                    <button
                      onClick={() => setShowAllQuests(!showAllQuests)}
                      style={{ 
                        backgroundColor: 'rgba(196, 113, 237, 0.15)', 
                        border: '1.5px solid rgba(196, 113, 237, 0.4)', 
                        color: '#d48dff', 
                        padding: '10px 24px', 
                        borderRadius: '25px', 
                        fontSize: '0.85rem', 
                        fontWeight: '900', 
                        width: 'auto', 
                        margin: '5px 0',
                        boxShadow: '0 4px 15px rgba(0,0,0,0.3)',
                        textTransform: 'uppercase',
                        letterSpacing: '1px'
                      }}>
                      {showAllQuests
                        ? `▲ ${language === 'tr' ? 'LİSTEYİ DARALT' : 'COLLAPSE LIST'}`
                        : `+${activeQuests.length - 1} ${language === 'tr' ? 'GÖREV DAHA' : 'MORE QUESTS'}`}
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* MESAJ KUTUSU */}
          {(message || lbBlocked) && (
            <div className="message-box" style={{
              marginBottom: '10px',
              backgroundColor: lbBlocked && !message ? 'rgba(255, 59, 48, 0.15)' : undefined,
              borderColor: lbBlocked && !message ? '#ff3b30' : undefined,
              color: lbBlocked && !message ? '#ff3b30' : undefined
            }}>
              {message || (language === 'tr' ? '⚠️ Sıralama erişim sınırı! Lütfen bekleyin.' : '⚠️ Leaderboard limit! Please wait.')}
            </div>
          )}
        </div>

        {!isCameraActive ? (
          <div className="honeycomb-inactive-wrapper" style={{ flexShrink: 0 }}>
            <div className="hexagon-glow-container">
              <div className="hexagon-outer">
                <div className="hexagon-inner">
                  <button className="hexagon-btn" onClick={startCamera}>
                    <span style={{ fontSize: '1.2rem' }}>[◉°]</span> {t('openCamera')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="scanner-wrapper" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flexShrink: 0, position: 'relative' }}>
            <div style={{ position: 'absolute', zIndex: 5, pointerEvents: 'none', border: '3px solid var(--bee-yellow)', width: '90%', height: '90%', clipPath: 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)' }}></div>
            <div id="reader" style={{ width: '100%', height: '100%' }}></div>
            <button onClick={stopCamera} style={{ position: 'absolute', bottom: '15px', right: '15px', width: 'auto', padding: '8px 15px', backgroundColor: '#C8102E', color: 'white', border: 'none', borderRadius: '10px', zIndex: 10, fontWeight: 'bold' }}>
              {t('stopCamera')}
            </button>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', marginTop: '15px' }}>
          {scanHistory.length > 0 && (
            <div style={{ marginTop: '5px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {scanHistory.map((item, index) => {
                const isNewest = index === 0;
                return (
                  <div key={index} style={{ display: 'flex', alignItems: 'center', gap: '15px', padding: '12px 18px', backgroundColor: isNewest ? 'rgba(30, 30, 30, 0.95)' : 'rgba(255, 255, 255, 0.03)', borderRadius: '12px', border: isNewest ? '1px solid rgba(255, 193, 7, 0.5)' : '1px solid transparent', opacity: isNewest ? 1 : 0.6 }}>
                    <div style={{ fontSize: '1.5rem' }}>{isNewest ? '🐝' : '✔️'}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '0.7rem', color: isNewest ? 'var(--bee-yellow)' : '#888', fontWeight: '900', marginBottom: '3px', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
                        {isNewest ? t('newlyAdded') : t('hiveRecord')}
                      </div>
                      <div style={{ fontSize: '1.1rem', color: 'white', fontWeight: '900', textTransform: 'uppercase' }}>
                        {item.code}
                      </div>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#888', textAlign: 'right', fontWeight: 'bold' }}>
                      {item.time.includes(' ') ? (
                        <><div>{item.time.split(' ')[0]}</div><div>{item.time.split(' ')[1]}</div></>
                      ) : (<div>{item.time}</div>)}
                      <div style={{ color: 'var(--bee-yellow)', fontSize: '0.8rem', marginTop: '2px' }}>
                        +{item.point || 0} {language === 'tr' ? 'Puan' : 'Pts'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ minHeight: '100px', flexShrink: 0, width: '100%' }}></div>

        <button
          className="btn-secondary"
          onClick={() => {
            const now = Date.now();
            const raw = localStorage.getItem('rl_leaderboard_access');
            const data = raw ? JSON.parse(raw) : { attempts: 0, firstAttempt: now, blockedUntil: 0 };

            if (data.blockedUntil && now < data.blockedUntil) { setLbBlocked(true); return; }

            let newAttempts = data.attempts + 1;
            let firstAttempt = data.firstAttempt;
            if (now - data.firstAttempt > 60000) { newAttempts = 1; firstAttempt = now; }

            if (newAttempts > 3) {
              const blockedUntil = now + 60000;
              localStorage.setItem('rl_leaderboard_access', JSON.stringify({ attempts: newAttempts, firstAttempt, blockedUntil }));
              setLbBlocked(true);
              return;
            }

            localStorage.setItem('rl_leaderboard_access', JSON.stringify({ attempts: newAttempts, firstAttempt, blockedUntil: 0 }));
            navigate('/leaderboard');
          }}
          style={{
            position: 'fixed', bottom: '15px', left: '50%', transform: 'translateX(-50%)',
            width: 'calc(100% - 40px)', maxWidth: '460px', zIndex: 3, margin: 0,
            backgroundColor: lbBlocked ? '#222' : 'var(--bee-dark)',
            boxShadow: '0 -5px 20px rgba(0,0,0,0.7)',
            border: lbBlocked ? '2px solid #444' : '2px solid var(--bee-yellow)',
            color: lbBlocked ? '#666' : 'var(--bee-yellow)',
            fontWeight: '900', fontSize: '1.1rem', letterSpacing: '1px',
            opacity: lbBlocked ? 0.7 : 1,
            cursor: lbBlocked ? 'not-allowed' : 'pointer'
          }}>
          {lbBlocked ? (language === 'tr' ? 'ERİŞİM KISITLANDI' : 'ACCESS DENIED') : t('viewLeaderboard')}
        </button>

      </div>
    </div>
  );
}

export default Scanner;
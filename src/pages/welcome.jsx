import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { auth } from '../services/firebase';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  signInWithEmailAndPassword,
} from 'firebase/auth';
import { containsProfanity } from '../utils/profanityFilter';
import { useLanguage } from '../contexts/LanguageContext';

// Cloud Functions bağlantısı (europe-west1 bölgesi)
const functions = getFunctions(undefined, 'europe-west1');

const registerUserFn       = httpsCallable(functions, 'registerUser');
const verifyAndCreateUserFn = httpsCallable(functions, 'verifyAndCreateUser');
const loginUserFn          = httpsCallable(functions, 'loginUser');
const onLoginSuccessFn     = httpsCallable(functions, 'onLoginSuccess');
const onLoginFailureFn     = httpsCallable(functions, 'onLoginFailure');
const forgotPasswordFn     = httpsCallable(functions, 'forgotPassword');
const submitTicketFn       = httpsCallable(functions, 'submitTicket');

// ─── Typewriter Bileşeni ────────────────────────────────────────────────────
const Typewriter = ({ phrases }) => {
  const [currentPhraseIndex, setCurrentPhraseIndex] = useState(0);
  const [currentText, setCurrentText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [speed, setSpeed] = useState(100);

  useEffect(() => {
    const phrase = phrases[currentPhraseIndex];
    const handleTyping = () => {
      if (!isDeleting && currentText === phrase) {
        setTimeout(() => setIsDeleting(true), 10000);
        return;
      }
      if (isDeleting && currentText === '') {
        setIsDeleting(false);
        setCurrentPhraseIndex((prev) => (prev + 1) % phrases.length);
        return;
      }
      const nextText = isDeleting
        ? phrase.substring(0, currentText.length - 1)
        : phrase.substring(0, currentText.length + 1);
      setCurrentText(nextText);
      setSpeed(isDeleting ? 50 : 100);
    };
    const timer = setTimeout(handleTyping, speed);
    return () => clearTimeout(timer);
  }, [currentText, isDeleting, currentPhraseIndex, phrases, speed]);

  return (
    <div className="subtitle" style={{ minHeight: '1.2em' }}>
      {currentText}
      <span className="typewriter-cursor"></span>
    </div>
  );
};

// ─── Hata mesajını CF HttpsError'dan çıkaran yardımcı ───────────────────────
// Firebase Functions HttpsError → err.code (functions/xxx) veya err.message
// Backend'den gelen Türkçe mesajlar err.message içinde gelir.
// Eğer mesaj ham bir kod ("INTERNAL", "PERMISSION_DENIED" vb.) ise
// insan okunabilir bir karşılık döndürülür.
const RAW_CODE_MESSAGES = {
  INTERNAL:           'Sunucuda beklenmedik bir hata oluştu. Lütfen tekrar deneyin.',
  PERMISSION_DENIED:  'Bu işlem için yetkiniz yok.',
  UNAUTHENTICATED:    'Kimlik doğrulama başarısız oldu.',
  NOT_FOUND:          'İstenen kaynak bulunamadı.',
  ALREADY_EXISTS:     'Bu kayıt zaten mevcut.',
  RESOURCE_EXHAUSTED: 'Çok fazla istek gönderildi. Lütfen bekleyin.',
  INVALID_ARGUMENT:   'Girilen bilgiler geçersiz.',
  UNAVAILABLE:        'Servis şu an kullanılamıyor. Lütfen daha sonra deneyin.',
  DEADLINE_EXCEEDED:  'İstek zaman aşımına uğradı. Lütfen tekrar deneyin.',
};

function extractErrorMessage(err) {
  const raw = err?.message || '';
  // Ham büyük harfli kod ise dost mesaja çevir
  if (RAW_CODE_MESSAGES[raw.trim().toUpperCase()]) {
    return RAW_CODE_MESSAGES[raw.trim().toUpperCase()];
  }
  // "internal" gibi küçük harfli kod kontrolü
  const codeOnly = (err?.code || '').replace('functions/', '').toUpperCase();
  if (RAW_CODE_MESSAGES[codeOnly] && (!raw || raw === codeOnly || raw.length < 12)) {
    return RAW_CODE_MESSAGES[codeOnly];
  }
  return raw || 'Bir hata oluştu.';
}

// ─── Ana Bileşen ─────────────────────────────────────────────────────────────
function Welcome() {
  const { language, setLanguage, t } = useLanguage();
  const navigate = useNavigate();

  const [currentView, setCurrentView] = useState('welcome');
  const [showRules, setShowRules]     = useState(false);
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [touchStartX, setTouchStartX]    = useState(null);

  // Form alanları
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail]       = useState('');

  // Doğrulama kodu (sadece kullanıcının girdiği; üretilen kod artık backend'de)
  const [verificationCode, setVerificationCode] = useState('');
  // Hangi e-postaya kod gönderildiğini göstermek için tutulur
  const [pendingEmail, setPendingEmail] = useState('');

  // Destek talebi
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');

  // UI durumu
  const [isLoading, setIsLoading]            = useState(false);
  const [lockoutSeconds, setLockoutSeconds]  = useState(0);
  const [lastLoginError, setLastLoginError]  = useState('');
  const [errorMessage, setErrorMessage]      = useState('');
  const [successMessage, setSuccessMessage]  = useState('');

  // Dekoratif arı animasyonları
  const [iconIndex, setIconIndex] = useState(0);
  const icons = ['🍯', '🐝', '👾'];
  const [bees, setBees] = useState([]);

  // PWA install
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstallable, setIsInstallable]   = useState(false);

  // Ticket cooldown (sunucu taraflı ama geri sayımı göstermek için)
  const [ticketCooldown, setTicketCooldown] = useState(0);

  // ── Efektler ────────────────────────────────────────────────────────────────

  useEffect(() => {
    const iconTimer = setInterval(
      () => setIconIndex((prev) => (prev + 1) % icons.length),
      6000,
    );
    const newBees = Array.from({ length: 15 }).map((_, i) => ({
      id: i,
      left: Math.random() * 100 + '%',
      top: Math.random() * 100 + '%',
      delay: Math.random() * 5 + 's',
      duration: 10 + Math.random() * 10 + 's',
    }));
    setBees(newBees);
    return () => clearInterval(iconTimer);
  }, []);

  // Geri sayım tick'i (hem login hem ticket için)
  useEffect(() => {
    if (lockoutSeconds <= 0 && ticketCooldown <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds((prev) => (prev > 0 ? prev - 1 : 0));
      setTicketCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds, ticketCooldown]);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', () => {
      setIsInstallable(false);
      setDeferredPrompt(null);
    });
    return () =>
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  // View değişince hata mesajını temizle
  useEffect(() => {
    setErrorMessage('');
    setLastLoginError('');
  }, [currentView]);

  // ── PWA install ─────────────────────────────────────────────────────────────
  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') setIsInstallable(false);
    setDeferredPrompt(null);
  };

  // ── DeviceId yardımcısı ─────────────────────────────────────────────────────
  const getOrCreateDeviceId = () => {
    let id = localStorage.getItem('deviceId');
    if (!id) {
      id = Math.random().toString(36).substring(2);
      localStorage.setItem('deviceId', id);
    }
    return id;
  };

  // ──────────────────────────────────────────────────────────────────────────
  // 1. KAYIT — registerUser Cloud Function
  // ──────────────────────────────────────────────────────────────────────────
  const handleRegister = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!rulesAccepted) {
      return setErrorMessage(
        language === 'tr'
          ? 'Kayıt olmak için kuralları okuyup kabul etmelisiniz!'
          : 'You must accept the rules to register!',
      );
    }

    const trimmedUser  = username.trim();
    const trimmedPass  = password.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedUser || !trimmedPass || !trimmedEmail) {
      return setErrorMessage(
        language === 'tr' ? 'Tüm alanları doldurmalısın.' : 'Please fill all fields.',
      );
    }
    if (containsProfanity(trimmedUser)) {
      return setErrorMessage(
        language === 'tr'
          ? 'Kullanıcı adı uygunsuz kelime içeriyor.'
          : 'Username contains inappropriate words.',
      );
    }

    setIsLoading(true);
    try {
      await registerUserFn({ email: trimmedEmail, username: trimmedUser, password: trimmedPass });
      // Başarılı → kod gönderildi, doğrulama ekranına geç
      setPendingEmail(trimmedEmail);
      setVerificationCode('');
      setCurrentView('verify');
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  // ──────────────────────────────────────────────────────────────────────────
  // 2. KOD DOĞRULAMA — verifyAndCreateUser Cloud Function
  // ──────────────────────────────────────────────────────────────────────────
  const handleVerifyCode = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (verificationCode.length !== 6) return;

    setIsLoading(true);
    try {
      const result = await verifyAndCreateUserFn({
        email: pendingEmail || email.trim().toLowerCase(),
        code:  verificationCode,
      });

      const { username: verifiedUsername } = result.data;

      // Hesap backend'de oluşturuldu (Auth + RTDB).
      // Auto-signin denemiyoruz — Firebase Auth'ın propagation gecikmesi
      // (eventual consistency) bazen 400 atar. Kullanıcıyı login formuna
      // yönlendiriyoruz; username alanı zaten doldurulmuş, sadece şifresini
      // bir kez yazıp giriş yapacak.
      setUsername(verifiedUsername);
      setPassword('');
      setVerificationCode('');
      setPendingEmail('');
      setErrorMessage('');
      setSuccessMessage(
        language === 'tr'
          ? 'Hesabın oluşturuldu! Şifrenle giriş yap.'
          : 'Account created! Log in with your password.'
      );
      setCurrentView('login');
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  // ──────────────────────────────────────────────────────────────────────────
  // 3. GİRİŞ — loginUser → signInWithEmailAndPassword → onLoginSuccess/Failure
  // ──────────────────────────────────────────────────────────────────────────
  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    setLastLoginError('');

    if (lockoutSeconds > 0) return; // Geri sayım bitmeden deneme yapma

    const trimmedUser = username.trim();
    const trimmedPass = password.trim();
    const deviceId    = getOrCreateDeviceId();

    setIsLoading(true);
    try {
      // Adım 1: Backend'den e-posta al + ban / varlık kontrolü
      const loginResult = await loginUserFn({ username: trimmedUser, deviceId });
      const playerEmail = loginResult.data.email;

      // Adım 2: Firebase Auth ile gerçek oturum aç
      await signInWithEmailAndPassword(auth, playerEmail, trimmedPass);

      // Adım 3: Başarılı → rate limit sayacını sıfırla
      await onLoginSuccessFn({ deviceId });

      localStorage.setItem('currentPlayer', trimmedUser);
      setLastLoginError('');
      navigate('/scan');
    } catch (err) {
      const code = err?.code || '';

      const isWrongPassword =
        code === 'auth/wrong-password' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/invalid-login-credentials';

      if (isWrongPassword) {
        // ── Şifre yanlış → backend'e bildir, UI geri sayımını başlat
        try {
          const dId = getOrCreateDeviceId();
          const failResult = await onLoginFailureFn({ deviceId: dId });
          if (failResult.data?.blocked) {
            setLockoutSeconds(failResult.data.remainingSeconds || 60);
          }
        } catch (_) { /* sessiz */ }

        setLastLoginError(
          language === 'tr'
            ? 'Hatalı kullanıcı adı veya şifre!'
            : 'Incorrect username or password!',
        );
      } else {
        // ── CF hataları (not-found, permission-denied, resource-exhausted, internal…)
        // extractErrorMessage ham kod adlarını insan okunabilir Türkçe'ye çevirir
        const msg = extractErrorMessage(err);
        setLastLoginError(msg);

        // Sunucu rate-limit geri sayımını mesajdan yakala
        const remMatch = msg.match(/(\d+)\s*saniye/);
        if (remMatch) setLockoutSeconds(parseInt(remMatch[1], 10));
      }
    } finally {
      setIsLoading(false);
    }
  };

  // ──────────────────────────────────────────────────────────────────────────
  // 4. ŞİFRE SIFIRLAMA — forgotPassword Cloud Function
  // ──────────────────────────────────────────────────────────────────────────
  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setIsLoading(true);
    try {
      await forgotPasswordFn({
        username: username.trim(),
        email:    email.trim().toLowerCase(),
      });
      alert(
        language === 'tr'
          ? 'Şifre sıfırlama bağlantısı okul mailinize gönderildi! Lütfen gelen kutunuzu kontrol edin.'
          : 'Password reset link sent to your school email!',
      );
      setCurrentView('login');
    } catch (err) {
      setErrorMessage(extractErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  // ──────────────────────────────────────────────────────────────────────────
  // 5. DESTEK TALEBİ — submitTicket Cloud Function
  // ──────────────────────────────────────────────────────────────────────────
  const handleSubmitTicket = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    const trimmedEmail   = email.trim();
    const trimmedSubject = ticketSubject.trim();
    const trimmedMessage = ticketMessage.trim();

    if (!trimmedEmail || !trimmedSubject || !trimmedMessage) {
      return setErrorMessage(
        language === 'tr'
          ? 'Lütfen e-posta, konu ve mesaj alanlarını eksiksiz doldurunuz.'
          : 'Please fill all fields.',
      );
    }

    setIsLoading(true);
    try {
      await submitTicketFn({
        email:   trimmedEmail,
        subject: trimmedSubject,
        message: trimmedMessage,
      });
      alert(
        language === 'tr'
          ? 'Talebiniz başarıyla alındı. En kısa sürede incelenecektir!'
          : 'Your ticket has been received successfully!',
      );
      setCurrentView('welcome');
      setTicketSubject('');
      setTicketMessage('');
      setEmail('');
      // Sunucu 60 saniye kilitler; UI'ı da güncelle
      setTicketCooldown(60);
    } catch (err) {
      const msg = extractErrorMessage(err);
      setErrorMessage(msg);
      // Sunucu geri sayımını yakala
      const remMatch = msg.match(/(\d+)\s*saniye/);
      if (remMatch) setTicketCooldown(parseInt(remMatch[1], 10));
    } finally {
      setIsLoading(false);
    }
  };

  // ── Swipe desteği ────────────────────────────────────────────────────────
  const handleTouchStart = (e) => setTouchStartX(e.touches[0].clientX);
  const handleTouchEnd = (e) => {
    if (touchStartX === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX;
    if (deltaX < -60 && currentView === 'welcome') setShowRules(true);
    else if (deltaX > 60) setShowRules(false);
    setTouchStartX(null);
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div
      className="mobile-app-container"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="bg-bloom"></div>

      {bees.map((bee) => (
        <span
          key={bee.id}
          className="flying-bee"
          style={{
            left: bee.left,
            top: bee.top,
            animationDelay: bee.delay,
            animationDuration: bee.duration,
          }}
        >
          🐝
        </span>
      ))}

      <div
        className="app-card"
        style={{
          justifyContent: 'center',
          position: 'relative',
          background: 'transparent',
          border: 'none',
          boxShadow: 'none',
        }}
      >
        {/* Dil seçici */}
        <div className="lang-toggle-container">
          <button
            className={`lang-btn ${language === 'tr' ? 'active' : ''}`}
            onClick={() => setLanguage('tr')}
          >
            TR
          </button>
          <button
            className={`lang-btn ${language === 'en' ? 'active' : ''}`}
            onClick={() => setLanguage('en')}
          >
            EN
          </button>
        </div>

        {/* Marka başlığı */}
        <div className="brand-title" style={{ color: '#fff' }}>
          {t('brandTitle')}{' '}
          <span style={{ color: 'var(--bee-yellow)' }}>{t('brandSpan')}</span>
        </div>
        <Typewriter
          phrases={[
            'Scan. Link. Explore.',
            'Scan. Buzz. Explore.',
            'Link the Hive',
            'Follow the Buzz',
            'Stay in the Hive',
            'Every Scan Leads Forward',
          ]}
        />

        {/* ── Hata mesajı alanı ── */}
        {errorMessage && (
          <div
            style={{
              color: '#ff6b6b',
              fontSize: '0.85rem',
              textAlign: 'center',
              marginBottom: '10px',
              fontWeight: '600',
              background: 'rgba(255,59,48,0.1)',
              border: '1px solid rgba(255,59,48,0.3)',
              borderRadius: '8px',
              padding: '10px 14px',
            }}
          >
            {errorMessage}
          </div>
        )}

        {/* ── KARŞILAMA ekranı ── */}
        {currentView === 'welcome' && (
          <>
            <div className="rotating-icon-container">
              <span key={iconIndex} className="rotating-icon">
                {icons[iconIndex]}
              </span>
            </div>

            <div
              style={{
                marginTop: '20px',
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: '15px',
              }}
            >
              {isInstallable && (
                <button onClick={handleInstallClick} className="btn-dashed">
                  <span style={{ fontSize: '1.4rem' }}>📲</span>{' '}
                  {t('installApp')}
                </button>
              )}

              <button
                className="btn-glow btn-yellow-solid"
                onClick={() => setCurrentView('register')}
              >
                {t('joinGame')}
              </button>

              <button
                className="btn-glow"
                onClick={() => setCurrentView('login')}
              >
                {t('login')}
              </button>
            </div>
          </>
        )}

        {/* ── KAYIT formu ── */}
        {currentView === 'register' && (
          <form
            onSubmit={handleRegister}
            style={{ width: '100%', zIndex: 10 }}
          >
            <input
              type="email"
              placeholder={t('emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              type="text"
              placeholder={t('usernamePlaceholder')}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <input
              type="password"
              placeholder={t('passwordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                marginBottom: '15px',
                padding: '0 5px',
              }}
            >
              <input
                type="checkbox"
                id="rules"
                checked={rulesAccepted}
                onChange={(e) => setRulesAccepted(e.target.checked)}
                style={{ width: 'auto', marginBottom: 0, cursor: 'pointer' }}
              />
              <label
                htmlFor="rules"
                style={{
                  color: '#ccc',
                  fontSize: '0.85rem',
                  flex: 1,
                  textAlign: 'left',
                  cursor: 'pointer',
                  lineHeight: '1.4',
                }}
              >
                <span
                  onClick={(e) => {
                    e.preventDefault();
                    setShowRules(true);
                  }}
                  style={{ color: '#FFC107', textDecoration: 'underline' }}
                >
                  {language === 'tr' ? 'Kovan kurallarını' : 'Hive rules'}
                </span>{' '}
                {language === 'tr'
                  ? 'okudum ve kabul ediyorum.'
                  : 'read and accepted.'}
              </label>
            </div>

            <button type="submit" disabled={isLoading}>
              {isLoading ? t('connecting') : t('register')}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setCurrentView('welcome')}
            >
              {t('cancel')}
            </button>
          </form>
        )}

        {/* ── KOD DOĞRULAMA ekranı ── */}
        {currentView === 'verify' && (
          <form
            onSubmit={handleVerifyCode}
            style={{ width: '100%', zIndex: 10 }}
          >
            <div
              style={{ textAlign: 'center', fontSize: '3rem', marginBottom: '10px' }}
            >
              ✉️
            </div>
            <p
              style={{
                textAlign: 'center',
                fontSize: '0.9rem',
                color: '#ccc',
                marginBottom: '20px',
                lineHeight: '1.5',
              }}
            >
              {language === 'tr' ? (
                <>
                  <strong style={{ color: 'var(--bee-yellow)' }}>
                    {pendingEmail}
                  </strong>{' '}
                  adresine{' '}
                  <strong style={{ color: 'var(--bee-yellow)' }}>6 haneli</strong>{' '}
                  bir doğrulama kodu gönderdik. Oyuna başlamak için kodu
                  aşağıya giriniz.
                </>
              ) : (
                <>
                  We sent a{' '}
                  <strong style={{ color: 'var(--bee-yellow)' }}>6-digit</strong>{' '}
                  verification code to{' '}
                  <strong style={{ color: 'var(--bee-yellow)' }}>
                    {pendingEmail}
                  </strong>
                  . Enter it below to start the game.
                </>
              )}
            </p>

            <input
              type="text"
              inputMode="numeric"
              maxLength="6"
              placeholder={language === 'tr' ? '6 Haneli Kod' : '6-Digit Code'}
              value={verificationCode}
              onChange={(e) =>
                setVerificationCode(e.target.value.replace(/\D/g, ''))
              }
              style={{
                textAlign: 'center',
                fontSize: '1.5rem',
                letterSpacing: '8px',
                fontWeight: '900',
                backgroundColor: 'rgba(255, 193, 7, 0.1)',
                color: 'var(--bee-yellow)',
                borderColor: 'var(--bee-yellow)',
              }}
            />

            <button
              type="submit"
              disabled={isLoading || verificationCode.length !== 6}
            >
              {isLoading
                ? language === 'tr'
                  ? 'Doğrulanıyor...'
                  : 'Verifying...'
                : language === 'tr'
                ? 'KODU DOĞRULA VE BAŞLA'
                : 'VERIFY & START'}
            </button>

            <button
              type="button"
              className="btn-secondary"
              onClick={() => setCurrentView('register')}
            >
              {t('cancel')}
            </button>
          </form>
        )}

        {/* ── GİRİŞ formu ── */}
        {currentView === 'login' && (
          <form
            onSubmit={handleLogin}
            style={{ width: '100%', zIndex: 10 }}
          >
            {successMessage && (
              <div
                style={{
                  background: 'rgba(76, 217, 100, 0.12)',
                  border: '1.5px solid rgba(76, 217, 100, 0.5)',
                  borderRadius: '12px',
                  padding: '12px 16px',
                  marginBottom: '12px',
                  color: '#4cd964',
                  fontWeight: '700',
                  textAlign: 'center',
                  fontSize: '0.95rem',
                }}
              >
                ✅ {successMessage}
              </div>
            )}
            <input
              type="text"
              placeholder={t('usernamePlaceholder')}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <input
              type="password"
              placeholder={t('passwordLoginPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            {lockoutSeconds > 0 ? (
              <div
                style={{
                  background: 'rgba(255,59,48,0.12)',
                  border: '1.5px solid rgba(255,59,48,0.5)',
                  borderRadius: '12px',
                  padding: '14px 16px',
                  marginBottom: '12px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '1.5rem', marginBottom: '4px' }}>⛔</div>
                <div
                  style={{
                    color: '#ff6b6b',
                    fontWeight: '700',
                    fontSize: '0.95rem',
                    marginBottom: '6px',
                  }}
                >
                  {lastLoginError ||
                    (language === 'tr'
                      ? 'Çok fazla hatalı giriş!'
                      : 'Too many failed attempts!')}
                </div>
                <div
                  style={{
                    color: '#fff',
                    fontSize: '1.6rem',
                    fontWeight: '900',
                    letterSpacing: '2px',
                    marginBottom: '6px',
                  }}
                >
                  {lockoutSeconds}{' '}
                  {language === 'tr' ? 'saniye' : 'seconds'}
                </div>
                <div
                  style={{
                    color: '#ccc',
                    fontSize: '0.78rem',
                    marginBottom: '10px',
                  }}
                >
                  {language === 'tr'
                    ? 'Şifrenizi hatırlamıyorsanız;'
                    : 'If you forgot your password;'}
                </div>
                <span
                  onClick={() => setCurrentView('forgot')}
                  style={{
                    color: '#FFC107',
                    fontSize: '0.85rem',
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    fontWeight: '600',
                  }}
                >
                  {t('forgotPassword')} →
                </span>
              </div>
            ) : (
              <>
                {lastLoginError && (
                  <div
                    style={{
                      color: '#ff6b6b',
                      fontSize: '0.85rem',
                      textAlign: 'center',
                      marginBottom: '10px',
                      fontWeight: '600',
                    }}
                  >
                    {lastLoginError}
                  </div>
                )}
                <button type="submit" disabled={isLoading}>
                  {isLoading ? t('loggingIn') : t('login')}
                </button>
                <div style={{ textAlign: 'center', margin: '10px 0' }}>
                  <span
                    onClick={() => setCurrentView('forgot')}
                    style={{
                      color: '#FFC107',
                      fontSize: '0.9rem',
                      textDecoration: 'underline',
                      cursor: 'pointer',
                    }}
                  >
                    {t('forgotPassword')}
                  </span>
                </div>
              </>
            )}

            <button
              type="button"
              className="btn-secondary"
              onClick={() => { setSuccessMessage(''); setCurrentView('welcome'); }}
            >
              {t('cancel')}
            </button>
          </form>
        )}

        {/* ── ŞİFRE SIFIRLAMA formu ── */}
        {currentView === 'forgot' && (
          <form
            onSubmit={handleForgotPassword}
            style={{ width: '100%', zIndex: 10 }}
          >
            <p
              style={{
                textAlign: 'center',
                fontSize: '0.85rem',
                color: '#ccc',
                marginBottom: '15px',
              }}
            >
              {t('forgotPasswordDesc')}
            </p>
            <input
              type="text"
              placeholder={t('usernamePlaceholder')}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <input
              type="email"
              placeholder={t('emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button type="submit" disabled={isLoading}>
              {isLoading ? t('sending') : t('sendReset')}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setCurrentView('login')}
            >
              {t('goBack')}
            </button>
          </form>
        )}

        {/* ── DESTEK TALEBİ formu ── */}
        {currentView === 'ticket' && (
          <form
            onSubmit={handleSubmitTicket}
            style={{ width: '100%', zIndex: 10 }}
          >
            <p
              style={{
                textAlign: 'center',
                fontSize: '0.85rem',
                color: '#ccc',
                marginBottom: '15px',
              }}
            >
              {t('ticketDesc')}
            </p>
            <input
              type="email"
              placeholder={t('emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              type="text"
              placeholder={t('ticketSubject')}
              value={ticketSubject}
              onChange={(e) => setTicketSubject(e.target.value)}
            />
            <textarea
              placeholder={t('ticketMessage')}
              value={ticketMessage}
              onChange={(e) => setTicketMessage(e.target.value)}
              style={{
                boxSizing: 'border-box',
                width: '100%',
                padding: '16px',
                marginBottom: '12px',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '2px solid transparent',
                borderRadius: '12px',
                color: 'white',
                fontFamily: 'inherit',
                resize: 'vertical',
                minHeight: '100px',
                outline: 'none',
              }}
              onFocus={(e) => (e.target.style.borderColor = 'var(--bee-yellow)')}
              onBlur={(e) => (e.target.style.borderColor = 'transparent')}
            />
            <button type="submit" disabled={isLoading}>
              {isLoading ? t('sending') : t('sendTicket')}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setCurrentView('welcome')}
            >
              {t('cancel')}
            </button>
          </form>
        )}
      </div>

      {/* ── YARDIM butonu ── */}
      {currentView !== 'ticket' && !showRules && (
        <button
          onClick={() => ticketCooldown <= 0 && setCurrentView('ticket')}
          disabled={ticketCooldown > 0}
          className="btn-ticket"
          style={{
            opacity: ticketCooldown > 0 ? 0.6 : 1,
            filter: ticketCooldown > 0 ? 'grayscale(1)' : 'none',
            cursor: ticketCooldown > 0 ? 'not-allowed' : 'pointer',
            pointerEvents: ticketCooldown > 0 ? 'none' : 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          ❔{' '}
          {ticketCooldown > 0
            ? `${ticketCooldown}s`
            : language === 'tr'
            ? 'Yardım'
            : 'Help'}
        </button>
      )}

      {/* ── KURALLAR modalı ── */}
      {showRules && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: '#f5f5f5',
            color: '#111',
            padding: '40px 25px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <h2
            style={{
              textAlign: 'center',
              fontWeight: '900',
              borderBottom: '2px solid #111',
              paddingBottom: '10px',
              marginBottom: '20px',
              fontFamily: 'serif',
            }}
          >
            {language === 'tr'
              ? 'RESMİ OYUN KURALLARI VE ŞARTLAR'
              : 'OFFICIAL GAME RULES & TERMS'}
          </h2>

          <div
            style={{
              flex: 1,
              fontFamily: 'serif',
              fontSize: '0.95rem',
              lineHeight: '1.6',
              textAlign: 'justify',
              color: '#333',
            }}
          >
            <p style={{ marginBottom: '12px' }}>
              <strong>
                {language === 'tr' ? '1. Katılım Şartları:' : '1. Participation Terms:'}
              </strong>{' '}
              {language === 'tr'
                ? 'Etkinliğe yalnızca üniversitemiz aktif öğrencileri katılabilir. Kayıt sırasında kullanılan öğrenci e-posta adreslerinin doğrulanması zorunludur.'
                : 'Only active students of our university can participate. Verification of the student email addresses used during registration is mandatory.'}
            </p>
            <p style={{ marginBottom: '12px' }}>
              <strong>
                {language === 'tr' ? '2. Oyun Alanı:' : '2. Play Area:'}
              </strong>{' '}
              {language === 'tr'
                ? 'Tüm hedefler ve QR kodlar kampüs sınırları içerisinde, güvenli alanlara yerleştirilmiştir. Güvenlik şeridi çekilmiş veya tehlikeli bölgelere girmek kesinlikle yasaktır.'
                : 'All targets and QR codes are placed in safe areas within the campus borders. Entering cordoned-off or dangerous areas is strictly prohibited.'}
            </p>
            <p style={{ marginBottom: '12px' }}>
              <strong>
                {language === 'tr' ? '3. Adil Oyun (Fair Play):' : '3. Fair Play:'}
              </strong>{' '}
              {language === 'tr'
                ? 'Fiziksel materyallere zarar vermek, yerini değiştirmek veya kopyalamak kesin bir diskalifiye sebebidir. Otomasyon, bot, sahte konum veya çoklu hesap kullanımı anında kalıcı uzaklaştırma (ban) ile sonuçlanır.'
                : 'Damaging, displacing, or copying physical materials is a direct cause for disqualification. Automation, bots, fake locations, or multi-account usage instantly result in a permanent ban.'}
            </p>
            <p style={{ marginBottom: '12px' }}>
              <strong>
                {language === 'tr'
                  ? '4. Ödüller ve Hak İddiası:'
                  : '4. Rewards and Claiming:'}
              </strong>{' '}
              {language === 'tr'
                ? 'Liderlik tablosundaki anlık sıralama nihai değildir. Etkinlik bitiminde sistem logları incelendikten sonra kurallara uyduğu kesinleşen oyuncular ödül almaya hak kazanır. Ödül teslimatında öğrenci kimliği ibrazı zorunludur.'
                : 'The instant ranking on the leaderboard is not final. At the end of the event, after system logs are reviewed, players proven to have followed the rules are entitled to rewards. Showing a student ID is mandatory during prize delivery.'}
            </p>
            <p style={{ marginBottom: '0' }}>
              <strong>
                {language === 'tr'
                  ? '5. Sorumluluk Reddi:'
                  : '5. Disclaimer of Liability:'}
              </strong>{' '}
              {language === 'tr'
                ? 'Etkinlik sırasında dikkatsizlik sonucu doğabilecek kişisel yaralanma, kaza veya şahsi eşya kayıplarından organizasyon komitesi sorumlu tutulamaz.'
                : 'The organizing committee cannot be held responsible for personal injuries, accidents, or loss of personal belongings resulting from carelessness during the event.'}
            </p>
          </div>

          <div style={{ textAlign: 'center', marginTop: '20px' }}>
            <button
              onClick={() => window.print()}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#666',
                textDecoration: 'underline',
                fontSize: '0.8rem',
                padding: '10px',
                fontWeight: 'bold',
                cursor: 'pointer',
              }}
            >
              {language === 'tr'
                ? 'Kuralları PDF Olarak Kaydet / Yazdır'
                : 'Save as PDF / Print Rules'}
            </button>
          </div>

          <button
            onClick={() => setShowRules(false)}
            style={{
              marginTop: '20px',
              backgroundColor: '#111',
              color: '#fff',
              borderRadius: '8px',
              padding: '15px',
              fontWeight: 'bold',
            }}
          >
            {language === 'tr' ? 'KABUL ET VE KAPAT' : 'ACCEPT AND CLOSE'}
          </button>
        </div>
      )}
    </div>
  );
}

export default Welcome;
const fs = require('fs');
const refPath = '/Users/tunaeser/Downloads/proje-ENSON!!!-3/src/pages/Welcome.jsx';
const targetPath = '/Users/tunaeser/Downloads/project-bee-main/src/pages/Welcome.jsx';

let refCode = fs.readFileSync(refPath, 'utf8');

refCode = refCode.replace(
  "import { useLanguage } from '../contexts/LanguageContext';",
  "import { useLanguage } from '../contexts/LanguageContext';\nimport { httpsCallable, getFunctions } from 'firebase/functions';"
);

refCode = refCode.replace(
  "const { language, setLanguage, t } = useLanguage();",
  `const { language, setLanguage, t } = useLanguage();
  const functions = getFunctions();
  const registerUser = httpsCallable(functions, 'registerUser');
  const verifyAndCreateUser = httpsCallable(functions, 'verifyAndCreateUser');
  const submitTicket = httpsCallable(functions, 'submitTicket');`
);

const handleRegisterReplacement = `const handleRegister = async (e) => {
    e.preventDefault();

    if (!rulesAccepted) return alert(language === 'tr' ? 'Kayıt olmak için kuralları okuyup kabul etmelisiniz!' : 'You must accept the rules to register!');

    const status = getLockoutStatus('register');
    if (status.blockedUntil > 0) {
      const remaining = Math.ceil((status.blockedUntil - Date.now()) / 1000);
      return alert(language === 'tr' ? \`Çok fazla deneme! \${remaining} saniye bekleyin.\` : \`Too many attempts! Wait \${remaining} seconds.\`);
    }

    if (localStorage.getItem('isDeviceBanned') === 'true') return alert(language === 'tr' ? "Bu cihazdan Kovan'a erişim kalıcı olarak engellenmiştir! 🚫" : "Access from this device is permanently banned! 🚫");

    const trimmedUser = username.trim();
    const trimmedPass = password.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedUser || !trimmedPass || !trimmedEmail) return alert(language === 'tr' ? 'Tüm alanları doldurmalısın.' : 'Please fill all fields.');
    if (!emailRegex.test(trimmedEmail)) return alert(language === 'tr' ? 'Lütfen geçerli bir öğrenci maili girin (Örn: c2428033@student.cankaya.edu.tr)' : 'Please enter a valid student email.');
    if (hasRepeatingDigits(trimmedEmail)) return alert(language === 'tr' ? 'Geçersiz mail adresi!' : 'Invalid email address!');
    if (trimmedPass.length < 6) return alert(language === 'tr' ? 'Şifre en az 6 karakter olmalıdır.' : 'Password must be at least 6 characters.');
    if (containsProfanity(trimmedUser)) return alert(language === 'tr' ? 'Kullanıcı adı uygunsuz kelime içeriyor.' : 'Username contains inappropriate words.');

    setIsLoading(true);
    try {
      const result = await registerUser({ email: trimmedEmail, username: trimmedUser, password: trimmedPass });
      if (result.data.success) {
        setPendingUser({ email: trimmedEmail, username: trimmedUser, password: trimmedPass });
        setVerificationCode('');
        setCurrentView('verify'); // Kod girme ekranına geç
      }
    } catch (error) {
      if (error.message.includes('resource-exhausted')) {
         recordRateLimitAttempt('register');
      }
      alert(error.message || 'Bağlantı hatası.');
    } finally {
      setIsLoading(false);
    }
  };`;

const hrStart = refCode.indexOf('const handleRegister = async (e) => {');
const hrEnd = refCode.indexOf('// 2. ADIM: Ekrana Girilen Kodu Doğrulama');
refCode = refCode.substring(0, hrStart) + handleRegisterReplacement + '\n\n  ' + refCode.substring(hrEnd);

const handleVerifyCodeReplacement = `const handleVerifyCode = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const result = await verifyAndCreateUser({ email: pendingUser.email, code: verificationCode });
      if (result.data.success) {
        // Otomatik giriş yap (Client-side)
        await signInWithEmailAndPassword(auth, pendingUser.email, pendingUser.password);
        localStorage.setItem('currentPlayer', result.data.username);
        clearRateLimit('register');
        navigate('/scan');
      }
    } catch (error) {
       alert(error.message || (language === 'tr' ? 'Doğrulama başarısız!' : 'Verification failed!'));
    } finally {
      setIsLoading(false);
    }
  };`;

const hvcStart = refCode.indexOf('const handleVerifyCode = async (e) => {');
const hvcEnd = refCode.indexOf('const handleLogin = async (e) => {');
refCode = refCode.substring(0, hvcStart) + handleVerifyCodeReplacement + '\n\n  ' + refCode.substring(hvcEnd);

const handleLoginReplacement = `const handleLogin = async (e) => {
    e.preventDefault();

    const status = getLockoutStatus('login');
    if (status.blockedUntil > 0) {
      setLockoutSeconds(Math.ceil((status.blockedUntil - Date.now()) / 1000));
      setLastLoginError(status.lastError);
      return;
    }

    setLastLoginError('');
    if (localStorage.getItem('isDeviceBanned') === 'true') return alert(language === 'tr' ? "Bu cihazdan erişim kalıcı olarak engellenmiştir! 🚫" : "Access from this device is permanently banned! 🚫");

    setIsLoading(true);
    try {
      const trimmedUser = username.trim();
      const trimmedPass = password.trim();
      
      const userCredential = await signInWithEmailAndPassword(auth, trimmedUser, trimmedPass);
      const uid = userCredential.user.uid;
      const uidSnapshot = await get(ref(db, \`uids/\${uid}\`));
      
      if (uidSnapshot.exists()) {
        const fetchedUsername = uidSnapshot.val().username;
        
        const playerSnap = await get(ref(db, \`players/\${fetchedUsername}\`));
        if (playerSnap.exists() && playerSnap.val().banned) {
           alert(language === 'tr' ? 'Hesabınız kovan kurallarını ihlal ettiği için engellenmiştir.' : 'Your account has been banned for violating the rules.');
           setIsLoading(false); return;
        }

        localStorage.setItem('currentPlayer', fetchedUsername);
        clearRateLimit('login');
        setLastLoginError('');
        navigate('/scan');
      } else {
        throw new Error("Kullanıcı kaydı bulunamadı.");
      }
    } catch (error) {
      const errMsg = language === 'tr' ? 'Hatalı e-posta veya şifre!' : 'Incorrect email or password!';
      const bUntil = recordRateLimitAttempt('login', errMsg);
      if (bUntil > 0) {
        const rem = Math.ceil((bUntil - Date.now()) / 1000);
        setLockoutSeconds(rem > 0 ? rem : 0);
      } else {
         alert(errMsg);
      }
      setIsLoading(false);
    }
  };`;

const hlStart = refCode.indexOf('const handleLogin = async (e) => {');
const hlEnd = refCode.indexOf('const handleForgotPassword = async (e) => {');
refCode = refCode.substring(0, hlStart) + handleLoginReplacement + '\n\n  ' + refCode.substring(hlEnd);

const handleSubmitTicketReplacement = `const handleSubmitTicket = async (e) => {
    e.preventDefault();

    const now = Date.now();
    const lastTicketTime = parseInt(localStorage.getItem('last_ticket_time') || '0');
    if (now - lastTicketTime < 60000) {
      const remaining = Math.ceil((60000 - (now - lastTicketTime)) / 1000);
      alert(language === 'tr' 
        ? \`Lütfen yeni bir talep göndermek için \${remaining} saniye bekleyiniz.\` 
        : \`Please wait \${remaining} seconds before sending another ticket.\`);
      return;
    }

    const trimmedEmail = email.trim();
    const trimmedSubject = ticketSubject.trim();
    const trimmedMessage = ticketMessage.trim();

    if (!trimmedEmail || !trimmedSubject || !trimmedMessage) {
      alert(language === 'tr' ? 'Lütfen e-posta, konu ve mesaj alanlarını eksiksiz doldurunuz.' : 'Please fill all fields.');
      return;
    }

    setIsLoading(true);
    try {
      const result = await submitTicket({ email: trimmedEmail, subject: trimmedSubject, message: trimmedMessage });
      if (result.data.success) {
        localStorage.setItem('last_ticket_time', now.toString());
        alert(language === 'tr' ? 'Talebiniz başarıyla alındı. En kısa sürede incelenecektir!' : 'Your ticket has been received successfully!');
        setCurrentView('welcome');
        setTicketSubject(''); setTicketMessage(''); setEmail('');
      }
    } catch (error) {
      alert(language === 'tr' ? 'Hata: Destek talebi gönderilemedi.' : 'Error: Could not send ticket.');
    } finally {
      setIsLoading(false);
    }
  };`;

const htStart = refCode.indexOf('const handleSubmitTicket = async (e) => {');
const htEnd = refCode.indexOf('const handleTouchStart = (e) => {');
refCode = refCode.substring(0, htStart) + handleSubmitTicketReplacement + '\n\n  ' + refCode.substring(htEnd);

fs.writeFileSync(targetPath, refCode);
console.log("Welcome.jsx merge completed successfully.");

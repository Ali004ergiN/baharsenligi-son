import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ref, onValue } from 'firebase/database';
import { db } from '../services/firebase';
import { useLanguage } from '../contexts/LanguageContext';
// Yeni oluşturduğumuz API servisini içe aktarıyoruz
import { processQRScan } from '../services/profileApi';

const StatCard = ({ icon, label, value, subtext, highlight }) => (
  <div style={{
    background: highlight
      ? 'linear-gradient(135deg, rgba(255, 193, 7, 0.18) 0%, rgba(255, 193, 7, 0.04) 100%)'
      : 'rgba(255, 255, 255, 0.03)',
    border: highlight
      ? '1.5px solid rgba(255, 193, 7, 0.5)'
      : '1px solid rgba(255, 193, 7, 0.15)',
    borderRadius: '14px',
    padding: '14px 10px',
    textAlign: 'center',
    boxShadow: highlight ? '0 4px 20px rgba(255, 193, 7, 0.15)' : 'none',
    minWidth: 0,
    overflow: 'hidden'
  }}>
    <div style={{ fontSize: '1.6rem', marginBottom: '4px' }}>{icon}</div>
    <div style={{ fontSize: '0.62rem', color: '#aaa', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
      {label}
    </div>
    <div style={{ fontSize: '1.4rem', color: highlight ? 'var(--bee-yellow)' : 'white', fontWeight: '900', lineHeight: 1, wordBreak: 'break-word' }}>
      {value}
    </div>
    {subtext && (
      <div style={{ fontSize: '0.62rem', color: '#888', marginTop: '4px', fontWeight: '600' }}>
        {subtext}
      </div>
    )}
  </div>
);

const getFirstChar = (str) => {
  if (!str) return '?';
  const arr = Array.from(str.trim());
  return (arr[0] || '?').toUpperCase();
};

function Profile() {
  const { language, t } = useLanguage();
  const navigate = useNavigate();

  const [playerData, setPlayerData] = useState(null);
  const [totalLogos, setTotalLogos] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const currentUser = localStorage.getItem('currentPlayer');

  useEffect(() => {
    if (!currentUser) {
      navigate('/');
      return;
    }

    // Gerçek zamanlı oyuncu verisi takibi[cite: 3]
    const playerRef = ref(db, `players/${currentUser}`);
    const unsubPlayer = onValue(playerRef, (snap) => {
      const data = snap.val();
      setPlayerData(data);
      setIsLoading(false);
    });

    // Toplam aktif logo sayısı takibi[cite: 3]
    const activeCodesRef = ref(db, 'MetaData/activeValidCodes');
    const unsubActiveCodes = onValue(activeCodesRef, (snap) => {
      const val = snap.val();
      if (typeof val === 'number') {
        setTotalLogos(val);
      } else if (typeof val === 'string') {
        setTotalLogos(parseInt(val, 10) || 0);
      } else if (val && typeof val === 'object') {
        setTotalLogos(Object.keys(val).length);
      } else {
        setTotalLogos(0);
      }
    });

    return () => {
      unsubPlayer();
      unsubActiveCodes();
    };
  }, [currentUser, navigate]);

  // Örnek: Eğer profil sayfasında manuel bir test butonu veya 
  // özel bir tetikleyici istersen API'yi böyle kullanabilirsin:
  const handleManualScanTest = async (codeId) => {
    const result = await processQRScan(codeId); // api.js kullanımı
    if (result.success) {
      console.log("Başarıyla işlendi:", result.data.message);
    } else {
      console.error("Hata:", result.error);
    }
  };

  if (isLoading || !playerData) {
    return (
      <div className="mobile-app-container">
        <div className="app-card">
          <div style={{ display: 'flex', flex: 1, justifyContent: 'center', alignItems: 'center', color: 'var(--bee-yellow)', fontWeight: '700', letterSpacing: '1px' }}>
            🐝 {t('loadingProfile')}
          </div>
        </div>
      </div>
    );
  }

  // Veri hazırlama[cite: 3]
  const scanDetails = playerData.scanDetails ? (Array.isArray(playerData.scanDetails) ? playerData.scanDetails : Object.values(playerData.scanDetails)) : [];
  const scans = scanDetails;
  const totalScore = playerData.totalScore || 0;
  const streak = playerData.streak || 0;
  const maxStreak = playerData.maxStreak || streak;
  const email = playerData.email || '';
  const avatarLetter = getFirstChar(currentUser);

  return (
    <div className="mobile-app-container">
      <div className="app-card">

        {/* HEADER */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', marginTop: '15px', marginBottom: '20px', flexShrink: 0 }}>
          <button
            onClick={() => navigate('/scan')}
            style={{ position: 'absolute', left: 0, width: '45px', height: '45px', borderRadius: '50%', backgroundColor: 'rgba(255, 193, 7, 0.1)', border: '2px solid rgba(255, 193, 7, 0.4)', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 0, margin: 0, cursor: 'pointer' }}
            aria-label="back"
          >
            <span style={{ fontSize: '1.4rem', color: 'var(--bee-yellow)', fontWeight: '900' }}>←</span>
          </button>
          <h2 style={{ margin: 0, fontSize: '1.6rem', textTransform: 'uppercase', letterSpacing: '2px', fontWeight: '900' }}>
            <span style={{ color: 'white', textShadow: '0 0 15px rgba(255, 255, 255, 0.4)' }}>
              {(t('profileTitle').split(' ')[0] || '').toUpperCase()}
            </span>
            <span style={{ color: 'var(--bee-yellow)', textShadow: '0 0 15px rgba(255, 193, 7, 0.6)' }}>
              {' ' + (t('profileTitle').split(' ').slice(1).join(' ') || '').toUpperCase()}
            </span>
          </h2>
        </div>

        {/* AVATAR BÖLÜMÜ */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '22px', flexShrink: 0 }}>
          <div style={{ width: '110px', height: '110px', display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '14px', position: 'relative' }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'linear-gradient(135deg, var(--bee-yellow) 0%, #ffa000 100%)', boxShadow: '0 0 30px rgba(255, 193, 7, 0.6)' }} />
            <div style={{ position: 'absolute', inset: '5px', borderRadius: '50%', background: 'linear-gradient(135deg, #fff8d6 0%, var(--bee-yellow) 100%)', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
              <span style={{ fontSize: '3.2rem', fontWeight: '900', color: '#000', textShadow: '0 2px 4px rgba(0,0,0,0.15)' }}>
                {avatarLetter}
              </span>
            </div>
          </div>
          {email && <p style={{ margin: '4px 0 0 0', fontSize: '0.72rem', color: '#888', letterSpacing: '0.5px', textAlign: 'center' }}>{email}</p>}
          <div style={{ marginTop: '10px', padding: '4px 14px', backgroundColor: 'rgba(255, 193, 7, 0.1)', border: '1px solid rgba(255, 193, 7, 0.3)', borderRadius: '20px', fontSize: '0.68rem', color: 'var(--bee-yellow)', fontWeight: '700', letterSpacing: '1px', textTransform: 'uppercase' }}>
            🐝 {t('memberSinceLabel')}
          </div>
        </div>

        {/* İSTATİSTİK KARTLARI */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '18px', flexShrink: 0 }}>
          <StatCard icon="🏆" label={t('totalScoreLabel')} value={totalScore} highlight={true} />
          <StatCard icon="🔥" label={t('streakBest')} value={streak} subtext={`${t('best')} ${maxStreak}`} />
        </div>

        {/* İLERLEME ÇUBUĞU[cite: 3] */}
        <div style={{ backgroundColor: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 193, 7, 0.15)', borderRadius: '16px', padding: '18px', marginBottom: '16px', flexShrink: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', fontSize: '0.9rem', fontWeight: '900' }}>
            <span style={{ color: '#ccc', textTransform: 'uppercase', letterSpacing: '1px' }}>{t('collectedLogos')}</span>
            <span style={{ color: 'var(--bee-yellow)' }}>{scans.length} / {totalLogos}</span>
          </div>
          <div style={{ width: '100%', height: '14px', backgroundColor: 'rgba(255, 255, 255, 0.1)', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{
              width: `${totalLogos > 0 ? Math.min((scans.length / totalLogos) * 100, 100) : 0}%`,
              height: '100%',
              backgroundColor: 'var(--bee-yellow)',
              borderRadius: '10px',
              transition: 'width 0.5s ease-out',
              boxShadow: '0 0 10px rgba(255, 193, 7, 0.4)'
            }} />
          </div>
        </div>

        <div style={{ height: '20px', flexShrink: 0 }} />
      </div>
    </div>
  );
}

export default Profile;
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../services/firebase';
import BackButton from '../components/BackButton';
import { useLanguage } from '../contexts/LanguageContext';
import { leaderboardApi } from '../services/leaderboardApi';

function Leaderboard() {
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [playersList, setPlayersList] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Oturum kontrolü: Firebase Auth + localStorage'daki oyun-içi username.
  // Backend verifySession çağrısı gereksiz round-trip; auth.currentUser zaten
  // signInWithEmailAndPassword'dan beri canlı.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (!fbUser) {
        navigate('/');
        return;
      }
      const playerUsername = (localStorage.getItem('currentPlayer') || '').trim();
      if (!playerUsername) {
        navigate('/');
        return;
      }
      setCurrentUser({ uid: fbUser.uid, username: playerUsername });
    });
    return () => unsubscribe();
  }, [navigate]);

  // Sıralama tablosunu sunucudan çek
  const fetchLeaderboard = useCallback(async () => {
    if (!currentUser) return;

    try {
      setIsLoading(true);
      const data = await leaderboardApi.getLeaderboard();
      setPlayersList(data.players || []);
      setError(null);
    } catch (err) {
      console.error('getLeaderboard error:', err);
      setError(err.message || 'Sıralama tablosu alınamadı.');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    fetchLeaderboard();
  }, [fetchLeaderboard]);

  // Mevcut kullanıcının listedeki sırasını bul
  const currentUserIndex = playersList.findIndex(
    (p) => p.username === currentUser?.username
  );
  const currentUserData =
    currentUserIndex !== -1 ? playersList[currentUserIndex] : null;

  return (
    <div className="mobile-app-container">
      <div className="app-card">
        
        {/* Başlık ve Geri Butonu */}
        <div
          className="flex-fixed"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            marginTop: '20px',
            marginBottom: '15px',
            width: '100%',
          }}
        >
          <div style={{ flexShrink: 0 }}>
            <BackButton to="/scan" title="Tarayıcıya Dön" />
          </div>
          <div style={{ flex: 1, textAlign: 'center', minWidth: 0 }}>
            <div className="brand-title" style={{ margin: 0, marginBottom: '4px' }}>
              {t('hiveLeaderboard')} <span>{t('hiveLeaderboardSpan')}</span>
            </div>
            <div className="subtitle" style={{ margin: 0 }}>{t('mostLogos')}</div>
          </div>
          {/* Sağ tarafa hayalet boşluk — başlığın gerçekten ortalanması için */}
          <div style={{ width: '40px', flexShrink: 0 }} />
        </div>

        {/* Liste Alanı */}
        {isLoading ? (
          <div className="scrollable-list" style={{ justifyContent: 'center', alignItems: 'center', color: '#FFC107' }}>
            {t('loadingData')}
          </div>
        ) : error ? (
          <div className="scrollable-list" style={{ justifyContent: 'center', alignItems: 'center', color: '#ff4444', textAlign: 'center' }}>
            <p>{error}</p>
            <button className="btn-secondary" onClick={fetchLeaderboard}>
              {t('retry') || 'Tekrar dene'}
            </button>
          </div>
        ) : (
          <div className="scrollable-list">
            {playersList.length === 0 ? (
              <p style={{ textAlign: 'center', color: '#888' }}>{t('noBees')}</p>
            ) : (
              playersList.map((player) => {
                let rankClass = '';
                if (player.rank === 1) rankClass = 'rank-1';
                else if (player.rank === 2) rankClass = 'rank-2';
                else if (player.rank === 3) rankClass = 'rank-3';

                const isMe = player.username === currentUser?.username;

                return (
                  <div
                    key={player.username}
                    className={`leaderboard-item ${rankClass}`}
                    style={isMe ? { border: '2px solid var(--bee-yellow)', cursor: 'pointer' } : {}}
                    onClick={isMe ? () => navigate('/profile') : undefined}
                    role={isMe ? 'button' : undefined}
                  >
                    <div className="player-info">
                      <span className="rank-number">
                        {player.rank === 1 ? '👑' : player.rank}
                      </span>
                      {/* displayName sunucu tarafından kısaltılmış olarak gelir */}
                      <span className="player-name">
                        {player.displayName} {isMe && t('you')}
                      </span>
                    </div>
                    <div className="player-score">{player.score}</div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Kullanıcının Kendi Sıralaması (Sticky Alt Panel) */}
        {!isLoading && currentUserData && (
          <div className="flex-fixed" style={{ 
            marginTop: '10px', 
            backgroundColor: 'rgba(255, 193, 7, 0.1)', 
            padding: '10px', 
            borderRadius: '10px', 
            border: '1px dashed var(--bee-yellow)' 
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: '700', color: 'var(--bee-yellow)' }}>
                {t('yourRank')} #{currentUserData.rank}
              </span>
              <span style={{ fontWeight: '900', background: 'var(--bee-yellow)', color: '#000', padding: '2px 10px', borderRadius: '10px' }}>
                {currentUserData.score} {t('points')}
              </span>
            </div>
          </div>
        )}

        {/* Alt Butonlar */}
        <div className="flex-fixed" style={{ marginTop: '15px' }}>
          <button
            className="btn-secondary"
            onClick={() => navigate('/scan')}
            style={{ marginTop: '7px', marginBottom: '20px' }}
          >
            {t('returnToRadar')}
          </button>
        </div>

      </div>
    </div>
  );
}

export default Leaderboard;
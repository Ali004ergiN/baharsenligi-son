import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import BackButton from '../components/BackButton';
import { useLanguage } from '../contexts/LanguageContext';
import { leaderboardApi } from '../services/leaderboardApi'; // Yeni API servisimiz

function Leaderboard() {
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [playersList, setPlayersList] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  /**
   * 1. Oturumu Sunucuda Doğrula
   * Firebase ID token'ı API servisi üzerinden backend'e gönderilir.
   */
  useEffect(() => {
    async function checkSession() {
      try {
        const userData = await leaderboardApi.verifySession();
        setCurrentUser(userData); // { uid, username }
      } catch (err) {
        console.error("Oturum doğrulama hatası:", err);
        navigate('/'); // Geçersiz oturumda ana sayfaya yönlendir
      }
    }

    checkSession();
  }, [navigate]);

  /**
   * 2. Sıralama Tablosunu Sunucudan Çek
   * Tüm sıralama, puan hesaplama ve isim kısaltma işlemleri backend'de (leaderboard.functions.js) yapılır.
   */
  const fetchLeaderboard = useCallback(async () => {
    if (!currentUser) return;

    try {
      setIsLoading(true);
      const data = await leaderboardApi.getLeaderboard();
      setPlayersList(data.players);
      setError(null);
    } catch (err) {
      setError(err.message);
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
        <div className="flex-fixed" style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
          <div style={{ position: 'absolute', left: 0, top: '15px' }}>
            <BackButton />
          </div>
          <div style={{ textAlign: 'center' }}>
            <div className="brand-title" style={{ marginTop: '20px', marginBottom: '7px' }}>
              {t('hiveLeaderboard')} <span>{t('hiveLeaderboardSpan')}</span>
            </div>
            <div className="subtitle">{t('mostLogos')}</div>
          </div>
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
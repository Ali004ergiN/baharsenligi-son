import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ref, onValue } from 'firebase/database'; 
import { db } from './services/firebase'; 
import Welcome from './pages/Welcome';
import Scanner from './pages/Scanner';
import Leaderboard from './pages/Leaderboard';
import MapPage from './pages/MapPage';
import Profile from './pages/Profile';
import { LanguageProvider } from './contexts/LanguageContext';

function App() {
  // 1. Durumlarımızı (State) tuttuğumuz değişkenler
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [isLoading, setIsLoading] = useState(true); 

  useEffect(() => {
    // Firebase'deki şalteri (maintenanceMode) dinliyoruz
    console.log("Firebase listener başlatılıyor, db path:", 'systemSettings/maintenanceMode');
    const sysRef = ref(db, 'systemSettings/maintenanceMode');
    const unsubscribe = onValue(sysRef, (snapshot) => {
      console.log("Firebase'den cevap geldi:", snapshot.val());
      if (snapshot.exists()) {
        setIsMaintenance(snapshot.val() === true);
      } else {
        setIsMaintenance(false); 
      }
      setIsLoading(false); 
    }, (error) => {
      console.error("Firebase bağlantı hatası detayları:", error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // 1. AŞAMA: EĞER FİREBASE CEVABI BEKLENİYORSA (Yükleme Ekranı)
  // Bu ekran sayesinde oyuncular arkadaki oyunu göremez ve hiçbir butona tıklayamaz.
  if (isLoading) {
    return (
      <div style={{
        width: '100vw',
        height: '100dvh',
        backgroundColor: '#f00',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        boxSizing: 'border-box'
      }}>
         {/* Arı konseptine uygun hafif yanıp sönen şık bir bekleme yazısı */}
         <div style={{ color: '#FFC107', fontSize: '1.2rem', fontWeight: 'bold', animation: 'pulse 1.5s infinite', fontFamily: 'Montserrat, sans-serif' }}>
            <style>{`
              @keyframes pulse {
                0% { opacity: 0.5; transform: scale(0.98); }
                50% { opacity: 1; transform: scale(1.02); }
                100% { opacity: 0.5; transform: scale(0.98); }
              }
            `}</style>
            Bağlantı Kuruluyor... 🐝
         </div>
      </div>
    );
  }

  // 2. AŞAMA: EĞER ŞALTER İNİKSE VE CEVAP GELDİYSE (Bakım Ekranı)
  if (isMaintenance) {
    return (
      <div style={{
        width: '100vw',
        height: '100dvh', 
        backgroundColor: '#000',
        color: '#FFC107', 
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: 'env(safe-area-inset-top)', 
        paddingBottom: 'env(safe-area-inset-bottom)', 
        boxSizing: 'border-box',
        textAlign: 'center',
        fontFamily: 'Montserrat, sans-serif'
      }}>
        <div style={{ fontSize: '4rem', marginBottom: '20px' }}>🛑</div>
        <h1 style={{ fontSize: '2rem', margin: '0 0 10px 0', fontWeight: '900' }}>SİSTEM BAKIMDA / THE SYSTEM IS IN MAINTENANCE</h1>
        <p style={{ fontSize: '1rem', color: '#aaa', maxWidth: '80%' }}>
          Kısa bir süreliğine teknik bakım molası verdik. Lütfen daha sonra tekrar deneyin. / Please try again later.
        </p>
      </div>
    );
  }

  // 3. AŞAMA: EĞER ŞALTER KALKIKSA VE CEVAP GELDİYSE (Normal Oyun Ekranı)
  return (
    <LanguageProvider>
      <Router>
        <div className="container">
          <Routes>
            <Route path="/" element={<Welcome />} />
            <Route path="/scan" element={<Scanner />} />
            <Route path="/leaderboard" element={<Leaderboard />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </div>
      </Router>
    </LanguageProvider>
  );
}

export default App;
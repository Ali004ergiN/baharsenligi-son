import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, ImageOverlay, Marker, useMapEvents, Rectangle, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { db } from '../services/firebase';
import { ref, onValue } from 'firebase/database';
import { useLanguage } from '../contexts/LanguageContext';
import mapImg from '../assets/map2.png';

const bounds = [[0, 0], [650, 1000]];

// Tek bir controller: fit + min zoom + max bounds + resize handling + map ref
const MapController = ({ onMap }) => {
  const map = useMap();

  // Map ref'i parent'a aktar
  useEffect(() => {
    if (onMap) onMap(map);
  }, [map, onMap]);

  useEffect(() => {
    // Ekrana göre minZoom + maxBounds hesaplayıp uygula, ardından fit yap
    const applyConstraints = () => {
      // Görüntüyü tam içine sığdıran zoom seviyesi (negatif olabilir)
      const fitZoom = map.getBoundsZoom(bounds, false, [12, 12]);

      // Kullanıcı bunun altına küçültemesin
      map.setMinZoom(fitZoom);

      // Pan sınırları: görsel kenarlarına %8 kadar nefes payı ver
      const padY = (bounds[1][0] - bounds[0][0]) * 0.08;
      const padX = (bounds[1][1] - bounds[0][1]) * 0.08;
      map.setMaxBounds([
        [bounds[0][0] - padY, bounds[0][1] - padX],
        [bounds[1][0] + padY, bounds[1][1] + padX],
      ]);

      // Şu anki zoom yeni minZoom'un altındaysa veya ilk yüklemeyse: fit
      if (map.getZoom() < fitZoom + 0.001) {
        map.fitBounds(bounds, { padding: [12, 12], animate: false });
      }

      // Container boyutu değişmişse (klavye açılması, vs.)
      map.invalidateSize({ animate: false });
    };

    // İlk uygulama — leaflet initial layout için bir frame bekle
    const initial = setTimeout(applyConstraints, 50);

    // Resize / orientation değişimi
    const onResize = () => {
      setTimeout(applyConstraints, 120);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    return () => {
      clearTimeout(initial);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [map]);

  return null;
};

const CoordLogger = () => {
  useMapEvents({
    click(e) {
      console.log('Coord:', [e.latlng.lat.toFixed(2), e.latlng.lng.toFixed(2)]);
    },
  });
  return null;
};

const createMarkerIcon = (emoji, isQuest = false) => {
  const coreClass = isQuest ? 'map-button-core quest-active' : 'map-button-core';
  const pulseClass = isQuest ? 'map-button-pulse quest-active-pulse' : 'map-button-pulse';
  return new L.DivIcon({
    html: `<div class="map-button-wrapper"><div class="${pulseClass}"></div><div class="${coreClass}">${emoji}</div></div>`,
    className: 'custom-map-marker',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });
};

// HUD Signal Panel
const HUDPanel = ({ activeQuestPoints, points, activeQuestsData, language, globalHint }) => {
  const [idx, setIdx] = useState(0);
  const signals = activeQuestPoints.map(id => ({ point: points.find(p => p.id === id), quest: activeQuestsData[id] })).filter(s => s.point);

  useEffect(() => {
    if (signals.length <= 1) return;
    const t = setInterval(() => setIdx(i => (i + 1) % signals.length), 3500);
    return () => clearInterval(t);
  }, [signals.length]);

  const hasSignal = signals.length > 0;
  const current = signals[idx % Math.max(signals.length, 1)];

  return (
    <div style={{
      position: 'absolute', top: '80px', left: '50%', transform: 'translateX(-50%)',
      zIndex: 1000, width: 'calc(100% - 32px)', maxWidth: '400px',
      background: 'rgba(5, 5, 15, 0.75)', backdropFilter: 'blur(16px)',
      border: hasSignal ? '1px solid rgba(196, 113, 237, 0.6)' : '1px solid rgba(255,193,7,0.3)',
      borderRadius: '16px', padding: '10px 16px',
      boxShadow: hasSignal ? '0 0 20px rgba(196,113,237,0.25), inset 0 0 20px rgba(196,113,237,0.05)' : '0 0 20px rgba(255,193,7,0.1)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div style={{
          width: '8px', height: '8px', borderRadius: '50%',
          background: hasSignal ? '#c471ed' : '#ffc107',
          boxShadow: hasSignal ? '0 0 8px #c471ed' : '0 0 8px #ffc107',
          animation: 'hudPulse 1.2s infinite',
          flexShrink: 0,
        }} />
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <div style={{ fontSize: '0.62rem', color: hasSignal ? '#c471ed' : '#ffc107', fontWeight: '800', letterSpacing: '1.5px', textTransform: 'uppercase' }}>
            {hasSignal ? (language === 'tr' ? '📡 Sinyal Tespit Edildi' : '📡 Signal Detected') : (language === 'tr' ? '📡 Sinyal Bekleniyor' : '📡 Awaiting Signal')}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.85)', fontWeight: '600', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: '2px' }}>
            {hasSignal
              ? `${current.point.icon} ${current.point.title} ${language === 'tr' ? 'bölgesinde aktif görev!' : 'area has active mission!'}`
              : (language === 'tr' ? 'Tüm bölgeler taranıyor...' : 'Scanning all zones...')}
          </div>
        </div>
        {hasSignal && signals.length > 1 && (
          <div style={{ fontSize: '0.6rem', color: 'rgba(255,255,255,0.4)', flexShrink: 0 }}>
            {idx + 1}/{signals.length}
          </div>
        )}
      </div>

      {/* Global İpucu (Telsiz Mesajı) */}
      {globalHint && (
        <div style={{
          marginTop: '8px',
          paddingTop: '8px',
          borderTop: '1px solid rgba(255,255,255,0.1)',
          display: 'flex',
          gap: '8px',
          alignItems: 'flex-start'
        }}>
          <span style={{ fontSize: '0.9rem', animation: 'pulse 1s infinite' }}>📢</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '0.55rem', color: '#ffc107', fontWeight: '900', letterSpacing: '1px' }}>KOVAN BİLDİRİSİ</div>
            <div style={{ fontSize: '0.75rem', color: '#fff', fontWeight: '500', lineHeight: '1.3' }}>{globalHint}</div>
          </div>
        </div>
      )}
    </div>
  );
};

// Location Progress Bar
const LocationProgressBar = ({ collected, required, language, isQuest, label }) => {
  const [width, setWidth] = useState(0);
  const pct = required > 0 ? Math.min((collected / required) * 100, 100) : 0;
  useEffect(() => { const t = setTimeout(() => setWidth(pct), 100); return () => clearTimeout(t); }, [pct]);
  if (required === 0) return null;
  return (
    <div style={{ width: '90%', marginTop: '10px', marginBottom: '10px' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '10px', fontSize: '0.95rem', fontWeight: '900', gap: '4px' }}>
        <span style={{ color: isQuest ? '#c471ed' : '#ffc107', letterSpacing: '1px' }}>{label || (language === 'tr' ? 'TOPLAM QR' : 'TOTAL QR')}</span>
        <span style={{ color: 'white', fontSize: '1.1rem' }}>{collected} / {required}</span>
      </div>
      <div style={{ width: '100%', height: '16px', backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: '10px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)' }}>
        <div style={{
          width: `${width}%`,
          height: '100%',
          background: isQuest ? 'linear-gradient(90deg, #6a11cb 0%, #c471ed 100%)' : 'linear-gradient(90deg, #ffc107 0%, #ffca28 100%)',
          borderRadius: '10px',
          transition: 'width 1.5s cubic-bezier(0.4,0,0.2,1)',
          position: 'relative',
          overflow: 'hidden',
          boxShadow: isQuest ? '0 0 15px rgba(196,113,237,0.5)' : '0 0 15px rgba(255, 193, 7, 0.4)'
        }}>
          <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)', animation: 'shimmerSlide 2s infinite' }} />
        </div>
      </div>
    </div>
  );
};

const MapPage = () => {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const [activeArea, setActiveArea] = useState(null);
  const [selectedPoint, setSelectedPoint] = useState(null);
  const [activeQuestPoints, setActiveQuestPoints] = useState([]);
  const [activeQuestsData, setActiveQuestsData] = useState({});
  const [metadata, setMetadata] = useState({});
  const [userScanDetails, setUserScanDetails] = useState([]);
  const [userQuestProgress, setUserQuestProgress] = useState({});
  const [mapInstance, setMapInstance] = useState(null);
  const [globalHint, setGlobalHint] = useState('');
  const [allQuests, setAllQuests] = useState([]);

  useEffect(() => {
    const questsRef = ref(db, 'quests');
    const unsub1 = onValue(questsRef, snapshot => {
      const data = snapshot.val();
      if (data) {
        const ids = [], qdata = {}, allQ = [];
        Object.entries(data).forEach(([key, q]) => {
          const isActive = q.active === true || String(q.active).trim() === 'true';
          if (isActive) {
            const questObj = { ...q, id: key };
            allQ.push(questObj);
            if (q.mapPointId) {
              const id = Number(q.mapPointId);
              ids.push(id);
              // qdata geriye dönük uyumluluk için sonuncuyu tutabilir, 
              // ama artık allQuests kullanacağız
              qdata[id] = questObj;
            }
          }
        });
        setActiveQuestPoints(ids); 
        setActiveQuestsData(qdata);
        setAllQuests(allQ);
      } else { 
        setActiveQuestPoints([]); 
        setActiveQuestsData({}); 
        setAllQuests([]);
      }
    });
    const unsub2 = onValue(ref(db, 'MetaData'), snap => {
      setMetadata(snap.exists() ? snap.val() : {});
    });
    const player = localStorage.getItem('currentPlayer');
    let unsub3 = () => { };
    let unsubQP = () => { };
    if (player) {
      unsub3 = onValue(ref(db, `players/${player}/scanDetails`), snap => {
        setUserScanDetails(snap.exists() ? snap.val() : []);
      });
      unsubQP = onValue(ref(db, `players/${player}/questProgress`), snap => {
        setUserQuestProgress(snap.exists() ? snap.val() : {});
      });
    }
    const hintRef = ref(db, 'systemSettings/globalHint');
    const unsub4 = onValue(hintRef, snap => {
      if (snap.exists()) setGlobalHint(snap.val().message);
      else setGlobalHint('');
    });

    return () => { unsub1(); unsub2(); unsub3(); unsubQP(); unsub4(); };
  }, []);

  const points = [
    { id: 1, pos: [499.38, 148.75], title: 'GYM', icon: '🏋️', bounds: [[479, 128], [519, 168]], desc: 'Spor salonu.' },
    { id: 2, pos: [305.25, 178.75], title: 'Hazırlık Binası', icon: '📕', bounds: [[285, 158], [325, 198]], desc: 'Hazırlık eğitim binası.' },
    { id: 3, pos: [257.76, 191.75], title: 'Coffee Break', icon: '☕️', bounds: [[237, 171], [277, 211]], desc: 'Kafeterya & dinlenme alanı.' },
    { id: 4, pos: [347.37, 544.25], title: 'L Blok', icon: '📕', bounds: [[327, 524], [367, 564]], desc: 'L Blok derslik binası.' },
    { id: 5, pos: [441.44, 585.75], title: 'K Blok', icon: '📕', bounds: [[421, 565], [461, 605]], desc: 'K Blok derslik binası.' },
    { id: 6, pos: [303.34, 528.75], title: 'M Blok', icon: '📕', bounds: [[283, 508], [323, 548]], desc: 'M Blok derslik binası.' },
    { id: 7, pos: [252.84, 502.75], title: 'N Blok', icon: '📕', bounds: [[232, 482], [272, 522]], desc: 'N Blok derslik binası.' },
    { id: 8, pos: [212.94, 429.88], title: 'Kütüphane', icon: '📚', bounds: [[192, 409], [232, 449]], desc: 'Kampüs kütüphanesi.' },
    { id: 9, pos: [462.42, 644.13], title: 'Yemekhane', icon: '🍽️', bounds: [[442, 624], [482, 664]], desc: 'Ana yemekhane.' },
    { id: 10, pos: [322.85, 646.25], title: 'Ortak Alan', icon: '🐝', bounds: [[270, 612], [370, 688]], desc: 'Öğrenci ortak kullanım alanı.' },
    { id: 11, pos: [338.86, 721.25], title: 'R Blok', icon: '📕', bounds: [[318, 701], [358, 741]], desc: 'R Blok derslik binası.' },
    { id: 12, pos: [293.42, 711.88], title: 'P Blok', icon: '📕', bounds: [[273, 691], [313, 731]], desc: 'P Blok derslik binası.' },
    { id: 13, pos: [311.93, 817.13], title: 'Garaj', icon: '🍽️', bounds: [[291, 797], [331, 837]], desc: 'Araç park ve garaj alanı.' },
    { id: 14, pos: [332.19, 896.13], title: 'Mimarlık Fakültesi', icon: '📕', bounds: [[312, 876], [352, 916]], desc: 'Mimarlık Fakültesi binası.' },
  ];

  const glassBtn = {
    background: 'rgba(5,5,15,0.75)',
    backdropFilter: 'blur(16px)',
    border: '1px solid rgba(255,193,7,0.4)',
    color: '#ffc107',
    borderRadius: '14px',
    padding: '10px 18px',
    fontSize: '0.85rem',
    fontWeight: '700',
    cursor: 'pointer',
    boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
    letterSpacing: '0.03em',
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', overflow: 'hidden', zIndex: 0 }}>

      {/* ── Full-screen Leaflet map ── */}
      <MapContainer
        crs={L.CRS.Simple}
        bounds={bounds}
        minZoom={-5}
        maxZoom={3}
        maxBounds={bounds}
        maxBoundsViscosity={1.0}
        zoomSnap={0.25}
        zoomDelta={0.5}
        wheelPxPerZoomLevel={80}
        bounceAtZoomLimits={false}
        zoomControl={false}
        attributionControl={false}
        style={{ position: 'absolute', inset: 0, height: '100%', width: '100%', background: '#000', zIndex: 1 }}
      >
        <MapController onMap={setMapInstance} />
        <CoordLogger />
        <ImageOverlay url={mapImg} bounds={bounds} opacity={1} zIndex={1} />

        {activeArea !== null && !activeQuestPoints.includes(activeArea) && (
          <Rectangle
            bounds={points.find(p => p.id === activeArea).bounds}
            pathOptions={{ color: 'rgba(255,193,7,0.9)', weight: 2, fillColor: 'rgba(255,193,7,0.18)', fillOpacity: 1, dashArray: '6,4' }}
          />
        )}

        {activeQuestPoints.map(pid => {
          const pd = points.find(p => p.id === pid);
          if (!pd) return null;
          return (
            <Rectangle key={`qr-${pid}`} bounds={pd.bounds}
              pathOptions={{ color: 'rgba(196,113,237,0.9)', weight: 3, fillColor: 'rgba(196,113,237,0.3)', fillOpacity: 1, dashArray: '6,4' }}
            />
          );
        })}

        {points.map(point => (
          <Marker key={point.id} position={point.pos}
            icon={createMarkerIcon(point.icon, activeQuestPoints.includes(point.id))}
            eventHandlers={{
              click: () => {
                setActiveArea(prev => prev === point.id ? null : point.id);
                setSelectedPoint(point);
              }
            }}
          />
        ))}
      </MapContainer>

      {/* ── Floating Top Bar ── */}
      <div style={{ position: 'absolute', top: '16px', left: '16px', right: '16px', zIndex: 1000, display: 'flex', alignItems: 'center', gap: '10px' }}>
        <button style={glassBtn} onClick={() => navigate(-1)}>← Geri</button>

        <div style={{ flex: 1, textAlign: 'center' }}>
          <div style={{ fontSize: '1.1rem', fontWeight: '900', color: '#ffc107', letterSpacing: '3px', textShadow: '0 0 20px rgba(255,193,7,0.7)', lineHeight: 1 }}>
            KOVAN <span style={{ color: '#fff' }}>RADAR</span>
          </div>
        </div>

        {/* Active signals badge */}
        <div style={{
          ...glassBtn, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'default',
          border: activeQuestPoints.length > 0 ? '1px solid rgba(196,113,237,0.6)' : '1px solid rgba(255,193,7,0.4)',
          color: activeQuestPoints.length > 0 ? '#c471ed' : '#ffc107',
        }}>
          <span style={{ fontSize: '0.7rem', fontWeight: '900', letterSpacing: '0.5px' }}>
            {activeQuestPoints.length} SİNYAL
          </span>
        </div>
      </div>

      {/* HUD Signal & Hint Panel */}
      <HUDPanel
        activeQuestPoints={activeQuestPoints}
        points={points}
        activeQuestsData={activeQuestsData}
        language={language}
        globalHint={globalHint}
      />

      {/* ── Custom Zoom Controls ── */}
      <div style={{ position: 'absolute', bottom: '32px', right: '16px', zIndex: 1000, display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {[
          { label: '+', fn: () => mapInstance?.zoomIn(1) },
          { label: '−', fn: () => mapInstance?.zoomOut(1) },
          { label: '⤢', fn: () => mapInstance?.fitBounds(bounds, { padding: [12, 12], animate: true }) },
        ].map(b => (
          <button key={b.label} onClick={b.fn} style={{
            ...glassBtn, padding: 0, width: '44px', height: '44px',
            fontSize: b.label === '⤢' ? '1.05rem' : '1.4rem', fontWeight: '300',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            borderRadius: '12px',
          }} aria-label={b.label === '+' ? 'zoom in' : b.label === '−' ? 'zoom out' : 'fit map'}>
            {b.label}
          </button>
        ))}
      </div>

      {/* ── Detail Bottom Sheet ── */}
      {selectedPoint && (() => {
        const isQ = activeQuestPoints.includes(selectedPoint.id);
        const qd = activeQuestsData[selectedPoint.id];
        const locMetadata = metadata[selectedPoint.title] || {};
        const codesAtLocation = locMetadata.codes ? (Array.isArray(locMetadata.codes) ? locMetadata.codes : Object.keys(locMetadata.codes)) : [];

        // Her zaman lokasyon bazlı ilerlemeyi hesapla (Sarı bar)
        const locCollected = codesAtLocation.filter(code =>
          userScanDetails.some(detail => detail.code === code)
        ).length;
        const locTotal = codesAtLocation.length;

        // Bu lokasyona bağlı tüm aktif görevleri bul (Mor barlar)
        const activeLocationQuests = allQuests.filter(q => Number(q.mapPointId) === selectedPoint.id);

        return (
          <>
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9998, animation: 'fadeIn 0.25s ease' }} onClick={() => setSelectedPoint(null)} />
            <div className={`detail-sheet ${isQ ? 'quest-detail-sheet' : ''}`}>
              <div className={`detail-sheet-handle ${isQ ? 'quest-handle' : ''}`} />
              <div className={`detail-sheet-icon ${isQ ? 'quest-icon' : ''}`}>{selectedPoint.icon}</div>
              <h2 className={`detail-sheet-title ${isQ ? 'quest-title' : ''}`}>{selectedPoint.title}</h2>
              <p className="detail-sheet-desc">{selectedPoint.desc}</p>

              {activeLocationQuests.length > 0 && activeLocationQuests.map(qd => (
                <div key={`multiplier-${qd.id}`} style={{ background: 'rgba(196,113,237,0.15)', border: '1px solid rgba(196,113,237,0.4)', padding: '6px 16px', borderRadius: '20px', color: '#c471ed', fontSize: '0.8rem', fontWeight: '800', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '8px', width: 'fit-content' }}>
                  <span style={{ fontSize: '1rem' }}>✨</span>
                  {qd.title || qd.name}: x{qd.points || qd.multiplier || 1}
                </div>
              ))}

              <div className={`detail-sheet-divider ${isQ ? 'quest-divider' : ''}`} />

              {activeLocationQuests.map(qd => {
                const qProgress = userQuestProgress[qd.id] || { count: 0, collectedCodes: [] };
                let requiredCodes = [];
                if (Array.isArray(qd.codes)) requiredCodes = qd.codes;
                else if (qd.codes && typeof qd.codes === 'object') requiredCodes = Object.keys(qd.codes);
                else if (typeof qd.codes === 'string') requiredCodes = qd.codes.split(',').map(c => c.trim()).filter(Boolean);
                const upperRequiredCodes = requiredCodes.map(c => c.toUpperCase());

                let questCollected = 0;
                let questTotal = 0;

                if (upperRequiredCodes.length > 0) {
                  questCollected = (qProgress.collectedCodes || []).length;
                  questTotal = upperRequiredCodes.length;
                } else {
                  questCollected = qProgress.count || 0;
                  questTotal = qd.required || 1;
                }

                return (
                  <LocationProgressBar
                    key={`quest-bar-${qd.id}`}
                    collected={questCollected}
                    required={questTotal}
                    language={language}
                    isQuest={true}
                    label={qd.title || qd.name || (language === 'tr' ? 'GÖREV İLERLEMESİ' : 'QUEST PROGRESS')}
                  />
                );
              })}

              <LocationProgressBar
                collected={locCollected}
                required={locTotal}
                language={language}
                isQuest={false}
                label={language === 'tr' ? 'TOPLAM QR' : 'TOTAL QR'}
              />

              {selectedPoint.id === 10 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', marginTop: '5px' }}>
                  {[
                    language === 'tr' ? 'AMFİ 3,4 VE 6 DA SİZİ SÜRPRİZLER BEKLİYOR' : 'SURPRISES AWAIT YOU IN AMPHI 3, 4 AND 6',
                    language === 'tr' ? 'BANKAMATİKLERE BAKMAYI UNUTMAYIN' : "DON'T FORGET TO CHECK THE ATMS",
                    language === 'tr' ? 'YEŞİM KAFEYE BİR GÖZ AT!' : 'TAKE A LOOK AT YEŞİM CAFE!',
                  ].map((text, i) => (
                    <div key={i} style={{ background: isQ ? 'rgba(196,113,237,0.1)' : 'rgba(255,193,7,0.05)', borderLeft: `3px solid ${isQ ? '#c471ed' : '#ffc107'}`, padding: '10px 14px', borderRadius: '0 10px 10px 0', fontSize: '0.78rem', fontWeight: '700', color: 'white', lineHeight: '1.3', letterSpacing: '0.02em' }}>
                      {text}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="detail-sheet-info">
                  {language === 'tr' ? 'Bu alan hakkında daha fazla bilgi yakında eklenecek.' : 'More info about this area will be added soon.'}
                </p>
              )}

              <button className={`detail-sheet-close ${isQ ? 'quest-close' : ''}`} onClick={() => setSelectedPoint(null)}>
                ✕ Kapat
              </button>
            </div>
          </>
        );
      })()}

      <style>{`
        .custom-map-marker { background: none; border: none; }
        .map-button-wrapper { position: relative; width: 40px; height: 40px; display: flex; justify-content: center; align-items: center; cursor: pointer; }
        .map-button-core { width: 28px; height: 28px; background: var(--bee-yellow); border: 2px solid #000; border-radius: 50%; display: flex; justify-content: center; align-items: center; font-size: 16px; z-index: 2; box-shadow: 0 0 15px rgba(255,193,7,0.8); }
        .map-button-pulse { position: absolute; width: 100%; height: 100%; background: rgba(255,193,7,0.5); border-radius: 50%; animation: mapPulse 2s infinite; z-index: 1; }
        .quest-active { background: #c471ed !important; box-shadow: 0 0 15px rgba(196,113,237,0.8) !important; }
        .quest-active-pulse { background: rgba(196,113,237,0.5) !important; }
        @keyframes mapPulse { 0% { transform: scale(0.5); opacity: 1; } 100% { transform: scale(1.8); opacity: 0; } }
        @keyframes hudPulse { 0%,100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.4; transform: scale(1.5); } }
        @keyframes shimmerSlide { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }
        @keyframes slideUp { from { transform: translateX(-50%) translateY(100%); opacity: 0; } to { transform: translateX(-50%) translateY(0); opacity: 1; } }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }

        .detail-sheet {
          position: fixed; bottom: 0; left: 50%; transform: translateX(-50%);
          width: min(420px, 100vw); max-height: 80vh; overflow-y: auto;
          background: linear-gradient(160deg, rgba(20,18,10,0.97) 0%, rgba(10,8,4,0.99) 100%);
          border: 1px solid rgba(255,193,7,0.35); border-bottom: none;
          border-radius: 28px 28px 0 0; padding: 12px 20px 24px;
          z-index: 9999; backdrop-filter: blur(18px);
          box-shadow: 0 -8px 40px rgba(255,193,7,0.15);
          animation: slideUp 0.32s cubic-bezier(0.34,1.28,0.64,1);
          display: flex; flex-direction: column; align-items: center; gap: 8px;
          box-sizing: border-box; scrollbar-width: none;
        }
        .detail-sheet::-webkit-scrollbar { display: none; }
        .detail-sheet-handle { width: 42px; height: 4px; background: rgba(255,193,7,0.35); border-radius: 99px; margin-bottom: 6px; }
        .detail-sheet-icon { font-size: 2.2rem; filter: drop-shadow(0 0 12px rgba(255,193,7,0.6)); line-height: 1; }
        .detail-sheet-title { font-size: 1.4rem; font-weight: 800; color: #ffc107; text-align: center; margin: 0; letter-spacing: 0.03em; text-shadow: 0 0 20px rgba(255,193,7,0.4); }
        .detail-sheet-desc { font-size: 0.85rem; color: rgba(255,255,255,0.55); text-align: center; margin: 0; }
        .detail-sheet-divider { width: 60%; height: 1px; background: linear-gradient(90deg, transparent, rgba(255,193,7,0.3), transparent); margin: 4px 0; }
        .detail-sheet-info { font-size: 0.82rem; color: rgba(255,255,255,0.4); text-align: center; margin: 0; font-style: italic; }
        .detail-sheet-close { margin-top: 8px; background: rgba(255,193,7,0.1); border: 1px solid rgba(255,193,7,0.4); color: #ffc107; border-radius: 14px; padding: 10px 32px; font-size: 0.85rem; font-weight: 600; cursor: pointer; transition: all 0.2s; letter-spacing: 0.05em; }
        .detail-sheet-close:hover { background: rgba(255,193,7,0.2); box-shadow: 0 0 14px rgba(255,193,7,0.25); }

        .quest-detail-sheet { background: linear-gradient(160deg, rgba(20,10,30,0.97) 0%, rgba(10,5,15,0.99) 100%); border: 1px solid rgba(196,113,237,0.35); box-shadow: 0 -8px 40px rgba(196,113,237,0.15); }
        .quest-handle { background: rgba(196,113,237,0.35); }
        .quest-icon { filter: drop-shadow(0 0 12px rgba(196,113,237,0.6)); }
        .quest-title { color: #c471ed; text-shadow: 0 0 20px rgba(196,113,237,0.4); }
        .quest-divider { background: linear-gradient(90deg, transparent, rgba(196,113,237,0.3), transparent); }
        .quest-close { background: rgba(196,113,237,0.1); border: 1px solid rgba(196,113,237,0.4); color: #c471ed; }
        .quest-close:hover { background: rgba(196,113,237,0.2); box-shadow: 0 0 14px rgba(196,113,237,0.25); }
      `}</style>
    </div>
  );
};

export default MapPage;

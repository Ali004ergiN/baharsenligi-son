//import FlyingBees from './components/FlyingBees'; 





// src/components/FlyingBees.jsx
import React from 'react';

function FlyingBees() {
  // 3 farklı arı animasyonu rotası
  const paths = [
    { className: 'path1' },
    { className: 'path2' },
    { className: 'path3' }
  ];

  return (
    <div className="bee-container">
      {paths.map((pathObj, pathIndex) => (
        <React.Fragment key={pathIndex}>
          
          {/* 1. KURDELE: Arının peşinden giden 15 adet parlayan beyaz nokta */}
          {/* Her biri arıdan biraz daha geç yola çıkarak kıvrılan bir çizgi oluşturur */}
          {[...Array(15)].map((_, i) => (
            <div 
              key={`ribbon-${pathIndex}-${i}`} 
              className={`ribbon-segment ${pathObj.className}`} 
              style={{ 
                animationDelay: `${i * 0.08}s`, /* Gecikme ile kurdele gibi kıvrılır */
                opacity: 1 - (i * 0.06) /* Arkaya doğru silinerek erir */
              }}
            ></div>
          ))}

          {/* 2. ÇİÇEKLER: Arkanın rotasında etrafa saçılan beyaz saydam çiçekler */}
          {[...Array(3)].map((_, i) => (
            <div 
              key={`flower-${pathIndex}-${i}`} 
              className={`flower ${pathObj.className}`} 
              style={{ 
                animationDelay: `${i * 0.6 + 0.3}s`,
                // Sağa ve sola rastgele saçılmaları için margin veriyoruz
                marginLeft: i % 2 === 0 ? '25px' : '-25px', 
                marginTop: i % 2 === 0 ? '-20px' : '20px'
              }}
            >
              💮
            </div>
          ))}

          {/* 3. ARI: En önde giden kaptan (Gecikmesi 0) */}
          <div className={`bee ${pathObj.className}`} style={{ animationDelay: '0s' }}>
            🐝
          </div>

        </React.Fragment>
      ))}
    </div>
  );
}

export default FlyingBees;
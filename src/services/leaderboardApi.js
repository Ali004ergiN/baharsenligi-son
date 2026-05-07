/**
 * LEADERBOARD API SERVICE
 * 
 * Bu dosya "leaderboard.functions.js" üzerindeki endpoint'ler ile 
 * "Leaderboard.jsx" arasındaki iletişimi yönetir.
 */

import { getAuth } from 'firebase/auth';

// Cloud Function base URL'ini .env dosyanızdan alır
const BASE_URL = import.meta.env.VITE_FUNCTIONS_URL;

/**
 * Firebase ID Token alarak Header objesini hazırlar.
 * Her istekte güncel token gönderilmesi güvenliğin temelidir.
 */
async function getAuthHeaders() {
  const auth = getAuth();
  const user = auth.currentUser;

  if (!user) {
    throw new Error('Yetkilendirme hatası: Kullanıcı oturumu açık değil.');
  }

  // Firebase'den en güncel ID token'ı alır
  const token = await user.getIdToken();

  return {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };
}

export const leaderboardApi = {
  /**
   * 1. GET /leaderboard
   * Sunucudan sıralanmış ve formatlanmış kullanıcı listesini çeker.
   */
  async getLeaderboard() {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/getLeaderboard`, {
        method: 'GET',
        headers
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Sıralama listesi alınamadı.');
      }

      return await response.json(); // { players: [...] }
    } catch (error) {
      console.error('API Error (getLeaderboard):', error);
      throw error;
    }
  },

  /**
   * 2. POST /updateScore
   * Kullanıcının skorunu güvenli bir şekilde sunucu tarafında artırır.
   * @param {number} delta - Artırılacak puan miktarı (Örn: 10)
   */
  async updateScore(delta) {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/updateScore`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ delta })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Skor güncellenemedi.');
      }

      return await response.json(); // { score: yeni_skor }
    } catch (error) {
      console.error('API Error (updateScore):', error);
      throw error;
    }
  },

  /**
   * 3. GET /verifySession
   * LocalStorage yerine Firebase Token ile oturumun geçerliliğini sunucuda doğrular.
   */
  async verifySession() {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/verifySession`, {
        method: 'GET',
        headers
      });

      if (!response.ok) {
        throw new Error('Oturum geçersiz veya süresi dolmuş.');
      }

      return await response.json(); // { uid, username }
    } catch (error) {
      console.error('API Error (verifySession):', error);
      throw error;
    }
  }
};

export default leaderboardApi;
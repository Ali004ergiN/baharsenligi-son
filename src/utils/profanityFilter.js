import { Filter } from 'bad-words';
import naughtyWords from 'naughty-words';

// İngilizce filtre
const filter = new Filter();

// Türkçe kelimeler
const turkishBadWords = naughtyWords.tr || [];

// Kendi özel listemiz
const customWords = ['bok', 'siktir', 'orospu', 'piç', 'kaltak', 'amk', 'aq', 'yarrak', 'göt', 'sikik', 'sikerim', 'sikiyim', 'mal'];

// Hepsini filtreye ekle
filter.addWords(...turkishBadWords, ...customWords);

// Leet speak dönüşümü
const normalizeLeet = (text) => {
  return text
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/8/g, 'b')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/\+/g, 't')
    .replace(/[^a-züğışöçı]/g, '');
};

export const containsProfanity = (username) => {
  const normalized = normalizeLeet(username);

  // bad-words ile kontrol
  try {
    if (filter.isProfane(normalized)) return true;
  } catch (e) {
    // hata olursa devam et
  }

  // Türkçe liste kontrolü
  const found = turkishBadWords.some(word =>
    normalized.includes(normalizeLeet(word))
  );
  if (found) return true;

  // Özel liste kontrolü
  const foundCustom = customWords.some(word =>
    normalized.includes(normalizeLeet(word))
  );

  return foundCustom;
};
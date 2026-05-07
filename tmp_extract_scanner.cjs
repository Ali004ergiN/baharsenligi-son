const fs = require('fs');
const refPath = '/Users/tunaeser/Downloads/proje-ENSON!!!-3/src/pages/Scanner.jsx';

const refCode = fs.readFileSync(refPath, 'utf8');

function extractBlock(startString, endString) {
  const start = refCode.indexOf(startString);
  if (start === -1) return null;
  const end = refCode.indexOf(endString, start);
  if (end === -1) return null;
  return refCode.substring(start, end);
}

const modals = extractBlock('{/* TEBRİKLER MODALI */}', '{/* KULLANICI BİLGİLERİ VE HEADER */}');
const header = extractBlock('{/* KULLANICI BİLGİLERİ VE HEADER */}', '{/* GLOBAL BİLDİRİ (HINT) */}');
const quests = extractBlock('{/* GÖREVLER (QUESTS) */}', '{/* KAMERA ALANI */}');

fs.writeFileSync('/Users/tunaeser/Downloads/project-bee-main/tmp_modals.jsx', modals || '');
fs.writeFileSync('/Users/tunaeser/Downloads/project-bee-main/tmp_header.jsx', header || '');
fs.writeFileSync('/Users/tunaeser/Downloads/project-bee-main/tmp_quests.jsx', quests || '');

console.log("Extracted UI blocks");

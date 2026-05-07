const fs = require('fs');

const currentPath = '/Users/tunaeser/Downloads/project-bee-main/src/pages/Scanner.jsx';
const refPath = '/Users/tunaeser/Downloads/proje-ENSON!!!-3/src/pages/Scanner.jsx';

let currentScanner = fs.readFileSync(currentPath, 'utf8');
const refScanner = fs.readFileSync(refPath, 'utf8');

// 1. Extract return block from refScanner
const refReturnStart = refScanner.indexOf('return (');
const refReturnEnd = refScanner.lastIndexOf(');') + 2; // End of return
let refReturnBlock = refScanner.substring(refReturnStart, refReturnEnd);

// 2. Replace processCode with handleProcessCode in the return block
refReturnBlock = refReturnBlock.replace(/processCode/g, 'handleProcessCode');

// 3. Extract the permission modals from currentScanner
const permStart = currentScanner.indexOf('{/* Konum İzni Açıklama (Priming) Modalı */}');
const permEnd = currentScanner.indexOf('<div className="app-card">');
const permModals = currentScanner.substring(permStart, permEnd);

// 4. Inject the permission modals into the refReturnBlock
// We insert it right before `<div className="app-card">` in the refReturnBlock
const appCardIndex = refReturnBlock.indexOf('<div className="app-card">');
refReturnBlock = refReturnBlock.substring(0, appCardIndex) + '\n      ' + permModals + '\n      ' + refReturnBlock.substring(appCardIndex);

// 5. Replace the return block in currentScanner with the merged return block
const curReturnStart = currentScanner.indexOf('return (');
const curReturnEnd = currentScanner.lastIndexOf(');') + 2;

const mergedScanner = currentScanner.substring(0, curReturnStart) + refReturnBlock + '\n' + currentScanner.substring(curReturnEnd);

// Save to a new file to verify
fs.writeFileSync('/Users/tunaeser/Downloads/project-bee-main/src/pages/Scanner.jsx', mergedScanner);
console.log("Scanner.jsx merged successfully");

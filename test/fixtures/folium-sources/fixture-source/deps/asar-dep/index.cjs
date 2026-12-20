// 夾具：裝進 deps 歸檔的依賴。像網易雲、QQ 的上游庫那樣依賴真實的檔案佈局：掃自己的 module/ 目錄逐個 require，
// 讀包裡的 JSON，再 require 閉包裡的另一個包。
'use strict';
const fs = require('fs');
const path = require('path');
const leaf = require('fixture-asar-leaf');

const modules = fs.readdirSync(path.join(__dirname, 'module')).filter((name) => name.endsWith('.cjs')).sort()
    .map((name) => require(path.join(__dirname, 'module', name)));
const info = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));

exports.loadedFrom = __filename;
exports.catalog = () => modules.map((entry) => `${entry.name}@${info.version}+${leaf.mark}`);

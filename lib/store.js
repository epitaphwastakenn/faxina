'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const dir = process.env.FAXINA_DATA || path.join(os.homedir(), 'AppData', 'Roaming', 'Faxina');

function file(name) { return path.join(dir, name); }

function read(name, fallback) {
  try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return fallback; }
}

function write(name, data) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file(name) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file(name));
  } catch { }
}

module.exports = { dir, read, write };

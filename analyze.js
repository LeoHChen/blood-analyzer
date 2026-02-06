const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

// Configuration
const REPORTS_DIR = path.join(__dirname, '../reports');
const DB_PATH = path.join(__dirname, 'blood_reports.db');
const API_KEY_FILE = path.join(__dirname, '../blood-dashboard/.env');

// Blood parameters configuration
const BLOOD_PARAMETERS = [
  { code: 'WBC', nameCN: '白细胞计数', unit: '10^9/L', min: 3.5, max: 9.5 },
  { code: 'NEUT#', nameCN: '中性粒细胞数', unit: '10^9/L', min: 1.8, max: 6.3 },
  { code: 'LYMPH#', nameCN: '淋巴细胞数', unit: '10^9/L', min: 1.1, max: 3.2 },
  { code: 'MONO#', nameCN: '单核细胞数', unit: '10^9/L', min: 0.1, max: 0.6 },
  { code: 'EO#', nameCN: '嗜酸性粒细胞数', unit: '10^9/L', min: 0.02, max: 0.52 },
  { code: 'BASO#', nameCN: '嗜碱性粒细胞数', unit: '10^9/L', min: 0, max: 0.06 },
  { code: 'BASO%', nameCN: '嗜碱性粒细胞百分比', unit: '%', min: 0, max: 1 },
  { code: 'NEUT%', nameCN: '中性粒细胞百分比', unit: '%', min: 40, max: 75 },
  { code: 'LYMPH%', nameCN: '淋巴细胞百分比', unit: '%', min: 20, max: 50 },
  { code: 'MONO%', nameCN: '单核细胞百分比', unit: '%', min: 3, max: 10 },
  { code: 'EO%', nameCN: '嗜酸性粒细胞百分比', unit: '%', min: 0.4, max: 8 },
  { code: 'RBC', nameCN: '红细胞计数', unit: '10^12/L', min: 4.3, max: 5.8 },
  { code: 'HGB', nameCN: '血红蛋白', unit: 'g/L', min: 130, max: 175 },
  { code: 'HCT', nameCN: '红细胞压积', unit: '%', min: 40, max: 50 },
  { code: 'MCV', nameCN: '平均红细胞体积', unit: 'fL', min: 82, max: 100 },
  { code: 'MCH', nameCN: '平均红细胞血红蛋白含量', unit: 'pg', min: 27, max: 34 },
  { code: 'MCHC', nameCN: '平均红细胞血红蛋白浓度', unit: 'g/L', min: 316, max: 354 },
  { code: 'RDW-SD', nameCN: '红细胞分布宽度SD', unit: 'fL', min: 37, max: 54 },
  { code: 'RDW-CV', nameCN: '红细胞分布宽度CV', unit: '%', min: 11.6, max: 14.8 },
  { code: 'PLT', nameCN: '血小板计数', unit: '10^9/L', min: 125, max: 350 },
  { code: 'PDW', nameCN: '血小板分布宽度', unit: 'fL', min: 9, max: 17 },
  { code: 'MPV', nameCN: '平均血小板体积', unit: 'fL', min: 6.5, max: 12 },
  { code: 'PCT', nameCN: '血小板压积', unit: '%', min: 0.108, max: 0.282 },
  { code: 'P-LCC', nameCN: '大血小板计数', unit: '10^9/L', min: 30, max: 90 },
  { code: 'P-LCR', nameCN: '大血小板比率', unit: '%', min: 13, max: 43 },
  { code: 'IMG%', nameCN: '未成熟粒细胞百分比', unit: '%', min: 0, max: 0.5 },
  { code: 'IMG#', nameCN: '未成熟粒细胞数', unit: '10^9/L', min: 0, max: 0.03 },
];

// Get API key from .env file
function getApiKey() {
  if (fs.existsSync(API_KEY_FILE)) {
    const content = fs.readFileSync(API_KEY_FILE, 'utf-8');
    const match = content.match(/VITE_GOOGLE_VISION_API_KEY=(.+)/);
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  }
  return process.env.GOOGLE_VISION_API_KEY;
}

// Call Google Vision API for OCR
async function extractTextFromImage(imagePath, apiKey) {
  const imageBuffer = fs.readFileSync(imagePath);
  const base64Data = imageBuffer.toString('base64');

  const requestBody = {
    requests: [{
      image: { content: base64Data },
      features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
      imageContext: { languageHints: ['zh-CN', 'en'] },
    }],
  };

  const response = await fetch(
    `https://vision.googleapis.com/v1/images:annotate?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    }
  );

  if (!response.ok) {
    throw new Error(`Vision API error: ${response.status}`);
  }

  const data = await response.json();
  if (data.responses[0]?.error) {
    throw new Error(data.responses[0].error.message);
  }
  return data.responses[0]?.fullTextAnnotation?.text || '';
}

// Parse blood report from OCR text
function parseBloodReport(ocrText) {
  const results = [];

  for (const param of BLOOD_PARAMETERS) {
    const patterns = [
      new RegExp(`${param.nameCN}[\\s:：]*([\\d.]+)\\s*([↑↓HL])?`, 'i'),
      new RegExp(`${param.code}[\\s:：#]*([\\d.]+)\\s*([↑↓HL])?`, 'i'),
    ];

    for (const pattern of patterns) {
      const match = ocrText.match(pattern);
      if (match) {
        const value = parseFloat(match[1]);
        if (!isNaN(value)) {
          let status = 'normal';
          if (match[2]) {
            if (match[2] === '↑' || match[2].toUpperCase() === 'H') status = 'high';
            else if (match[2] === '↓' || match[2].toUpperCase() === 'L') status = 'low';
          } else {
            if (value < param.min) status = 'low';
            else if (value > param.max) status = 'high';
          }
          results.push({
            code: param.code,
            name: param.nameCN,
            value,
            unit: param.unit,
            ref_min: param.min,
            ref_max: param.max,
            status,
          });
          break;
        }
      }
    }
  }

  return results;
}

// Extract date from filename (e.g., blood-inspection-0115.jpg -> 2025-01-15)
function extractDateFromFilename(filename) {
  const match = filename.match(/(\d{2})(\d{2})/);
  if (match) {
    const month = match[1];
    const day = match[2];
    return `2026-${month}-${day}`;
  }
  return new Date().toISOString().split('T')[0];
}

// Initialize database
function initDatabase() {
  const db = new Database(DB_PATH);

  // Create tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT UNIQUE,
      collection_date TEXT,
      processed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS measurements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER,
      timestamp TEXT,
      parameter_code TEXT,
      parameter_name TEXT,
      value REAL,
      unit TEXT,
      ref_min REAL,
      ref_max REAL,
      status TEXT,
      FOREIGN KEY (report_id) REFERENCES reports(id)
    );

    CREATE INDEX IF NOT EXISTS idx_measurements_timestamp ON measurements(timestamp);
    CREATE INDEX IF NOT EXISTS idx_measurements_code ON measurements(parameter_code);
  `);

  return db;
}

// Main function
async function main() {
  const apiKey = getApiKey();
  if (!apiKey) {
    console.error('Error: Google Vision API key not found');
    console.error('Set GOOGLE_VISION_API_KEY env var or add to ../blood-dashboard/.env');
    process.exit(1);
  }

  const db = initDatabase();
  console.log(`Database: ${DB_PATH}`);

  // Get list of image files
  const files = fs.readdirSync(REPORTS_DIR).filter(f => /\.(jpg|jpeg|png)$/i.test(f));
  console.log(`Found ${files.length} report images in ${REPORTS_DIR}\n`);

  // Check which files are already processed
  const existingFiles = db.prepare('SELECT filename FROM reports').all().map(r => r.filename);

  const insertReport = db.prepare(`
    INSERT INTO reports (filename, collection_date, processed_at)
    VALUES (?, ?, ?)
  `);

  const insertMeasurement = db.prepare(`
    INSERT INTO measurements (report_id, timestamp, parameter_code, parameter_name, value, unit, ref_min, ref_max, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const file of files) {
    if (existingFiles.includes(file)) {
      console.log(`⏭  Skipping ${file} (already processed)`);
      continue;
    }

    console.log(`📄 Processing ${file}...`);
    const filePath = path.join(REPORTS_DIR, file);

    try {
      // OCR
      const ocrText = await extractTextFromImage(filePath, apiKey);
      console.log(`   OCR: ${ocrText.length} characters`);

      // Parse
      const measurements = parseBloodReport(ocrText);
      console.log(`   Parsed: ${measurements.length} parameters`);

      // Extract date
      const collectionDate = extractDateFromFilename(file);
      const timestamp = `${collectionDate}T08:00:00`;

      // Insert report
      const result = insertReport.run(file, collectionDate, new Date().toISOString());
      const reportId = result.lastInsertRowid;

      // Insert measurements
      for (const m of measurements) {
        insertMeasurement.run(
          reportId,
          timestamp,
          m.code,
          m.name,
          m.value,
          m.unit,
          m.ref_min,
          m.ref_max,
          m.status
        );
      }

      console.log(`   ✅ Saved to database (date: ${collectionDate})\n`);
    } catch (err) {
      console.error(`   ❌ Error: ${err.message}\n`);
    }
  }

  db.close();
  console.log('Done!');
  console.log(`\nTo view in Grafana:`);
  console.log(`1. Install Grafana: brew install grafana`);
  console.log(`2. Start Grafana: brew services start grafana`);
  console.log(`3. Open http://localhost:3000 (admin/admin)`);
  console.log(`4. Add SQLite datasource plugin`);
  console.log(`5. Connect to: ${DB_PATH}`);
}

main().catch(console.error);

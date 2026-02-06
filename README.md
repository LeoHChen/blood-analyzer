# Blood Test Analyzer

A tool for extracting blood test parameters from scanned report images using OCR and visualizing trends in Grafana.

## Features

- **OCR Extraction**: Uses Google Cloud Vision API to extract text from blood report images
- **Parameter Parsing**: Parses 27 blood test parameters (CBC) from Chinese medical reports
- **SQLite Storage**: Stores measurements in a local SQLite database
- **Grafana Dashboard**: Pre-configured dashboard with reference range visualization

## Prerequisites

- Node.js 18+
- Grafana with SQLite datasource plugin (`frser-sqlite-datasource`)
- Google Cloud Vision API key

## Installation

```bash
npm install
```

## Configuration

Set your Google Vision API key:

```bash
export GOOGLE_VISION_API_KEY=your_api_key_here
```

Or create a `.env` file in the parent directory's `blood-dashboard/` folder:

```
VITE_GOOGLE_VISION_API_KEY=your_api_key_here
```

## Usage

1. Place blood report images (JPG/PNG) in the `../reports/` directory
2. Name files with date pattern: `blood-inspection-MMDD.jpg` (e.g., `blood-inspection-0115.jpg` for Jan 15)
3. Run the analyzer:

```bash
node analyze.js
```

## Grafana Setup

### 1. Install SQLite Plugin

```bash
grafana cli plugins install frser-sqlite-datasource
```

### 2. Configure Datasource

Create `/opt/homebrew/etc/grafana/provisioning/datasources/blood.yaml`:

```yaml
apiVersion: 1
datasources:
  - name: Blood Reports SQLite
    uid: blood-sqlite
    type: frser-sqlite-datasource
    access: proxy
    isDefault: true
    jsonData:
      path: /path/to/blood_reports.db
```

### 3. Import Dashboard

Import `grafana-dashboards/blood-dashboard.json` into Grafana.

## Supported Parameters

| Code | Name (Chinese) | Unit |
|------|----------------|------|
| WBC | 白细胞计数 | 10^9/L |
| RBC | 红细胞计数 | 10^12/L |
| HGB | 血红蛋白 | g/L |
| HCT | 红细胞压积 | % |
| MCV | 平均红细胞体积 | fL |
| MCH | 平均红细胞血红蛋白含量 | pg |
| MCHC | 平均红细胞血红蛋白浓度 | g/L |
| PLT | 血小板计数 | 10^9/L |
| ... and 19 more |

## Database Schema

```sql
-- Reports table
CREATE TABLE reports (
  id INTEGER PRIMARY KEY,
  filename TEXT UNIQUE,
  collection_date TEXT,
  processed_at TEXT
);

-- Measurements table
CREATE TABLE measurements (
  id INTEGER PRIMARY KEY,
  report_id INTEGER,
  timestamp TEXT,
  parameter_code TEXT,
  parameter_name TEXT,
  value REAL,
  unit TEXT,
  ref_min REAL,
  ref_max REAL,
  status TEXT
);
```

## License

MIT

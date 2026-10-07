import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import helmet from 'helmet';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import Database from 'better-sqlite3';
import dotenv from 'dotenv';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import nodemailer from 'nodemailer';
import sanitizeHtml from 'sanitize-html';
import { fileTypeFromFile } from 'file-type';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ===== ЗАЩИЩЁННАЯ ДИРЕКТОРИЯ ДЛЯ ДАННЫХ =====
const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ===== ПАПКА ДЛЯ ЛОГОВ БЕЗОПАСНОСТИ =====
const LOGS_DIR = path.join(DATA_DIR, 'logs');
if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });

const NEWS_DATA_PATH = path.join(DATA_DIR, 'news-data.json');
const NEWS_DIR = path.join(__dirname, 'news');
const SITEMAP_PATH = path.join(__dirname, 'public', 'sitemap.xml');
const DB_PATH = path.join(DATA_DIR, 'production_lk.db');

// Функция транслитерации для формирования ЧПУ-ссылок статьи
function slugify(text) {
  const ru = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'zh', 'з': 'z', 'и': 'i',
    'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't',
    'у': 'u', 'ф': 'f', 'х': 'kh', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'shch', 'ъ': '', 'ы': 'y', 'ь': '',
    'э': 'e', 'ю': 'yu', 'я': 'ya', ' ': '-', '_': '-'
  };
  return text.toLowerCase().split('').map(char => ru[char] || (/[a-z0-9-]/.test(char) ? char : '')).join('').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

// ==========================================
// САНИТИЗАЦИЯ HTML
// ==========================================
const SANITIZE_OPTIONS = {
  allowedTags: [
    'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li',
    'blockquote', 'pre', 'code',
    'a', 'img',
    'span', 'div'
  ],
  allowedAttributes: {
    'a': ['href', 'target', 'rel'],
    'img': ['src', 'alt', 'title', 'width', 'height'],
    'span': ['style'],
    'div': ['style'],
    '*': ['class']
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: {
    img: ['http', 'https', 'data']
  },
  allowedStyles: {
    '*': {
      'color': [/^#(0x)?[0-9a-f]+$/i, /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/],
      'background-color': [/^#(0x)?[0-9a-f]+$/i, /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/],
      'text-align': [/^left$/, /^right$/, /^center$/, /^justify$/],
      'font-size': [/^\d+(?:px|em|rem|%)$/],
      'font-weight': [/^\d+$/, /^bold$/, /^normal$/]
    }
  },
  transformTags: {
    'a': sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer' })
  },
  nonTextTags: ['style', 'script', 'textarea', 'option', 'noscript'],
  disallowedTagsMode: 'discard',
  allowedIframeHostnames: []
};

function sanitizeArticleContent(html) {
  if (!html) return '';
  return sanitizeHtml(html, SANITIZE_OPTIONS);
}

function sanitizeText(text) {
  if (!text) return '';
  return sanitizeHtml(String(text), { allowedTags: [], allowedAttributes: {} });
}

function sanitizeImagePath(p) {
  if (!p) return '/img/news-dopog-2026.jpg';
  const str = String(p).trim();
  if (/^\/img\/[\w\-./]+\.(jpe?g|png|webp|gif)$/i.test(str)) return str;
  if (/^https?:\/\/[\w\-./]+\.(jpe?g|png|webp|gif)$/i.test(str)) return str;
  return '/img/news-dopog-2026.jpg';
}

function escapeAttr(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ==========================================
// ХЕЛПЕРЫ БЕЗОПАСНОСТИ ДЛЯ ЗАЯВОК
// ==========================================

function sanitizeOrderInput(text, maxLen = 500) {
  if (!text) return '';
  return sanitizeHtml(String(text).trim(), {
    allowedTags: [],
    allowedAttributes: {}
  }).substring(0, maxLen);
}

function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  if (/[\r\n]/.test(email)) return false;
  if (email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  str = str.replace(/"/g, '""');
  if (/[;"\n\r]/.test(str)) {
    str = `"${str}"`;
  }
  return str;
}


// ==========================================
// ЛОГИРОВАНИЕ БЕЗОПАСНОСТИ (JSON Lines, ротация по дням)
// ==========================================

/**
 * Записать security-событие в data/logs/security-YYYY-MM-DD.log
 * Формат: JSON Lines — одна строка = один JSON-объект.
 *
 * @param {string} event  - тип события: login_failed, login_success, rate_limit,
 *                          csrf_failed, upload_blocked, upload_renamed,
 *                          user_created, user_deleted
 * @param {object} data   - произвольные поля: username, ip, ua, reason, filename, ...
 */
function logSecurityEvent(event, data = {}) {
  try {
    const now = new Date();
    const day = now.toISOString().split('T')[0];       // YYYY-MM-DD
    const logPath = path.join(LOGS_DIR, `security-${day}.log`);

    const entry = {
      ts: now.toISOString(),
      event,
      ...data
    };

    fs.appendFileSync(logPath, JSON.stringify(entry) + '\n', 'utf-8');
  } catch (err) {
    // Логирование не должно ломать приложение
    console.error('[LOG ERROR] Не удалось записать событие:', event, err.message);
  }
}

dotenv.config();

const app = express();
app.set('trust proxy', 1);

const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === 'production';

// ==========================================
// 1. ИНИЦИАЛИЗАЦИЯ БАЗЫ ДАННЫХ SQLITE
// ==========================================
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

// ==========================================
// 2. СОЗДАНИЕ ВСЕХ ТАБЛИЦ СИСТЕМЫ
// ==========================================
db.exec(`
   CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    company TEXT,
    inn TEXT,
    phone TEXT,
    email TEXT,
    contract_number TEXT,
    product_types TEXT,
    contract_start TEXT,
    contract_end TEXT,
    manager_name TEXT,
    manager_phone TEXT,
    manager_email TEXT,
    delivery_address TEXT,
    role TEXT NOT NULL DEFAULT 'client',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at DATETIME NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );

    CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    company TEXT,
    inn TEXT,
    contract_number TEXT,
    product_types TEXT,
    product TEXT,
    unit TEXT DEFAULT 'тонн',
    delivery_address TEXT,
    volume TEXT,
    comment TEXT,
    manager_name TEXT,
    manager_phone TEXT,
    status TEXT NOT NULL DEFAULT 'new',
    created_by INTEGER,
    created_by_role TEXT DEFAULT 'client',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    processed_at DATETIME,
    admin_comment TEXT,  
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS consultation_leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    product TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

    CREATE TABLE IF NOT EXISTS vacancies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    details TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS renewal_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    contract_number TEXT,
    company TEXT,
    phone TEXT,
    email TEXT,
    manager_name TEXT,
    manager_phone TEXT,
    comment TEXT,
    status TEXT DEFAULT 'new',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

// ==========================================
// 2.1. МИГРАЦИИ БД (идемпотентные — безопасно запускать много раз)
// ==========================================

// --- orders: добавляем новые поля, если их нет ---
const ordersCols = db.prepare("PRAGMA table_info(orders)").all().map(c => c.name);

const ordersNewColumns = [
  ['company', 'TEXT', "''"],
  ['inn', 'TEXT', "''"],
  ['contract_number', 'TEXT', "''"],
  ['product_types', 'TEXT', "''"],
  ['product', 'TEXT', "''"],         // ← НОВОЕ
  ['unit', 'TEXT', "'тонн'"],        // ← НОВОЕ (дефолт — тонн)
  ['delivery_address', 'TEXT', "''"],
  ['volume', 'TEXT', "''"],
  ['comment', 'TEXT', "''"],
  ['manager_name', 'TEXT', "''"],
  ['manager_phone', 'TEXT', "''"],
  ['status', 'TEXT', "'new'"],
  ['created_by', 'INTEGER', 'NULL'],
  ['created_by_role', 'TEXT', "'client'"],
  ['updated_at', 'DATETIME', 'NULL'],
  ['processed_at', 'DATETIME', 'NULL'],
  ['admin_comment', 'TEXT', "''"]
];

ordersNewColumns.forEach(([name, type, def]) => {
  if (!ordersCols.includes(name)) {
    db.exec(`ALTER TABLE orders ADD COLUMN ${name} ${type} DEFAULT ${def}`);
    console.log(`✅ Миграция: orders.${name} добавлена`);
  }
});

// --- users: добавляем manager_email, если нет ---
const usersCols = db.prepare("PRAGMA table_info(users)").all().map(c => c.name);

if (!usersCols.includes('manager_email')) {
  db.exec(`ALTER TABLE users ADD COLUMN manager_email TEXT DEFAULT ''`);
  console.log(`✅ Миграция: users.manager_email добавлена`);
}

// --- Индексы для orders ---
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
  CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
`);

console.log('✅ Миграции БД применены');


// ==========================================
// 3. СОЗДАНИЕ ДЕФОЛТНОГО АДМИНИСТРАТОРА
// ==========================================
const adminExists = db.prepare('SELECT id FROM users WHERE role = ?').get('admin');
if (!adminExists) {
  const initialAdminPass = process.env.ADMIN_INITIAL_PASSWORD || 'ChangeThisAdminPass123!';
  const hash = bcrypt.hashSync(initialAdminPass, 12);
  db.prepare(`
    INSERT INTO users (username, password_hash, company, role)
    VALUES (?, ?, ?, 'admin')
  `).run('admin', hash, 'Администратор системы');
  console.log('✅ Администратор создан. Логин: admin');
}

// ==========================================
// 4. ЗАЩИТНЫЕ MIDDLEWARE
// ==========================================
app.use(helmet({
  contentSecurityPolicy: false
}));

// Парсеры тела запроса — ОБА обязательно!
app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: true, limit: '50kb' }));

app.use(cookieParser());

// ==========================================
// CSRF-ЗАЩИТА (double-submit cookie)
// ==========================================
app.use((req, res, next) => {
  // Читаем токен из cookie
  let csrfToken = req.cookies.csrf_token;

  // Если нет — генерируем
  if (!csrfToken) {
    csrfToken = crypto.randomBytes(32).toString('hex');
    res.cookie('csrf_token', csrfToken, {
      httpOnly: false,          // должен быть доступен JS для отправки в заголовке
      secure: isProd,
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });
  }

  // Проверяем токен на изменяющих запросах
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
    // Исключения — эндпоинты, где cookie ещё нет (login) или где CSRF не нужен (публичные формы)
    const exempt = [
      '/api/login',
      '/api/consultation',
      '/api/offer'
    ];

    if (!exempt.includes(req.path)) {
      const headerToken = req.get('x-csrf-token') || req.body?._csrf;
      if (!headerToken || headerToken !== csrfToken) {
        logSecurityEvent('csrf_failed', {
          method: req.method,
          path: req.path,
          ip: req.ip,
          ua: req.get('user-agent') || ''
        });
        return res.status(403).json({ error: 'CSRF token invalid' });
      }
    }
  }

  next();
});

app.use(cors({
  origin: isProd
    ? ['https://lkmotor.ru', 'https://www.lkmotor.ru']
    : 'http://localhost:5173',
  credentials: true
}));

// ==========================================
// 5. РАЗДАЧА СТАТИКИ И ФРОНТЕНДА
// ==========================================

// ===== ЗАЩИТА: запрещаем отдавать опасные файлы =====
app.use((req, res, next) => {
  // Разрешаем JS/CSS из /src/ и /admin/ — они нужны фронту
  if (/^\/(src|admin)\//.test(req.path)) return next();

  // Запрещаем опасные расширения
  if (/\.(db|sqlite|db-shm|db-wal|env|json|js|md|log|bak|sql|sh|yml|yaml)$/i.test(req.path)) {
    return res.status(404).send('Not found');
  }
  next();
});

// ===== СТАТИКА: только публичные папки =====
app.use(express.static(path.join(__dirname, 'public'), { dotfiles: 'deny' }));
app.use('/src', express.static(path.join(__dirname, 'src'), { dotfiles: 'deny' }));
app.use('/admin', express.static(path.join(__dirname, 'admin'), { dotfiles: 'deny' }));
app.use('/news', express.static(path.join(__dirname, 'news'), { dotfiles: 'deny' }));

// ===== HTML-страницы в корне — отдаём явно =====
const PUBLIC_HTML = ['index', 'about', 'news', 'privacy', 'terms', 'vacancies'];

PUBLIC_HTML.forEach((page) => {
  app.get(`/${page}.html`, (req, res) => {
    const pagePath = path.join(__dirname, `${page}.html`);
    if (fs.existsSync(pagePath)) {
      res.sendFile(pagePath);
    } else {
      res.status(404).send('Страница не найдена');
    }
  });
});

// Обработка корневого запроса
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ==========================================
// 6. RATE LIMITERS
// ==========================================

// Единый обработчик ответа 429 + лог в консоль (для Шага 7 — заменим на файл)
const rateLimitHandler = (message) => (req, res) => {
  logSecurityEvent('rate_limit', {
    method: req.method,
    path: req.originalUrl,
    ip: req.ip,
    ua: req.get('user-agent') || ''
  });
  console.warn(`[RATE LIMIT] ${new Date().toISOString()} | ${req.method} ${req.originalUrl} | IP: ${req.ip}`);
  res.status(429).json({ error: message });
};

// express-rate-limit@8.x: обязательный validate при trust proxy
const rlValidate = { trustProxy: false };
const rlKey = (req) => ipKeyGenerator(req.ip);
const rlBase = {
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: rlKey,
  validate: rlValidate
};

// ----- 6.1. Глобальный лимит на всё /api -----
const globalLimiter = rateLimit({
  ...rlBase,
  windowMs: 15 * 60 * 1000,
  limit: 300,
  handler: rateLimitHandler('Слишком много запросов. Попробуйте позже.')
});

// ----- 6.2. Аутентификация (login/logout) -----
const authLimiter = rateLimit({
  ...rlBase,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,     // успешные входы не тратят квоту
  handler: rateLimitHandler('Слишком много попыток входа. Повторите через 15 минут.')
});

// ----- 6.3. Изменяющие операции (POST/PUT/DELETE) -----
const writeLimiter = rateLimit({
  ...rlBase,
  windowMs: 15 * 60 * 1000,
  limit: 30,
  skipFailedRequests: true,         // 400-е от валидации не тратят квоту
  handler: rateLimitHandler('Слишком много изменяющих запросов. Подождите 15 минут.')
});

// ----- 6.4. Публичные формы (consultation / offer) -----
const publicFormLimiter = rateLimit({
  ...rlBase,
  windowMs: 10 * 60 * 1000,
  limit: 5,
  handler: rateLimitHandler('Слишком много заявок с вашего адреса. Пожалуйста, подождите 10 минут.')
});

// ----- 6.5. Чтение публичных данных (news / vacancies) -----
const readLimiter = rateLimit({
  ...rlBase,
  windowMs: 60 * 1000,
  limit: 60,
  handler: rateLimitHandler('Слишком много запросов. Подождите минуту.')
});

// ----- 6.6. /api/me (частый опрос из кабинета) -----
const meLimiter = rateLimit({
  ...rlBase,
  windowMs: 60 * 1000,
  limit: 30,
  handler: rateLimitHandler('Слишком много запросов к /api/me. Подождите минуту.')
});

// Глобальный лимит на всё API — ставится ПОСЛЕ статики и ДО конкретных /api-роутов
app.use('/api', globalLimiter);

// ==========================================
// 7. НАСТРОЙКА ПОЧТОВОГО ТРАНСПОРТА
// ==========================================
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.beget.com',
  port: Number(process.env.SMTP_PORT) || 465,
  secure: true,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  },
  tls: {
    rejectUnauthorized: false
  },
  connectionTimeout: 7000,
  greetingTimeout: 5000
});

// ==========================================
// 8. ПРОВЕРКА АВТОРИЗАЦИИ И РОЛЕЙ
// ==========================================
function authMiddleware(req, res, next) {
  const sessionToken = req.cookies.auth_token;
  if (!sessionToken) {
    return res.status(401).json({ error: 'Не авторизован' });
  }

  const session = db.prepare(`
    SELECT s.token, u.* FROM sessions s
    JOIN users u ON s.user_id = u.id
    WHERE s.token = ? AND datetime(s.expires_at) > datetime('now')
  `).get(sessionToken);

  if (!session) {
    res.clearCookie('auth_token');
    return res.status(401).json({ error: 'Сессия истекла' });
  }

  req.user = session;
  next();
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Доступ запрещен: требуются права администратора' });
  }
  next();
}

// ==========================================
// 9. НАСТРОЙКА ЗАГРУЗКИ ИЗОБРАЖЕНИЙ (с проверкой magic bytes)
// ==========================================

// Размер файла — через .env, легко увеличить без правок кода
const UPLOAD_MAX_SIZE_MB = Number(process.env.UPLOAD_MAX_SIZE_MB) || 5;
const UPLOAD_MAX_SIZE_BYTES = UPLOAD_MAX_SIZE_MB * 1024 * 1024;

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, 'public', 'img');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    // Пока сохраняем с исходным расширением — magic bytes переименуют при необходимости
    const ext = path.extname(file.originalname).toLowerCase() || '.bin';
    const uniqueName = `news-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: UPLOAD_MAX_SIZE_BYTES },
  fileFilter: (req, file, cb) => {
    // Первичный фильтр (не защита, а UX): отсеиваем явный мусор по MIME.
    // Реальная проверка — ниже, через magic bytes.
    const allowed = /jpeg|jpg|png|webp/;
    const mimeMatch = allowed.test(file.mimetype);
    const extMatch = allowed.test(path.extname(file.originalname).toLowerCase());
    if (mimeMatch && extMatch) {
      return cb(null, true);
    }
    cb(new Error('Разрешены только форматы изображений: JPG, PNG, WEBP'));
  }
});

// ===== ПРОВЕРКА РЕАЛЬНОЙ СИГНАТУРЫ ФАЙЛА (magic bytes) =====
// Запускается ПОСЛЕ multer, но ДО основной логики роута.
// Если формат не совпадает с заявленным — переименовывает под реальный.
// Если формат запрещён — удаляет файл и возвращает 400.
async function validateImageMagicBytes(req, res, next) {
  if (!req.file) return next();

  const originalPath = req.file.path;

  try {
    const detected = await fileTypeFromFile(originalPath);

    // Не удалось определить — неизвестный формат
    if (!detected) {
      safeUnlink(originalPath);
      logSecurityEvent('upload_blocked', {
        path: req.originalUrl,
        ip: req.ip,
        ua: req.get('user-agent') || '',
        filename: req.file.originalname,
        reason: 'тип не определён'
      });
      console.warn(`[UPLOAD BLOCKED] ${new Date().toISOString()} | ${req.method} ${req.originalUrl} | IP: ${req.ip} | Файл: ${req.file.originalname} | Причина: не удалось определить тип`);
      return res.status(400).json({ error: 'Не удалось определить тип файла. Загрузите JPEG, PNG или WEBP.' });
    }

    // Разрешённые форматы
    const ALLOWED_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
    const ALLOWED_EXTS = ['jpg', 'jpeg', 'png', 'webp'];

    if (!ALLOWED_MIMES.includes(detected.mime) || !ALLOWED_EXTS.includes(detected.ext)) {
      safeUnlink(originalPath);
      logSecurityEvent('upload_blocked', {
        path: req.originalUrl,
        ip: req.ip,
        ua: req.get('user-agent') || '',
        filename: req.file.originalname,
        realMime: detected.mime,
        realExt: detected.ext,
        reason: 'формат не в белом списке'
      });
      console.warn(`[UPLOAD BLOCKED] ${new Date().toISOString()} | ${req.method} ${req.originalUrl} | IP: ${req.ip} | Файл: ${req.file.originalname} | Реальный тип: ${detected.mime} (${detected.ext}) | Причина: формат не в белом списке`);
      return res.status(400).json({
        error: `Формат ${detected.mime} запрещён. Разрешены только JPEG, PNG, WEBP.`
      });
    }

    // Вариант B: если расширение не совпадает с реальным — переименовываем
    const realExt = detected.ext === 'jpeg' ? 'jpg' : detected.ext;
    const currentExt = path.extname(req.file.filename).replace('.', '').toLowerCase();

    if (realExt !== currentExt) {
      const newFilename = req.file.filename.replace(/\.[^.]+$/, `.${realExt}`);
      const newPath = path.join(path.dirname(originalPath), newFilename);

      fs.renameSync(originalPath, newPath);

      logSecurityEvent('upload_renamed', {
        path: req.originalUrl,
        ip: req.ip,
        originalName: req.file.originalname,
        newName: newFilename,
        realMime: detected.mime
      });
      console.log(`[UPLOAD RENAMED] ${new Date().toISOString()} | ${req.file.originalname} → ${newFilename} (реальный формат: ${detected.mime})`);

      req.file.path = newPath;
      req.file.filename = newFilename;
    }

    next();
  } catch (err) {
    console.error('Ошибка проверки magic bytes:', err);
    safeUnlink(originalPath);
    return res.status(500).json({ error: 'Ошибка при обработке изображения' });
  }
}

// Хелпер: безопасное удаление (не падает, если файла уже нет)
function safeUnlink(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (e) {
    console.error('Не удалось удалить файл:', filePath, e.message);
  }
}

// ==========================================
// 10. API АВТОРИЗАЦИИ
// ==========================================
app.post('/api/login', authLimiter, (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Укажите логин и пароль' });
  }

  const trimmedUsername = username.trim();
  const user = db.prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)').get(trimmedUsername);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    logSecurityEvent('login_failed', {
      username: trimmedUsername,
      ip: req.ip,
      ua: req.get('user-agent') || ''
    });
    return res.status(401).json({ error: 'Неверный логин или пароль' });
  }

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, user.id, expiresAt);

  res.cookie('auth_token', token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });

  logSecurityEvent('login_success', {
    userId: user.id,
    username: user.username,
    role: user.role,
    ip: req.ip,
    ua: req.get('user-agent') || ''
  });

  res.json({
    success: true,
    user: {
      id: user.id,
      username: user.username,
      company: user.company,
      role: user.role
    }
  });
});

app.get('/api/me', meLimiter, authMiddleware, (req, res) => {
  const u = req.user;
  res.json({
    id: u.id,
    username: u.username,
    company: u.company,
    phone: u.phone,
    email: u.email,
    contractNumber: u.contract_number,
    productTypes: u.product_types ? JSON.parse(u.product_types) : [],
    contractStartDate: u.contract_start,
    contractEndDate: u.contract_end,
    managerName: u.manager_name,
    managerPhone: u.manager_phone,
    managerEmail: u.manager_email || '',
    deliveryAddress: u.delivery_address,
    role: u.role
  });
});

app.post('/api/logout', writeLimiter, (req, res) => {
  const token = req.cookies.auth_token;
  if (token) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }
  res.clearCookie('auth_token');
  res.json({ success: true });
});

// ==========================================
// 11. API УПРАВЛЕНИЯ ПОЛЬЗОВАТЕЛЯМИ (только админ)
// ==========================================
app.get('/api/admin/users', readLimiter, authMiddleware, adminOnly, (req, res) => {
  const users = db.prepare(`
    SELECT id, username, company, inn, phone, email, contract_number, product_types, 
           contract_start, contract_end, manager_name, manager_phone, manager_email,
           delivery_address, role, created_at 
    FROM users WHERE role != 'admin' ORDER BY id DESC
  `).all();

  res.json(users.map(u => ({
    ...u,
    contractNumber: u.contract_number,
    productTypes: u.product_types ? JSON.parse(u.product_types) : [],
    contractStartDate: u.contract_start,
    contractEndDate: u.contract_end,
    managerName: u.manager_name,
    managerPhone: u.manager_phone,
    managerEmail: u.manager_email || '',
    deliveryAddress: u.delivery_address
  })));
});

app.post('/api/admin/users', writeLimiter, authMiddleware, adminOnly, (req, res) => {
  const {
    username, password, company, inn, phone, email,
    contractNumber, productTypes, contractStartDate,
    contractEndDate, managerName, managerPhone, managerEmail, deliveryAddress
  } = req.body;

  if (!username || !password || !company) {
    return res.status(400).json({ error: 'Заполните обязательные поля' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(username.trim());
  if (existing) {
    return res.status(400).json({ error: 'Пользователь с таким логином уже существует' });
  }

  const passwordHash = bcrypt.hashSync(password.trim(), 12);
  const productsJson = JSON.stringify(Array.isArray(productTypes) ? productTypes : (productTypes ? [productTypes] : []));

  db.prepare(`
    INSERT INTO users (
      username, password_hash, company, inn, phone, email,
      contract_number, product_types, contract_start,
      contract_end, manager_name, manager_phone, manager_email, delivery_address, role
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'client')
  `).run(
    username.trim(), passwordHash, company.trim(), inn ? inn.trim() : '', phone || '', email || '',
    contractNumber || '', productsJson, contractStartDate || '',
    contractEndDate || '', managerName || '', managerPhone || '', managerEmail || '', deliveryAddress || ''
  );

  logSecurityEvent('user_created', {
    adminId: req.user.id,
    adminUsername: req.user.username,
    newUsername: username.trim(),
    company: company.trim(),
    ip: req.ip
  });

  res.json({ success: true });
});

app.put('/api/admin/users/:id', writeLimiter, authMiddleware, adminOnly, (req, res) => {
  const { id } = req.params;
  const {
    username, password, company, inn, phone, email,
    contractNumber, productTypes, contractStartDate,
    contractEndDate, managerName, managerPhone, managerEmail, deliveryAddress
  } = req.body;

  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return res.status(400).json({ error: 'Некорректный ID пользователя' });
  }

  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(numericId);
  if (!target) return res.status(404).json({ error: 'Пользователь не найден' });

  if (!username || !company) {
    return res.status(400).json({ error: 'Заполните обязательные поля' });
  }

  let hash = target.password_hash;
  if (password && password.trim().length > 0) {
    hash = bcrypt.hashSync(password.trim(), 12);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(numericId);
  }

  const productsJson = JSON.stringify(Array.isArray(productTypes) ? productTypes : (productTypes ? [productTypes] : []));

  db.prepare(`
    UPDATE users SET
      username = ?, password_hash = ?, company = ?, inn = ?, phone = ?, email = ?,
      contract_number = ?, product_types = ?, contract_start = ?,
      contract_end = ?, manager_name = ?, manager_phone = ?, manager_email = ?, delivery_address = ?
    WHERE id = ?
  `).run(
    username.trim(), hash, company.trim(), inn ? inn.trim() : '', phone || '', email || '',
    contractNumber || '', productsJson, contractStartDate || '',
    contractEndDate || '', managerName || '', managerPhone || '', managerEmail || '', deliveryAddress || '',
    numericId
  );

  res.json({ success: true });
});
app.delete('/api/admin/users/:id', writeLimiter, authMiddleware, adminOnly, (req, res) => {
  const numericId = Number(req.params.id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return res.status(400).json({ error: 'Некорректный ID пользователя' });
  }

  const target = db.prepare('SELECT username, company FROM users WHERE id = ?').get(numericId);
  db.prepare('DELETE FROM users WHERE id = ? AND role != ?').run(numericId, 'admin');

  logSecurityEvent('user_deleted', {
    adminId: req.user.id,
    adminUsername: req.user.username,
    deletedId: numericId,
    deletedUsername: target?.username || 'unknown',
    ip: req.ip
  });

  res.json({ success: true });
});

// ==========================================
// 11.1. API УПРАВЛЕНИЯ ЗАЯВКАМИ НА ПРОДЛЕНИЕ (только админ)
// ==========================================

// Список всех заявок
app.get('/api/admin/renewal-requests', readLimiter, authMiddleware, adminOnly, (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT id, user_id, contract_number, company, phone, email,
             manager_name, manager_phone, comment, status, created_at
      FROM renewal_requests
      ORDER BY 
        CASE status 
          WHEN 'new' THEN 1 
          WHEN 'in_progress' THEN 2 
          WHEN 'done' THEN 3 
          ELSE 4 
        END,
        created_at DESC
    `).all();

    res.json(rows);
  } catch (err) {
    console.error('Ошибка загрузки заявок:', err);
    res.status(500).json({ error: 'Ошибка загрузки заявок' });
  }
});

// Смена статуса заявки
app.put('/api/admin/renewal-requests/:id', writeLimiter, authMiddleware, adminOnly, (req, res) => {
  try {
    const numericId = Number(req.params.id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return res.status(400).json({ error: 'Некорректный ID заявки' });
    }

    const { status } = req.body;
    const ALLOWED = ['new', 'in_progress', 'done'];
    if (!ALLOWED.includes(status)) {
      return res.status(400).json({ error: `Статус должен быть одним из: ${ALLOWED.join(', ')}` });
    }

    const existing = db.prepare('SELECT id FROM renewal_requests WHERE id = ?').get(numericId);
    if (!existing) {
      return res.status(404).json({ error: 'Заявка не найдена' });
    }

    db.prepare('UPDATE renewal_requests SET status = ? WHERE id = ?').run(status, numericId);

    logSecurityEvent('renewal_status_changed', {
      adminId: req.user.id,
      adminUsername: req.user.username,
      requestId: numericId,
      newStatus: status,
      ip: req.ip
    });

    res.json({ success: true });
  } catch (err) {
    console.error('Ошибка смены статуса заявки:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Удаление заявки
app.delete('/api/admin/renewal-requests/:id', writeLimiter, authMiddleware, adminOnly, (req, res) => {
  try {
    const numericId = Number(req.params.id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return res.status(400).json({ error: 'Некорректный ID заявки' });
    }

    const existing = db.prepare('SELECT id, company FROM renewal_requests WHERE id = ?').get(numericId);
    if (!existing) {
      return res.status(404).json({ error: 'Заявка не найдена' });
    }

    db.prepare('DELETE FROM renewal_requests WHERE id = ?').run(numericId);

    logSecurityEvent('renewal_deleted', {
      adminId: req.user.id,
      adminUsername: req.user.username,
      requestId: numericId,
      company: existing.company,
      ip: req.ip
    });

    res.json({ success: true });
  } catch (err) {
    console.error('Ошибка удаления заявки:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ==========================================
// 11.2. API УПРАВЛЕНИЯ ЗАЯВКАМИ НА ОТГРУЗКУ (только админ)
// ==========================================

// ----- Список всех заявок с фильтрами -----
app.get('/api/admin/orders', readLimiter, authMiddleware, adminOnly, (req, res) => {
  try {
    const { status, from, to, search } = req.query;

    let sql = `
            SELECT id, user_id, company, inn, contract_number, product_types, product,
             unit, delivery_address,
             volume, comment, manager_name, manager_phone,
             status, created_by, created_by_role,
             created_at, updated_at, processed_at
      FROM orders
      WHERE 1=1
    `;
    const params = [];

    // Фильтр по статусу
    const ALLOWED_STATUSES = ['new', 'confirmed', 'in_progress', 'done'];
    if (status && ALLOWED_STATUSES.includes(status)) {
      sql += ` AND status = ?`;
      params.push(status);
    }

    // Фильтр по дате
    if (from) {
      sql += ` AND date(created_at) >= date(?)`;
      params.push(from);
    }
    if (to) {
      sql += ` AND date(created_at) <= date(?)`;
      params.push(to);
    }

    // Поиск по компании/договору
    if (search && String(search).trim().length > 0) {
      const s = `%${String(search).trim().substring(0, 100)}%`;
      sql += ` AND (company LIKE ? OR contract_number LIKE ? OR volume LIKE ?)`;
      params.push(s, s, s);
    }

    sql += `
      ORDER BY
        CASE status
          WHEN 'new' THEN 1
          WHEN 'confirmed' THEN 2
          WHEN 'in_progress' THEN 3
          WHEN 'done' THEN 4
          ELSE 5
        END,
        created_at DESC
      LIMIT 500
    `;

    const rows = db.prepare(sql).all(...params);

    res.json(rows);
  } catch (err) {
    console.error('Ошибка загрузки заявок:', err);
    res.status(500).json({ error: 'Ошибка загрузки заявок' });
  }
});

// ----- Создание заявки менеджером (для клиента) -----
app.post('/api/admin/orders', writeLimiter, authMiddleware, adminOnly, async (req, res) => {
  try {
    const { user_id, product, volume, unit, comment } = req.body;

    // ===== 1. ВАЛИДАЦИЯ =====
    const numericUserId = Number(user_id);
    if (!Number.isInteger(numericUserId) || numericUserId <= 0) {
      return res.status(400).json({ error: 'Выберите клиента' });
    }

    const cleanProduct = sanitizeOrderInput(product, 200);
    const cleanVolume = sanitizeOrderInput(volume, 50);
    const cleanComment = sanitizeOrderInput(comment, 1000);

    const ALLOWED_UNITS = ['тонн', 'м³'];
    const cleanUnit = ALLOWED_UNITS.includes(unit) ? unit : 'тонн';

    const volumeNumber = parseFloat(String(cleanVolume).replace(',', '.'));
    if (!cleanVolume || isNaN(volumeNumber) || volumeNumber <= 0) {
      return res.status(400).json({ error: 'Укажите корректный объём (число больше 0)' });
    }
    if (volumeNumber > 1000000) {
      return res.status(400).json({ error: 'Слишком большой объём' });
    }

    const normalizedVolume = String(Math.round(volumeNumber * 1000) / 1000);

    if (!cleanProduct) {
      return res.status(400).json({ error: 'Укажите продукцию' });
    }

    // ===== 2. ПРОВЕРКА КЛИЕНТА =====
    const client = db.prepare('SELECT * FROM users WHERE id = ? AND role != ?').get(numericUserId, 'admin');
    if (!client) {
      return res.status(404).json({ error: 'Клиент не найден' });
    }

    // ===== 3. ЗАПИСЬ =====
    const result = db.prepare(`
      INSERT INTO orders (
        user_id, company, inn, contract_number, product_types, product, unit,
        delivery_address, volume, comment, manager_name, manager_phone,
        status, created_by, created_by_role, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, 'admin', CURRENT_TIMESTAMP)
    `).run(
      client.id,
      client.company || client.username,
      client.inn || '',
      client.contract_number || '',
      client.product_types || '[]',
      cleanProduct,
      cleanUnit,
      client.delivery_address || '',
      normalizedVolume,
      cleanComment,
      client.manager_name || '',
      client.manager_phone || '',
      req.user.id
    );

    const orderId = result.lastInsertRowid;

    // ===== 4. ЛОГ =====
    logSecurityEvent('order_created_by_admin', {
      orderId,
      adminId: req.user.id,
      adminUsername: req.user.username,
      clientId: client.id,
      clientUsername: client.username,
      company: client.company,
      product: cleanProduct,
      volume: normalizedVolume,
      unit: cleanUnit,
      ip: req.ip
    });

    // ===== 5. ПИСЬМО =====
    let productList = '—';
    try {
      const parsed = JSON.parse(client.product_types || '[]');
      if (Array.isArray(parsed) && parsed.length > 0) {
        productList = parsed.join(', ');
      }
    } catch (e) { /* ignore */ }

    const mailText = `
Заявка на отгрузку продукции №${orderId} (создана менеджером)

КЛИЕНТ:
  Компания: ${client.company || client.username}
  Логин: ${client.username}
  ИНН: ${client.inn || '—'}
  Телефон: ${client.phone || '—'}
  Email: ${client.email || '—'}
  Адрес доставки: ${client.delivery_address || '—'}

ДОГОВОР:
  Номер: ${client.contract_number || 'Б/Н'}
  Период: с ${client.contract_start || '—'} по ${client.contract_end || '—'}
  Продукция по договору: ${productList}

ЗАЯВКА:
  Продукция: ${cleanProduct}
  Объём: ${normalizedVolume} ${cleanUnit}
  Комментарий: ${cleanComment || '—'}

СОЗДАЛ:
  ${req.user.username} (${req.user.role})

МЕНЕДЖЕР КЛИЕНТА:
  ${client.manager_name || '—'} (${client.manager_phone || '—'})

---
Заявка №${orderId} от ${new Date().toLocaleString('ru-RU')}
IP: ${req.ip}
    `.trim();

    const recipients = [process.env.MAIL_TARGET || 'info@lkmotor.ru'];
    if (client.manager_email && isValidEmail(client.manager_email)) {
      recipients.push(client.manager_email);
    }

    try {
      await transporter.sendMail({
        from: process.env.SMTP_USER,
        to: recipients.join(', '),
        subject: `Заявка №${orderId} (создана менеджером): ${client.company || client.username}`,
        text: mailText
      });
    } catch (mailErr) {
      console.error('[MAIL ERROR] order/admin:', mailErr.message);
      logSecurityEvent('order_mail_failed', { orderId, error: mailErr.message });
    }

    res.json({ success: true, orderId });
  } catch (err) {
    console.error('Ошибка POST /api/admin/orders:', err);
    logSecurityEvent('order_create_error', {
      adminId: req.user.id,
      error: err.message
    });
    res.status(500).json({ error: 'Не удалось создать заявку' });
  }
});

// ----- Экспорт заявок в CSV (для 1С / Excel) -----
app.get('/api/admin/orders/export', authMiddleware, adminOnly, (req, res) => {
  try {
    const { status } = req.query;

    let sql = `
            SELECT id, created_at, company, inn, contract_number, product_types,
             product, unit, volume, comment, delivery_address,
             manager_name, manager_phone,
             status, processed_at
      FROM orders
      WHERE 1=1
    `;
    const params = [];

    const ALLOWED_STATUSES = ['new', 'confirmed', 'in_progress', 'done'];
    if (status && ALLOWED_STATUSES.includes(status)) {
      sql += ` AND status = ?`;
      params.push(status);
    }

    sql += ` ORDER BY created_at DESC`;

    const rows = db.prepare(sql).all(...params);

    // Заголовки CSV
    const headers = [
      'Номер', 'Дата', 'Компания', 'ИНН', 'Договор',
      'Продукция', 'Объём', 'Ед. изм.', 'Комментарий', 'Адрес доставки',
      'Менеджер', 'Телефон менеджера', 'Статус', 'Дата обработки'
    ];

    const STATUS_RU = {
      'new': 'Новая',
      'confirmed': 'Подтверждена',
      'in_progress': 'В работе',
      'done': 'Выполнена'
    };

    // Формируем CSV
    const lines = [headers.join(';')];

    rows.forEach(r => {
      let products = '—';
      try {
        const parsed = JSON.parse(r.product_types || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) {
          products = parsed.join(', ');
        }
      } catch (e) { /* ignore */ }

      // Продукция: сначала product (конкретная из заявки), иначе product_types (по договору)
      const productDisplay = r.product || products;

      const line = [
        r.id,
        r.created_at || '',
        r.company || '',
        r.inn || '',
        r.contract_number || '',
        productDisplay,
        r.volume || '',
        r.unit || 'тонн',
        r.comment || '',
        r.delivery_address || '',
        r.manager_name || '',
        r.manager_phone || '',
        STATUS_RU[r.status] || r.status,
        r.processed_at || ''
      ].map(escapeCsvCell).join(';');

      lines.push(line);
    });

    const csv = '\uFEFF' + lines.join('\r\n'); // BOM для Excel/1С

    const fileName = `orders-${new Date().toISOString().split('T')[0]}.csv`;

    logSecurityEvent('order_exported', {
      adminId: req.user.id,
      adminUsername: req.user.username,
      count: rows.length,
      statusFilter: status || 'all',
      ip: req.ip
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(csv);
  } catch (err) {
    console.error('Ошибка экспорта заявок:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ----- Получить одну заявку -----
app.get('/api/admin/orders/:id', readLimiter, authMiddleware, adminOnly, (req, res) => {
  try {
    const numericId = Number(req.params.id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return res.status(400).json({ error: 'Некорректный ID заявки' });
    }

    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(numericId);
    if (!row) {
      return res.status(404).json({ error: 'Заявка не найдена' });
    }

    res.json(row);
  } catch (err) {
    console.error('Ошибка получения заявки:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ----- Смена статуса заявки -----
app.put('/api/admin/orders/:id', writeLimiter, authMiddleware, adminOnly, (req, res) => {
  try {
    const numericId = Number(req.params.id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return res.status(400).json({ error: 'Некорректный ID заявки' });
    }

    const { status, admin_comment } = req.body;

    const ALLOWED_STATUSES = ['new', 'confirmed', 'in_progress', 'done'];
    if (!status || !ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({ error: `Статус должен быть одним из: ${ALLOWED_STATUSES.join(', ')}` });
    }

    const existing = db.prepare('SELECT id, company, status FROM orders WHERE id = ?').get(numericId);
    if (!existing) {
      return res.status(404).json({ error: 'Заявка не найдена' });
    }

    // Комментарий админа — санитизация + обрезка
    const cleanAdminComment = sanitizeOrderInput(admin_comment, 1000);

    // Обновляем статус + updated_at + processed_at (если done) + admin_comment
    const processedAt = status === 'done' ? new Date().toISOString() : null;

    db.prepare(`
      UPDATE orders
      SET status = ?, updated_at = CURRENT_TIMESTAMP,
          processed_at = COALESCE(?, processed_at),
          admin_comment = ?
      WHERE id = ?
    `).run(status, processedAt, cleanAdminComment, numericId);

    logSecurityEvent('order_status_changed', {
      adminId: req.user.id,
      adminUsername: req.user.username,
      orderId: numericId,
      oldStatus: existing.status,
      newStatus: status,
      adminComment: cleanAdminComment || null,
      ip: req.ip
    });

    res.json({ success: true });
  } catch (err) {
    console.error('Ошибка смены статуса заявки:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ----- Удаление заявки -----
app.delete('/api/admin/orders/:id', writeLimiter, authMiddleware, adminOnly, (req, res) => {
  try {
    const numericId = Number(req.params.id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return res.status(400).json({ error: 'Некорректный ID заявки' });
    }

    const existing = db.prepare('SELECT id, company FROM orders WHERE id = ?').get(numericId);
    if (!existing) {
      return res.status(404).json({ error: 'Заявка не найдена' });
    }

    db.prepare('DELETE FROM orders WHERE id = ?').run(numericId);

    logSecurityEvent('order_deleted', {
      adminId: req.user.id,
      adminUsername: req.user.username,
      orderId: numericId,
      company: existing.company,
      ip: req.ip
    });

    res.json({ success: true });
  } catch (err) {
    console.error('Ошибка удаления заявки:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ==========================================
// 12. API ЗАЯВОК (клиент)
// ==========================================
app.post('/api/orders', writeLimiter, authMiddleware, async (req, res) => {
  const u = req.user;

  try {
    // ===== 1. ВАЛИДАЦИЯ И САНИТИЗАЦИЯ =====
    const cleanProduct = sanitizeOrderInput(req.body.product, 200);
    const cleanVolume = sanitizeOrderInput(req.body.volume, 50);
    const cleanComment = sanitizeOrderInput(req.body.comment, 1000);

    // Единица измерения — только из белого списка
    const ALLOWED_UNITS = ['тонн', 'м³'];
    const cleanUnit = ALLOWED_UNITS.includes(req.body.unit) ? req.body.unit : 'тонн';

    // Валидация объёма — должно быть число > 0
    const volumeNumber = parseFloat(String(cleanVolume).replace(',', '.'));
    if (!cleanVolume || isNaN(volumeNumber) || volumeNumber <= 0) {
      return res.status(400).json({ error: 'Укажите корректный объём (число больше 0)' });
    }
    if (volumeNumber > 1000000) {
      return res.status(400).json({ error: 'Слишком большой объём (макс. 1 000 000)' });
    }

    // Нормализуем объём — до 3 знаков после запятой
    const normalizedVolume = String(Math.round(volumeNumber * 1000) / 1000);

    // ===== 2. ЗАПИСЬ В БД =====
    const result = db.prepare(`
      INSERT INTO orders (
        user_id, company, inn, contract_number, product_types, product, unit,
        delivery_address, volume, comment, manager_name, manager_phone,
        status, created_by, created_by_role, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, 'client', CURRENT_TIMESTAMP)
    `).run(
      u.id,
      u.company || u.username,
      u.inn || '',
      u.contract_number || '',
      u.product_types || '[]',
      cleanProduct,
      cleanUnit,
      u.delivery_address || '',
      normalizedVolume,
      cleanComment,
      u.manager_name || '',
      u.manager_phone || '',
      u.id
    );

    const orderId = result.lastInsertRowid;

    // ===== 3. ЛОГИРОВАНИЕ =====
    logSecurityEvent('order_created', {
      orderId,
      userId: u.id,
      username: u.username,
      company: u.company,
      product: cleanProduct,
      volume: normalizedVolume,
      unit: cleanUnit,
      ip: req.ip
    });

    // ===== 4. ПИСЬМО =====
    let productList = '—';
    try {
      const parsed = JSON.parse(u.product_types || '[]');
      if (Array.isArray(parsed) && parsed.length > 0) {
        productList = parsed.join(', ');
      }
    } catch (e) { /* ignore */ }

    const mailText = `
Новая заявка на отгрузку продукции №${orderId}

КЛИЕНТ:
  Компания: ${u.company || u.username}
  Логин: ${u.username}
  ИНН: ${u.inn || '—'}
  Телефон: ${u.phone || '—'}
  Email: ${u.email || '—'}
  Адрес доставки: ${u.delivery_address || '—'}

ДОГОВОР:
  Номер: ${u.contract_number || 'Б/Н'}
  Период: с ${u.contract_start || '—'} по ${u.contract_end || '—'}
  Продукция по договору: ${productList}

ЗАЯВКА:
  Продукция: ${cleanProduct || 'по договору'}
  Объём: ${normalizedVolume} ${cleanUnit}
  Комментарий: ${cleanComment || '—'}

МЕНЕДЖЕР:
  ${u.manager_name || '—'} (${u.manager_phone || '—'})

---
Заявка №${orderId} от ${new Date().toLocaleString('ru-RU')}
IP: ${req.ip}
    `.trim();

    const recipients = [process.env.MAIL_TARGET || 'info@lkmotor.ru'];
    if (u.manager_email && isValidEmail(u.manager_email)) {
      recipients.push(u.manager_email);
    }

    try {
      await transporter.sendMail({
        from: process.env.SMTP_USER,
        to: recipients.join(', '),
        subject: `Заявка №${orderId}: ${u.company || u.username} (договор ${u.contract_number || 'Б/Н'})`,
        text: mailText
      });
    } catch (mailErr) {
      console.error('[MAIL ERROR] Не удалось отправить заявку №' + orderId + ':', mailErr.message);
      logSecurityEvent('order_mail_failed', {
        orderId,
        error: mailErr.message
      });
    }

    res.json({
      success: true,
      message: 'Заявка успешно зарегистрирована',
      orderId
    });

  } catch (err) {
    console.error('Ошибка /api/orders:', err);
    logSecurityEvent('order_error', {
      userId: u.id,
      error: err.message
    });
    res.status(500).json({ error: 'Не удалось отправить заявку' });
  }
});

// ==========================================
// 12.1. API ЗАЯВКИ НА ПРОДЛЕНИЕ ДОГОВОРА
// ==========================================
app.post('/api/renewal-request', writeLimiter, authMiddleware, async (req, res) => {
  const u = req.user;
  const { comment } = req.body;

  try {
    // 1. Записываем в БД
    const result = db.prepare(`
      INSERT INTO renewal_requests (
        user_id, contract_number, company, phone, email,
        manager_name, manager_phone, comment
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      u.id,
      u.contract_number || 'Б/Н',
      u.company || u.username,
      u.phone || '—',
      u.email || '—',
      u.manager_name || '—',
      u.manager_phone || '—',
      comment ? String(comment).trim().substring(0, 1000) : ''
    );

    const requestId = result.lastInsertRowid;

    // 2. Логируем событие
    logSecurityEvent('renewal_requested', {
      userId: u.id,
      username: u.username,
      company: u.company,
      contractNumber: u.contract_number,
      requestId,
      ip: req.ip
    });

    // 3. Отправляем письмо (не блокируем ответ, если SMTP упал)
    const mailText = `
Заявка на продление договора

Компания: ${u.company || u.username}
Логин: ${u.username}
Договор: ${u.contract_number || 'Б/Н'}
Договор истёк: ${u.contract_end || '—'}

Контакты клиента:
  Телефон: ${u.phone || '—'}
  Email: ${u.email || '—'}

Персональный менеджер:
  ${u.manager_name || '—'} (${u.manager_phone || '—'})

${comment ? `Комментарий клиента:\n${comment}\n` : ''}
---
Заявка №${requestId} от ${new Date().toLocaleString('ru-RU')}
IP: ${req.ip}
    `.trim();

    try {
      await transporter.sendMail({
        from: process.env.SMTP_USER,
        to: process.env.MAIL_TARGET || 'info@lkmotor.ru',
        subject: `Заявка на продление: ${u.company || u.username} (договор ${u.contract_number || 'Б/Н'})`,
        text: mailText
      });
    } catch (mailErr) {
      console.error('[MAIL ERROR] Не удалось отправить заявку на продление:', mailErr.message);
      logSecurityEvent('renewal_mail_failed', {
        requestId,
        userId: u.id,
        error: mailErr.message
      });
      // Не падаем — заявка уже в БД, менеджер увидит через админку
    }

    res.json({
      success: true,
      message: 'Заявка на продление отправлена',
      requestId
    });
  } catch (err) {
    console.error('Ошибка /api/renewal-request:', err);
    logSecurityEvent('renewal_error', {
      userId: u.id,
      error: err.message
    });
    res.status(500).json({ error: 'Не удалось отправить заявку' });
  }
});

// ==========================================
// 13. API ЗАЯВОК С ПУБЛИЧНЫХ ФОРМ
// ==========================================
app.post('/api/consultation', publicFormLimiter, async (req, res) => {
  try {
    const { name, phone, product, website_trap } = req.body;

    if (website_trap) {
      return res.json({ success: true });
    }

    if (!name || !phone) {
      return res.status(400).json({ error: 'Заполните обязательные поля' });
    }

    try {
      db.prepare('INSERT INTO consultation_leads (name, phone, product) VALUES (?, ?, ?)').run(
        String(name).trim(),
        String(phone).trim(),
        product || 'Консультация'
      );
    } catch (dbErr) {
      console.error('Ошибка записи лида в БД:', dbErr);
    }

    try {
      await transporter.sendMail({
        from: process.env.SMTP_USER,
        to: process.env.MAIL_TARGET || 'info@lkmotor.ru',
        subject: `Новая заявка на консультацию: ${product || 'Общая'}`,
        text: `Имя: ${name}\nТелефон: ${phone}\nПродукция/Услуга: ${product}`
      });
    } catch (mailErr) {
      console.error('Ошибка отправки email:', mailErr);
    }

    res.json({ success: true, message: 'Заявка успешно принята' });
  } catch (err) {
    console.error('Ошибка сервера /api/consultation:', err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  }
});

app.post('/api/offer', publicFormLimiter, async (req, res) => {
  try {
    const { name, phone, email, service, website_trap } = req.body;

    if (website_trap) {
      return res.json({ success: true });
    }

    if (!name || !phone) {
      return res.status(400).json({ error: 'Заполните обязательные поля' });
    }

    try {
      db.prepare('INSERT INTO consultation_leads (name, phone, product) VALUES (?, ?, ?)').run(
        String(name).trim(),
        String(phone).trim(),
        `${service || 'Услуга'} | Email: ${email || '—'}`
      );
    } catch (dbErr) {
      console.error('Ошибка записи предложения в БД:', dbErr);
    }

    try {
      await transporter.sendMail({
        from: process.env.SMTP_USER,
        to: process.env.MAIL_TARGET || 'info@lkmotor.ru',
        subject: `Новая заявка с сайта: ${service}`,
        text: `Имя: ${name}\nТелефон: ${phone}\nEmail: ${email || 'не указан'}\nУслуга: ${service}`
      });
    } catch (mailErr) {
      console.error('Ошибка отправки email:', mailErr);
    }

    res.json({ success: true, message: 'Заявка успешно принята' });
  } catch (err) {
    console.error('Ошибка сервера /api/offer:', err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  }
});

// ==========================================
// 14. API НОВОСТЕЙ
// ==========================================

// Получение списка новостей (публичный)
app.get('/api/news', readLimiter, (req, res) => {
  if (!fs.existsSync(NEWS_DATA_PATH)) return res.json([]);
  try {
    const news = JSON.parse(fs.readFileSync(NEWS_DATA_PATH, 'utf-8'));
    res.json(news);
  } catch (e) {
    res.json([]);
  }
});

// Публикация новой статьи
app.post('/api/admin/news', writeLimiter, authMiddleware, adminOnly, upload.single('imageFile'), validateImageMagicBytes, (req, res) => {
  const { title, category, excerpt, content, selectedImage, imageAlt } = req.body;

  if (!title || !content) {
    return res.status(400).json({ error: 'Заполните заголовок и содержание статьи' });
  }

  // ===== САНИТИЗАЦИЯ =====
  const cleanTitle = sanitizeText(title).trim();
  const cleanCategory = sanitizeText(category || 'Законодательство').trim();
  const cleanExcerpt = excerpt ? sanitizeText(excerpt).trim() : '';
  const cleanContent = sanitizeArticleContent(content);
  const cleanAlt = sanitizeText(imageAlt || title).trim();

  if (!cleanTitle || !cleanContent) {
    return res.status(400).json({ error: 'Заголовок или содержание пусты после очистки' });
  }
  if (cleanTitle.length > 200) {
    return res.status(400).json({ error: 'Заголовок слишком длинный (макс. 200 символов)' });
  }
  if (cleanExcerpt.length > 500) {
    return res.status(400).json({ error: 'Анонс слишком длинный (макс. 500 символов)' });
  }
  if (cleanContent.length > 500000) {
    return res.status(400).json({ error: 'Статья слишком большая (макс. 500 000 символов)' });
  }

  let imagePath = sanitizeImagePath(selectedImage);
  if (req.file) {
    imagePath = `/img/${req.file.filename}`;
  }

  const finalAlt = cleanAlt || cleanTitle;
  const slug = slugify(cleanTitle) || `news-${Date.now()}`;
  const fileName = `${slug}.html`;
  const pageUrl = `/news/${fileName}`;
  const now = new Date().toISOString().split('T')[0];

  const excerptText = cleanExcerpt || cleanContent.replace(/<[^>]+>/g, '').substring(0, 160) + '...';

  const article = {
    id: Date.now(),
    slug,
    title: cleanTitle,
    category: cleanCategory,
    excerpt: excerptText,
    content: cleanContent,
    image: imagePath,
    imageAlt: finalAlt,
    date: now,
    url: pageUrl
  };

  let allNews = [];
  if (fs.existsSync(NEWS_DATA_PATH)) {
    try {
      allNews = JSON.parse(fs.readFileSync(NEWS_DATA_PATH, 'utf-8'));
    } catch (e) {
      allNews = [];
    }
  }
  allNews.unshift(article);
  fs.writeFileSync(NEWS_DATA_PATH, JSON.stringify(allNews, null, 2), 'utf-8');

  if (!fs.existsSync(NEWS_DIR)) {
    fs.mkdirSync(NEWS_DIR, { recursive: true });
  }

  const articleHtml = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeAttr(article.title)} — ООО «ЛК-Мотор»</title>
  <meta name="description" content="${escapeAttr(article.excerpt)}">
  <link rel="canonical" href="https://lkmotor.ru${pageUrl}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${escapeAttr(article.title)}">
  <meta property="og:description" content="${escapeAttr(article.excerpt)}">
  <meta property="og:image" content="https://lkmotor.ru${escapeAttr(article.image)}">
  <link rel="stylesheet" href="/src/fonts.css">
  <link rel="stylesheet" href="/src/theme.css">
  <link rel="stylesheet" href="/src/header.css">
  <link rel="stylesheet" href="/src/style.css">
  <link rel="stylesheet" href="/src/footer.css">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
</head>
<body style="background:#ffffff;">
  <header style="background: rgba(5, 60, 60, 0.95);">
    <div class="container header-flex">
      <div class="header-left">
        <a href="/" class="logo-link"><img class="logo" src="/img/logo2.png" alt="ЛК-Мотор"></a>
      </div>
      <div class="header-right">
        <a href="/news.html" style="color:#ffffff; text-decoration:none; font-weight:700; font-size:14px;">
          <i class="fas fa-arrow-left"></i> Все новости
        </a>
      </div>
    </div>
  </header>
  <main style="padding-top: 100px; padding-bottom: 70px;">
    <article class="wrap" style="max-width: 820px;">
      <nav style="font-size: 13px; color: #64748b; margin-bottom: 20px;">
        <a href="/" style="color: #053c3c; text-decoration: none;">Главная</a> / 
        <a href="/news.html" style="color: #053c3c; text-decoration: none;">Все новости</a> / 
        <span>${escapeAttr(article.category)}</span>
      </nav>
      <span class="news-subtitle-tag" style="margin-bottom: 14px;">${escapeAttr(article.category)}</span>
      <h1 style="font-size: clamp(26px, 3.4vw, 40px); font-weight: 800; color: #0f172a; margin-bottom: 16px;">${escapeAttr(article.title)}</h1>
      <div style="font-size: 13px; color: #64748b; margin-bottom: 25px;"><i class="far fa-calendar-alt"></i> ${now}</div>
      <img src="${escapeAttr(article.image)}" alt="${escapeAttr(article.imageAlt)}" style="width: 100%; border-radius: 14px; margin-bottom: 30px; max-height: 420px; object-fit: cover;">
      <div class="article-content" style="font-size: 16px; line-height: 1.8; color: #334155;">
        ${article.content.replace(/\n/g, '<br><br>')}
      </div>
      <style>
        .article-content a { color: #00966a; text-decoration: underline; text-decoration-color: rgba(0, 150, 106, 0.4); text-underline-offset: 3px; transition: color 0.2s ease; }
        .article-content a:hover { color: #053c3c; text-decoration-color: #053c3c; }
        .article-content strong, .article-content b { color: #0f172a; font-weight: 700; }
        .article-content ul, .article-content ol { margin: 12px 0; padding-left: 24px; }
        .article-content ul li::marker, .article-content ol li::marker { color: #00966a; font-weight: 700; }
        .article-content blockquote { border-left: 4px solid #00966a; padding: 8px 16px; margin: 16px 0; background: rgba(0,150,106,0.05); border-radius: 4px; color: #475569; font-style: italic; }
      </style>
    </article>
  </main>
</body>
</html>`;

  fs.writeFileSync(path.join(NEWS_DIR, fileName), articleHtml, 'utf-8');

  if (fs.existsSync(SITEMAP_PATH)) {
    let sitemap = fs.readFileSync(SITEMAP_PATH, 'utf-8');
    if (!sitemap.includes(pageUrl)) {
      const entry = `  <url>\n    <loc>https://lkmotor.ru${pageUrl}</loc>\n    <lastmod>${now}</lastmod>\n    <priority>0.8</priority>\n  </url>\n</urlset>`;
      sitemap = sitemap.replace('</urlset>', entry);
      fs.writeFileSync(SITEMAP_PATH, sitemap, 'utf-8');
    }
  }

  res.json({ success: true, url: pageUrl });
});

// Редактирование новости
app.put('/api/admin/news/:id', writeLimiter, authMiddleware, adminOnly, upload.single('imageFile'), validateImageMagicBytes, (req, res) => {
  const { id } = req.params;
  const { title, category, excerpt, content, selectedImage, imageAlt } = req.body;

  if (!fs.existsSync(NEWS_DATA_PATH)) {
    return res.status(404).json({ error: 'Новости не найдены' });
  }

  let allNews = JSON.parse(fs.readFileSync(NEWS_DATA_PATH, 'utf-8'));
  const articleIndex = allNews.findIndex(n => String(n.id) === String(id));

  if (articleIndex === -1) {
    return res.status(404).json({ error: 'Новость не найдена' });
  }

  const existingArticle = allNews[articleIndex];
  const imagePath = req.file ? `/img/${req.file.filename}` : sanitizeImagePath(selectedImage || existingArticle.image);

  // ===== САНИТИЗАЦИЯ =====
  existingArticle.title = title ? sanitizeText(title).trim() : existingArticle.title;
  existingArticle.category = category ? sanitizeText(category).trim() : existingArticle.category;
  existingArticle.excerpt = excerpt ? sanitizeText(excerpt).trim() : existingArticle.excerpt;
  existingArticle.content = content ? sanitizeArticleContent(content) : existingArticle.content;
  existingArticle.imageAlt = imageAlt ? sanitizeText(imageAlt).trim() : (existingArticle.imageAlt || existingArticle.title);
  existingArticle.image = imagePath;

  allNews[articleIndex] = existingArticle;
  fs.writeFileSync(NEWS_DATA_PATH, JSON.stringify(allNews, null, 2), 'utf-8');

  const fileName = `${existingArticle.slug}.html`;
  const articleHtml = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeAttr(existingArticle.title)} — ООО «ЛК-Мотор»</title>
  <meta name="description" content="${escapeAttr(existingArticle.excerpt)}">
  <link rel="canonical" href="https://lkmotor.ru${existingArticle.url}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${escapeAttr(existingArticle.title)}">
  <meta property="og:description" content="${escapeAttr(existingArticle.excerpt)}">
  <meta property="og:image" content="https://lkmotor.ru${escapeAttr(existingArticle.image)}">
  <link rel="stylesheet" href="/src/fonts.css">
  <link rel="stylesheet" href="/src/theme.css">
  <link rel="stylesheet" href="/src/header.css">
  <link rel="stylesheet" href="/src/style.css">
  <link rel="stylesheet" href="/src/footer.css">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
</head>
<body style="background:#ffffff;">
  <header style="background: rgba(5, 60, 60, 0.95);">
    <div class="container header-flex">
      <div class="header-left">
        <a href="/" class="logo-link"><img class="logo" src="/img/logo2.png" alt="ЛК-Мотор"></a>
      </div>
      <div class="header-right">
        <a href="/news.html" style="color:#ffffff; text-decoration:none; font-weight:700; font-size:14px;">
          <i class="fas fa-arrow-left"></i> Все новости
        </a>
      </div>
    </div>
  </header>
  <main style="padding-top: 100px; padding-bottom: 70px;">
    <article class="wrap" style="max-width: 820px;">
      <nav style="font-size: 13px; color: #64748b; margin-bottom: 20px;">
        <a href="/" style="color: #053c3c; text-decoration: none;">Главная</a> / 
        <a href="/news.html" style="color: #053c3c; text-decoration: none;">Все новости</a> / 
        <span>${escapeAttr(existingArticle.category)}</span>
      </nav>
      <span class="news-subtitle-tag" style="margin-bottom: 14px;">${escapeAttr(existingArticle.category)}</span>
      <h1 style="font-size: clamp(26px, 3.4vw, 40px); font-weight: 800; color: #0f172a; margin-bottom: 16px;">${escapeAttr(existingArticle.title)}</h1>
      <div style="font-size: 13px; color: #64748b; margin-bottom: 25px;"><i class="far fa-calendar-alt"></i> ${existingArticle.date}</div>
      <img src="${escapeAttr(existingArticle.image)}" alt="${escapeAttr(existingArticle.imageAlt)}" style="width: 100%; border-radius: 14px; margin-bottom: 30px; max-height: 420px; object-fit: cover;">
      <div class="article-content" style="font-size: 16px; line-height: 1.8; color: #334155;">
        ${existingArticle.content.replace(/\n/g, '<br><br>')}
      </div>
      <style>
        .article-content a { color: #00966a; text-decoration: underline; text-decoration-color: rgba(0, 150, 106, 0.4); text-underline-offset: 3px; transition: color 0.2s ease; }
        .article-content a:hover { color: #053c3c; text-decoration-color: #053c3c; }
        .article-content strong, .article-content b { color: #0f172a; font-weight: 700; }
        .article-content ul, .article-content ol { margin: 12px 0; padding-left: 24px; }
        .article-content ul li::marker, .article-content ol li::marker { color: #00966a; font-weight: 700; }
        .article-content blockquote { border-left: 4px solid #00966a; padding: 8px 16px; margin: 16px 0; background: rgba(0,150,106,0.05); border-radius: 4px; color: #475569; font-style: italic; }
      </style>
    </article>
  </main>
</body>
</html>`;

  fs.writeFileSync(path.join(NEWS_DIR, fileName), articleHtml, 'utf-8');
  res.json({ success: true, article: existingArticle });
});

// Удаление новости
app.delete('/api/admin/news/:id', writeLimiter, authMiddleware, adminOnly, (req, res) => {
  const { id } = req.params;

  if (!fs.existsSync(NEWS_DATA_PATH)) {
    return res.status(404).json({ error: 'Новости не найдены' });
  }

  let allNews = JSON.parse(fs.readFileSync(NEWS_DATA_PATH, 'utf-8'));
  const articleToDelete = allNews.find(n => String(n.id) === String(id));

  if (!articleToDelete) {
    return res.status(404).json({ error: 'Новость не найдена' });
  }

  allNews = allNews.filter(n => String(n.id) !== String(id));
  fs.writeFileSync(NEWS_DATA_PATH, JSON.stringify(allNews, null, 2), 'utf-8');

  const filePath = path.join(NEWS_DIR, `${articleToDelete.slug}.html`);
  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch (e) { /* ignore */ }
  }

  if (fs.existsSync(SITEMAP_PATH)) {
    try {
      let sitemap = fs.readFileSync(SITEMAP_PATH, 'utf-8');
      const urlRegex = new RegExp(`\\s*<url>\\s*<loc>[^<]*${articleToDelete.slug}\\.html<\\/loc>[\\s\\S]*?<\\/url>`, 'g');
      sitemap = sitemap.replace(urlRegex, '');
      fs.writeFileSync(SITEMAP_PATH, sitemap, 'utf-8');
    } catch (e) { /* ignore */ }
  }

  res.json({ success: true });
});

// ==========================================
// 15. API ВАКАНСИЙ
// ==========================================

// Публичный маршрут (для сайта)
app.get('/api/vacancies', readLimiter, (req, res) => {
  try {
    const vacancies = db.prepare('SELECT id, title, details, description AS desc FROM vacancies ORDER BY id DESC').all();
    res.json(vacancies);
  } catch (err) {
    console.error('Ошибка чтения вакансий:', err);
    res.json([]);
  }
});

// Админский маршрут (для панели управления)
app.get('/api/admin/vacancies', readLimiter, authMiddleware, adminOnly, (req, res) => {
  try {
    const vacancies = db.prepare('SELECT id, title, details, description AS desc FROM vacancies ORDER BY id DESC').all();
    res.json(vacancies);
  } catch (err) {
    console.error('Ошибка чтения вакансий:', err);
    res.json([]);
  }
});

// Создание новой вакансии
app.post('/api/admin/vacancies', writeLimiter, authMiddleware, adminOnly, (req, res) => {
  try {
    const cleanTitle = String(req.body.title || '').trim();
    const cleanDetails = String(req.body.details || '').trim();
    const cleanDesc = String(req.body.desc || '').trim();

    if (!cleanTitle || !cleanDetails || !cleanDesc || cleanDesc === '<p><br></p>') {
      return res.status(400).json({ error: 'Заполните все обязательные поля вакансии' });
    }

    const result = db.prepare(
      'INSERT INTO vacancies (title, details, description) VALUES (?, ?, ?)'
    ).run(cleanTitle, cleanDetails, cleanDesc);

    res.json({
      success: true,
      vacancy: {
        id: result.lastInsertRowid,
        title: cleanTitle,
        details: cleanDetails,
        desc: cleanDesc
      }
    });
  } catch (err) {
    console.error('Ошибка создания вакансии:', err);
    res.status(500).json({ error: 'Ошибка сервера при создании вакансии' });
  }
});

// Редактирование вакансии
app.put('/api/admin/vacancies/:id', writeLimiter, authMiddleware, adminOnly, (req, res) => {
  try {
    const numericId = Number(req.params.id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return res.status(400).json({ error: 'Некорректный ID вакансии' });
    }

    const cleanTitle = String(req.body.title || '').trim();
    const cleanDetails = String(req.body.details || '').trim();
    const cleanDesc = String(req.body.desc || '').trim();

    if (!cleanTitle || !cleanDetails || !cleanDesc || cleanDesc === '<p><br></p>') {
      return res.status(400).json({ error: 'Заполните все обязательные поля вакансии' });
    }

    const existing = db.prepare('SELECT id FROM vacancies WHERE id = ?').get(numericId);
    if (!existing) {
      return res.status(404).json({ error: 'Вакансия не найдена' });
    }

    db.prepare(
      'UPDATE vacancies SET title = ?, details = ?, description = ? WHERE id = ?'
    ).run(cleanTitle, cleanDetails, cleanDesc, numericId);

    res.json({
      success: true,
      vacancy: {
        id: numericId,
        title: cleanTitle,
        details: cleanDetails,
        desc: cleanDesc
      }
    });
  } catch (err) {
    console.error('Ошибка редактирования вакансии:', err);
    res.status(500).json({ error: 'Ошибка сервера при редактировании вакансии' });
  }
});

// Удаление вакансии
app.delete('/api/admin/vacancies/:id', writeLimiter, authMiddleware, adminOnly, (req, res) => {
  try {
    const numericId = Number(req.params.id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return res.status(400).json({ error: 'Некорректный ID вакансии' });
    }

    db.prepare('DELETE FROM vacancies WHERE id = ?').run(numericId);
    res.json({ success: true });
  } catch (err) {
    console.error('Ошибка удаления вакансии:', err);
    res.status(500).json({ error: 'Ошибка сервера при удалении вакансии' });
  }
});

// ==========================================
// 16. ЗАПУСК СЕРВЕРА
// ==========================================
app.listen(PORT, () => {
  console.log(`🔒 Защищенный API сервер запущен на http://localhost:${PORT}`);
});
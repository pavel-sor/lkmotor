import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import Database from 'better-sqlite3';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import { ChatYandexGPT } from "@langchain/yandex/chat_models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === 'production';
const ADMIN_API = process.env.ADMIN_API_URL || 'http://localhost:3001';
const CRM_API = process.env.CRM_API_URL || 'http://localhost:3002';
const CRM_SECRET = process.env.CRM_SECRET || '';

// ===== ПУТИ =====
const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const LOGS_DIR = path.join(DATA_DIR, 'logs');
if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'production_lk.db');
const PUBLIC_DIR = path.join(__dirname, 'public');
const SRC_DIR = path.join(__dirname, 'src');
const NEWS_DIR = path.join(__dirname, 'news');

// ==========================================
// ЛОГИРОВАНИЕ БЕЗОПАСНОСТИ
// ==========================================
function logSecurityEvent(event, data = {}) {
  try {
    const now = new Date();
    const day = now.getFullYear() + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0');
    const logPath = path.join(LOGS_DIR, `security-${day}.log`);

    fs.appendFileSync(logPath, JSON.stringify({
      ts: now.toISOString(),
      event,
      ...data
    }) + '\n', 'utf-8');
  } catch (err) {
    console.error('[LOG ERROR]', event, err.message);
  }
}

// ==========================================
// 1. ИНИЦИАЛИЗАЦИЯ БАЗЫ ДАННЫХ
// ==========================================
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS consultation_leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    product TEXT,
    consent INTEGER DEFAULT 0,
    consent_ts TEXT DEFAULT '',
    ip_address TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS cookie_consents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  consent_json TEXT NOT NULL,
  analytics INTEGER DEFAULT 0,
  marketing INTEGER DEFAULT 0,
  rejected INTEGER DEFAULT 0,
  policy_version TEXT NOT NULL,
  user_agent_hash TEXT DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_cookie_consents_created_at
  ON cookie_consents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cookie_consents_ip_hash
  ON cookie_consents(ip_hash);

  CREATE TABLE IF NOT EXISTS vacancies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    details TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_leads_created_at ON consultation_leads(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_vacancies_created_at ON vacancies(created_at DESC);
`);

console.log('✅ База данных инициализирована');

// ==========================================
// 2. EXPRESS + MIDDLEWARE
// ==========================================
const app = express();
// ВАЖНО: перед деплоем проверить схему прокси.
// - За Nginx: оставить trust proxy: 1, в Nginx прописать
//   proxy_set_header X-Forwarded-For $remote_addr; (перезапись, не добавление)
// - Без прокси: удалить эту строку и validate: { trustProxy: true } ниже
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Security-заголовки + CSP через заголовок (надёжнее, чем <meta>)
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://mc.yandex.ru"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      fontSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https://mc.yandex.ru"],
      mediaSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'", "blob:", "data:", "https://mc.yandex.ru", "http://localhost:3001", "https://admin.lkmotor.ru"],
      frameSrc: ["https://mc.yandex.ru"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: [],
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));

app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: true, limit: '50kb' }));

// ==========================================
// 3. ЗАЩИТА ОТ УТЕЧЕК
// ==========================================
app.use('/data', (req, res) => res.status(404).send('Not found'));

app.use((req, res, next) => {
  if (req.path === '/importmap.json') return next();
  if (/^\/(api|src|vendor|news)\//.test(req.path)) return next();

  if (/\.(db|sqlite|db-shm|db-wal|env|json|js|md|log|bak|sql|sh|yml|yaml)$/i.test(req.path)) {
    return res.status(404).send('Not found');
  }
  next();
});

// ==========================================
// 4. СТАТИКА
// ==========================================
// Прокси картинок: сначала ищем локально, потом в CMS
app.get('/img/:file', async (req, res) => {
  const fileName = req.params.file;

  // 1. Проверяем, есть ли файл локально в my-lk-app/public/img/
  const localPath = path.join(PUBLIC_DIR, 'img', fileName);
  if (fs.existsSync(localPath)) {
    return res.sendFile(localPath);
  }

  // 2. Если локально нет — идем в CMS
  try {
    const r = await fetch(`${ADMIN_API}/img/${encodeURIComponent(fileName)}`, {
      signal: AbortSignal.timeout(5000)
    });
    if (!r.ok) return res.status(404).end();
    res.set('Content-Type', r.headers.get('content-type') || 'image/webp');
    res.set('Cache-Control', 'public, max-age=86400');
    const buf = Buffer.from(await r.arrayBuffer());
    res.send(buf);
  } catch (err) {
    console.error('[img proxy]', err.message);
    res.status(404).end();
  }
});

// Прокси для HTML-страниц новостей из CMS
app.get('/news/:file', async (req, res) => {
  const fileName = req.params.file;

  // 1. Проверяем, есть ли файл локально (вдруг вы создавали новости прямо на сайте)
  const localPath = path.join(NEWS_DIR, fileName);
  if (fs.existsSync(localPath)) {
    return res.sendFile(localPath);
  }

  // 2. Если локально нет — идем в CMS
  try {
    const r = await fetch(`${ADMIN_API}/news/${encodeURIComponent(fileName)}`, {
      signal: AbortSignal.timeout(5000)
    });
    if (!r.ok) return res.status(404).send('Новость не найдена');
    
    // Отдаем HTML-страницу, которую сгенерировала CMS
    res.set('Content-Type', 'text/html; charset=utf-8');
    const buf = Buffer.from(await r.arrayBuffer());
    res.send(buf);
  } catch (err) {
    console.error('[news page proxy]', err.message);
    res.status(404).send('Ошибка загрузки новости');
  }
});

// 3. ЛОКАЛЬНАЯ СТАТИКА (должна быть ниже прокси!)
app.use(express.static(PUBLIC_DIR, { dotfiles: 'deny' }));
app.use('/src', express.static(SRC_DIR, { dotfiles: 'deny' }));
app.use('/news', express.static(NEWS_DIR, { dotfiles: 'deny' }));

// ==========================================
// 5. HTML-СТРАНИЦЫ
// ==========================================
const PUBLIC_HTML = ['index', 'about', 'news', 'privacy', 'terms', 'footer', 'news-item'];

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

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ==========================================
// 6. robots.txt и sitemap.xml
// ==========================================
app.get('/robots.txt', (req, res) => {
  res.type('text/plain');
  res.sendFile(path.join(PUBLIC_DIR, 'robots.txt'));
});

app.get('/sitemap.xml', (req, res) => {
  res.type('application/xml');
  res.sendFile(path.join(PUBLIC_DIR, 'sitemap.xml'));
});

// ==========================================
// 7. RATE LIMITERS
// ==========================================
const rateLimitHandler = (message) => (req, res) => {
  logSecurityEvent('rate_limit', {
    method: req.method,
    path: req.originalUrl,
    ip: req.ip,
    ua: req.get('user-agent') || ''
  });
  res.status(429).json({ error: message });
};

const rlBase = {
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // ВАЖНО: см. комментарий у app.set('trust proxy', 1)
  validate: { trustProxy: true }
};

const globalLimiter = rateLimit({
  ...rlBase,
  windowMs: 15 * 60 * 1000,
  limit: 300,
  handler: rateLimitHandler('Слишком много запросов. Попробуйте позже.')
});

const publicFormLimiter = rateLimit({
  ...rlBase,
  windowMs: 10 * 60 * 1000,
  limit: 5,
  handler: rateLimitHandler('Слишком много заявок с вашего адреса. Пожалуйста, подождите 10 минут.')
});

const readLimiter = rateLimit({
  ...rlBase,
  windowMs: 60 * 1000,
  limit: 60,
  handler: rateLimitHandler('Слишком много запросов. Подождите минуту.')
});

app.use('/api', globalLimiter);

// ==========================================
// 8. ПОЧТА
// ==========================================
let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.warn('[MAIL] SMTP не настроен — письма отправляться не будут');
    return null;
  }

  transporter = nodemailer.createTransport({
    // host: process.env.SMTP_HOST || '://beget.com',
    host: process.env.SMTP_HOST || 'smtp.beget.com',
    port: Number(process.env.SMTP_PORT) || 465,
    secure: true,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    },
    tls: { rejectUnauthorized: isProd },
    connectionTimeout: 7000,
    greetingTimeout: 5000
  });

  return transporter;
}

// ==========================================
// 9. ХЕЛПЕРЫ
// ==========================================
function sanitizeText(value, maxLen = 500) {
  if (!value) return '';
  return String(value).trim().substring(0, maxLen);
}

function isValidConsent(consent) {
  return consent === true || consent === 'true' || consent === 1;
}

function isValidEmail(email) {
  if (!email) return false;
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return emailRegex.test(email);
}

// ==========================================
// 10. API: HEALTH CHECK
// ==========================================
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'lkmotor-site',
    time: new Date().toISOString()
  });
});

// ==========================================
// 11. API: КОНСУЛЬТАЦИЯ
// ==========================================
app.post('/api/consultation', publicFormLimiter, async (req, res) => {
  try {
    const { name, phone, product, website_trap, consent } = req.body;

    if (website_trap) {
      return res.json({ success: true });
    }

    const cleanName = sanitizeText(name, 100);
    const cleanPhone = sanitizeText(phone, 30);
    const cleanProduct = sanitizeText(product, 200) || 'Консультация';

    if (!cleanName || !cleanPhone) {
      return res.status(400).json({ error: 'Заполните обязательные поля' });
    }

    if (!isValidConsent(consent)) {
      return res.status(400).json({ error: 'Необходимо согласие на обработку персональных данных' });
    }

    const consentTs = new Date().toISOString();
    const ip = req.ip || '';

    try {
      db.prepare(`
        INSERT INTO consultation_leads (name, phone, product, consent, consent_ts, ip_address)
        VALUES (?, ?, ?, 1, ?, ?)
      `).run(cleanName, cleanPhone, cleanProduct, consentTs, ip);
    } catch (dbErr) {
      console.error('Ошибка записи лида в БД:', dbErr);
      logSecurityEvent('consultation_db_error', { error: dbErr.message, ip });
    }

    const mailer = getTransporter();
    if (mailer) {
      try {
        await mailer.sendMail({
          from: process.env.SMTP_USER,
          to: process.env.MAIL_TARGET || 'info@lkmotor.ru',
          subject: `Новая заявка на консультацию: ${cleanProduct}`,
          text: `Имя: ${cleanName}\nТелефон: ${cleanPhone}\nПродукция/Услуга: ${cleanProduct}\nIP: ${ip}\nВремя: ${consentTs}`
        });
      } catch (mailErr) {
        console.error('Ошибка отправки email:', mailErr.message);
        logSecurityEvent('consultation_mail_error', { error: mailErr.message, ip });
      }
    }

    logSecurityEvent('consultation_created', {
      name: cleanName,
      phone: cleanPhone,
      product: cleanProduct,
      ip
    });

    res.json({ success: true, message: 'Заявка успешно принята' });
  } catch (err) {
    console.error('Ошибка сервера /api/consultation:', err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  }
});

import crypto from 'crypto';

// ==========================================
// ХЕШИРОВАНИЕ IP И UA (минимизация ПДн)
// ==========================================
const HASH_SALT = process.env.CONSENT_HASH_SALT || '';

function hashValue(value) {
  if (!value) return '';
  return crypto
    .createHash('sha256')
    .update(String(value) + HASH_SALT)
    .digest('hex');
}

// Версия политики — обновляйте при изменении privacy.html
const CURRENT_POLICY_VERSION = '2026-10-06';

// ==========================================
// API: ЛОГИРОВАНИЕ СОГЛАСИЯ НА COOKIE
// ==========================================
const consentLimiter = rateLimit({
  ...rlBase,
  windowMs: 10 * 60 * 1000,
  limit: 20, // больше, чем у форм — баннер может показываться несколько раз
  handler: rateLimitHandler('Слишком много запросов. Попробуйте позже.')
});

app.post('/api/cookie-consent', consentLimiter, (req, res) => {
  try {
    const { necessary, analytics, marketing, rejected, policy_version } = req.body;

    // Валидация: necessary всегда true (технические cookie не отключаются)
    if (necessary !== true) {
      return res.status(400).json({ error: 'Некорректный формат согласия' });
    }

    // Приводим к булевым значениям
    const isAnalytics = analytics === true;
    const isMarketing = marketing === true;
    const isRejected = rejected === true;

    // Отказ не может одновременно содержать согласие на аналитику/маркетинг
    if (isRejected && (isAnalytics || isMarketing)) {
      return res.status(400).json({ error: 'Противоречивые флаги согласия' });
    }

    const ip = req.ip || '';
    const ua = req.get('user-agent') || '';
    const ipHash = hashValue(ip);
    const uaHash = hashValue(ua);

    if (!ipHash) {
      return res.status(400).json({ error: 'Не удалось определить источник запроса' });
    }

    const consentSnapshot = JSON.stringify({
      necessary: true,
      analytics: isAnalytics,
      marketing: isMarketing,
      rejected: isRejected
    });

    db.prepare(`
      INSERT INTO cookie_consents
        (ip_hash, consent_json, analytics, marketing, rejected, policy_version, user_agent_hash)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      ipHash,
      consentSnapshot,
      isAnalytics ? 1 : 0,
      isMarketing ? 1 : 0,
      isRejected ? 1 : 0,
      String(policy_version || CURRENT_POLICY_VERSION).substring(0, 32),
      uaHash
    );

    logSecurityEvent('cookie_consent_logged', {
      analytics: isAnalytics,
      marketing: isMarketing,
      rejected: isRejected,
      ip_hash_prefix: ipHash.substring(0, 12)
    });

    // 204 No Content — не отдаём лишних данных
    res.status(204).end();
  } catch (err) {
    console.error('Ошибка /api/cookie-consent:', err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  }
});

// ==========================================
// 12. API: КОММЕРЧЕСКОЕ ПРЕДЛОЖЕНИЕ
// ==========================================
app.post('/api/offer', publicFormLimiter, async (req, res) => {
  try {
    const { name, phone, email, service, website_trap, consent } = req.body;

    if (website_trap) {
      return res.json({ success: true });
    }

    const cleanName = sanitizeText(name, 100);
    const cleanPhone = sanitizeText(phone, 30);
    const cleanEmail = sanitizeText(email, 254);
    const cleanService = sanitizeText(service, 200) || 'Услуга';

    if (!cleanName || !cleanPhone) {
      return res.status(400).json({ error: 'Заполните обязательные поля' });
    }
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      return res.status(400).json({ error: 'Указан некорректный email адрес' });
    }
    if (!isValidConsent(consent)) {
      return res.status(400).json({ error: 'Необходимо согласие на обработку персональных данных' });
    }

    const consentTs = new Date().toISOString();
    const ip = req.ip || '';

    try {
      db.prepare(`
        INSERT INTO consultation_leads (name, phone, product, consent, consent_ts, ip_address) 
        VALUES (?, ?, ?, 1, ?, ?)
      `).run(
        cleanName,
        cleanPhone,
        `${cleanService} | Email: ${cleanEmail || '—'}`,
        consentTs,
        ip
      );
    } catch (dbErr) {
      console.error('Ошибка записи в БД:', dbErr);
      logSecurityEvent('offer_db_error', { error: dbErr.message, ip });
    }

    const mailer = getTransporter();
    if (mailer) {
      try {
        await mailer.sendMail({
          from: process.env.SMTP_USER,
          to: process.env.MAIL_TARGET || 'info@lkmotor.ru',
          subject: `Новая заявка с сайта: ${cleanService}`,
          text: `Имя: ${cleanName}\nТелефон: ${cleanPhone}\nEmail: ${cleanEmail || 'не указан'}\nУслуга: ${cleanService}\nIP: ${ip}\nВремя: ${consentTs}`
        });
      } catch (mailErr) {
        console.error('Ошибка отправки email:', mailErr.message);
        logSecurityEvent('offer_mail_error', { error: mailErr.message, ip });
      }
    }

    logSecurityEvent('offer_created', {
      name: cleanName,
      phone: cleanPhone,
      service: cleanService,
      ip
    });

    res.json({ success: true, message: 'Заявка успешно принята' });
  } catch (err) {
    console.error('Ошибка сервера /api/offer:', err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  }
});

// ==========================================
// 13. API: НОВОСТИ
// ==========================================
// Было: чтение news-data.json
// Стало: проксирование к админке + кэш 60 сек

let newsCache = { data: [], ts: 0 };
const NEWS_CACHE_TTL = 60_000;

app.get('/api/news', readLimiter, async (req, res) => {
  if (Date.now() - newsCache.ts < NEWS_CACHE_TTL) {
    return res.json(newsCache.data);
  }
  try {
    const r = await fetch(`${ADMIN_API}/api/news`, { signal: AbortSignal.timeout(5000) });
    const data = r.ok ? await r.json() : [];
    newsCache = { data: Array.isArray(data) ? data : [], ts: Date.now() };
    res.json(newsCache.data);
  } catch (e) {
    console.error('[news proxy]', e.message);
    logSecurityEvent('news_proxy_fallback', { error: e.message, ip: req.ip });
    res.json(newsCache.data); // отдаём устаревший кэш
  }
});

// Прокси одной новости (для /news-item.html)
app.get('/api/news/:id', readLimiter, async (req, res) => {
  try {
    const r = await fetch(`${ADMIN_API}/api/news/${encodeURIComponent(req.params.id)}`, {
      signal: AbortSignal.timeout(5000)
    });
    if (!r.ok) {
      return res.status(r.status).json({ error: 'Новость не найдена' });
    }
    res.json(await r.json());
  } catch (e) {
    console.error('[news-item proxy]', e.message);
    logSecurityEvent('news_item_proxy_error', { error: e.message, ip: req.ip, id: req.params.id });
    res.status(500).json({ error: 'Ошибка загрузки новости' });
  }
});

// ==========================================
// 14. API: ВАКАНСИИ
// ==========================================
let vacanciesCache = { data: [], ts: 0 };

app.get('/api/vacancies', readLimiter, async (req, res) => {
  if (Date.now() - vacanciesCache.ts < NEWS_CACHE_TTL) {
    return res.json(vacanciesCache.data);
  }
  try {
    const r = await fetch(`${ADMIN_API}/api/vacancies`, { signal: AbortSignal.timeout(5000) });
    const data = r.ok ? await r.json() : [];
    vacanciesCache = { data: Array.isArray(data) ? data : [], ts: Date.now() };
    res.json(vacanciesCache.data);
  } catch (e) {
    console.error('[vacancies proxy]', e.message);
    logSecurityEvent('vacancies_proxy_fallback', { error: e.message, ip: req.ip });
    res.json(vacanciesCache.data);
  }
});

// ==========================================
// API: ГИБРИДНЫЙ ЧАТ-БОТ (Локальная база + YandexGPT)
// ==========================================

// 1. Локальная база знаний (срабатывает первой)
const knowledgeBase = [
  {
    keywords: ['дизель', 'дт', 'евро-5', 'солярка', 'топливо'],
    answer: 'Мы поставляем дизельное топливо класса Евро-5 оптом. Работаем напрямую с НПЗ. Минимальный объем — от 20 тонн. Для расчета стоимости оставьте заявку на сайте или позвоните нам.'
  },
  {
    keywords: ['газ', 'суг', 'пропан', 'бутан', 'спбт', 'пба'],
    answer: 'Мы поставляем СУГ (пропан-бутан), СПБТ и ПБА по ГОСТ. Доставка осуществляется собственными газовозами. Оставьте заявку, и менеджер рассчитает стоимость для вашего региона.'
  },
  {
    keywords: ['доставка', 'перевозка', 'допог', 'бензовоз', 'газовоз', 'логистика'],
    answer: 'У нас собственный парк бензовозов и газовозов. Перевозим опасные грузы по ДОПОГ/ADR. Работаем по всей России. Сопровождение транспортировки — 24/7.'
  },
  {
    keywords: ['цена', 'стоимость', 'прайс', 'сколько', 'расчет'],
    answer: 'Цена зависит от объема партии, базиса поставки и текущей рыночной конъюнктуры. Для точного расчета оставьте заявку на сайте или позвоните по телефону +7 (846) 300-20-20.'
  },
  {
    keywords: ['договор', 'ндс', 'документы', 'оплата', 'отсрочка'],
    answer: 'Работаем с юридическими лицами и ИП по договору. Работаем с НДС, предоставляем полный пакет закрывающих документов (УПД, счета-фактуры). Для постоянных клиентов возможна отсрочка платежа.'
  },
  {
    keywords: ['контакты', 'телефон', 'почта', 'адрес', 'связаться'],
    answer: 'Наш телефон: +7 (846) 300-20-20. Email: info@lkmotor.ru. Адрес офиса: г. Самара, ул. Крупской, 1А, этаж 3, комната 306.'
  }
];

// 2. Инициализация YandexGPT (если ключи есть)
let chatModel = null;
if (process.env.YC_API_KEY && process.env.YC_FOLDER_ID) {
  try {
    chatModel = new ChatYandexGPT({
      temperature: 0.3,
      maxTokens: 500,
    });
    console.log('✅ YandexGPT инициализирован для чат-бота');
  } catch (e) {
    console.warn('⚠️ Не удалось инициализировать YandexGPT:', e.message);
  }
}

const SYSTEM_PROMPT = `Ты — вежливый и компетентный ассистент компании ООО «ЛК-Мотор».
Компания занимается оптовыми поставками нефтепродуктов (дизельное топливо Евро-5, СУГ, СПБТ, ПБА, ШФЛУ) и перевозкой опасных грузов по ДОПОГ.
Собственный автопарк бензовозов и газовозов. Работаем с юридическими лицами и ИП.
Отвечай кратко, по делу, только на русском языке. Если не знаешь ответа — предложи связаться с менеджером по телефону +7 (846) 300-20-20.`;

app.post('/api/chat', async (req, res) => {
  try {
    const { message } = req.body;
    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      return res.status(400).json({ error: 'Сообщение не может быть пустым' });
    }

    const cleanMessage = message.trim().toLowerCase();

    // --- ЭТАП 1: Поиск в локальной базе знаний ---
    let bestMatch = null;
    let maxMatches = 0;

    for (const item of knowledgeBase) {
      let matches = 0;
      for (const keyword of item.keywords) {
        if (cleanMessage.includes(keyword)) {
          matches++;
        }
      }
      if (matches > maxMatches) {
        maxMatches = matches;
        bestMatch = item;
      }
    }

    // Если нашли точное совпадение в базе — отвечаем мгновенно
    if (bestMatch) {
      return res.json({ reply: bestMatch.answer });
    }

    // --- ЭТАП 2: Если нет в базе, идем в YandexGPT ---
    if (chatModel) {
      try {
        const response = await chatModel.invoke([
          new SystemMessage(SYSTEM_PROMPT),
          new HumanMessage(message.trim())
        ]);
        return res.json({ reply: response.content });
      } catch (aiErr) {
        console.error('Ошибка YandexGPT:', aiErr.message);
        // Если YandexGPT упал (например, 403), возвращаем вежливый fallback
        return res.json({
          reply: 'Извините, я не совсем понял вопрос. Пожалуйста, позвоните нашему менеджеру по телефону +7 (846) 300-20-20, и он с радостью ответит на все вопросы.'
        });
      }
    }

    // --- ЭТАП 3: Fallback (если YandexGPT не настроен или ключи не работают) ---
    return res.json({
      reply: 'Извините, я не совсем понял вопрос. Пожалуйста, позвоните нашему менеджеру по телефону +7 (846) 300-20-20, и он с радостью ответит на все вопросы.'
    });

  } catch (err) {
    console.error('Ошибка чат-бота:', err.message);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  }
});

// ==========================================
// 15. 404 ДЛЯ API
// ==========================================
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Очистка согласий старше 13 месяцев (запас 1 мес. на аудит)
try {
  const cutoff = new Date(Date.now() - 13 * 30 * 24 * 60 * 60 * 1000).toISOString();
  const deleted = db.prepare(
    `DELETE FROM cookie_consents WHERE created_at < ?`
  ).run(cutoff);
  if (deleted.changes > 0) {
    console.log(`🧹 Удалено устаревших записей cookie_consents: ${deleted.changes}`);
  }
} catch (err) {
  console.error('Ошибка очистки cookie_consents:', err.message);
}

// ==========================================
// 16. ЗАПУСК
// ==========================================
app.listen(PORT, () => {
  console.log(`🌐 Сайт ООО «ЛК-Мотор» запущен на http://localhost:${PORT}`);
  console.log(`   Режим: ${isProd ? 'production' : 'development'}`);
});

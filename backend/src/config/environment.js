import dotenv from 'dotenv';
dotenv.config();

export const environment = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT) || 3003,
  MCP_LOCAL_FILES_PORT: parseInt(process.env.MCP_LOCAL_FILES_PORT) || 8080,
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',

  // Base de datos PostgreSQL
  DB_HOST: process.env.DB_HOST || 'localhost',
  DB_PORT: parseInt(process.env.DB_PORT) || 5432,
  DB_NAME: process.env.DB_NAME || 'aulaia',
  DB_USER: process.env.DB_USER || 'postgres',
  DB_PASSWORD: process.env.DB_PASSWORD || 'postgres',

  // Qdrant (Base de datos vectorial)
  QDRANT_URL: process.env.QDRANT_URL || 'http://localhost:633',
  QDRANT_API_KEY: process.env.QDRANT_API_KEY,

  // OpenAI API
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',

  // Google Gemini API
  GEMINI_ENDPOINT: process.env.GEMINI_ENDPOINT || '',

 // JWT (Autenticación)
  JWT_SECRET: process.env.JWT_SECRET || 'aulaia_dev_secret_key_change_in_production',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',

  // Configuración de archivos
 UPLOAD_DIR: process.env.UPLOAD_DIR || './uploads',
  UPLOADS_DIR: process.env.UPLOAD_DIR || './uploads', // Alias para consistencia
 RESOURCES_DIR: process.env.RESOURCES_DIR || './resources',
 DOCS_DIR: process.env.DOCS_DIR || './docs',
 BACKEND_DOCS_DIR: process.env.BACKEND_DOCS_DIR || './backend/docs',
  MCP_ALLOWED_PATHS: process.env.MCP_ALLOWED_PATHS ? process.env.MCP_ALLOWED_PATHS.split(',') : ['./uploads', './resources', './docs', './backend/docs'],
  MAX_FILE_SIZE: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024, // 10MB

  // Configuración de logging
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',
  LOG_DIR: process.env.LOG_DIR || './logs',

  // Configuración de seguridad
  BCRYPT_ROUNDS: parseInt(process.env.BCRYPT_ROUNDS) || 12,

  // Configuración de rate limiting
 RATE_LIMIT_WINDOW_MS: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutos
  RATE_LIMIT_MAX_REQUESTS: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,

  // Configuración de IA
  EMBEDDING_MODEL: process.env.EMBEDDING_MODEL || 'all-MiniLM-L6-v2',
  LLM_MODEL: process.env.LLM_MODEL || 'llama3.1:8b',
  MAX_CONTEXT_LENGTH: parseInt(process.env.MAX_CONTEXT_LENGTH) || 3000,
 MAX_RESPONSE_TOKENS: parseInt(process.env.MAX_RESPONSE_TOKENS) || 1000,

  // Configuración de institución
  INSTITUTION_NAME: process.env.INSTITUTION_NAME || 'Universidad Tecnológica de AulaIA',
  ALLOWED_EMAIL_DOMAINS: process.env.ALLOWED_EMAIL_DOMAINS ? process.env.ALLOWED_EMAIL_DOMAINS.split(',') : ['uta.edu'],

  // Configuración de Google Gemini API
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',

  // Configuración de Google Drive
  GOOGLE_DRIVE_FOLDER_ID: process.env.GOOGLE_DRIVE_FOLDER_ID || '',
  GOOGLE_CLIENT_EMAIL: process.env.GOOGLE_CLIENT_EMAIL || '',
  GOOGLE_PRIVATE_KEY: process.env.GOOGLE_PRIVATE_KEY || '',

  // Configuración de Google Sheets
  GOOGLE_SHEETS_SPREADSHEET_ID: process.env.GOOGLE_SHEETS_SPREADSHEET_ID || '',
};
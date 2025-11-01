import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import compression from 'compression';
import session from 'express-session';
import path from 'path';
import { fileURLToPath } from 'url';

// Importar configuraciones
import { environment } from './config/environment.js';
import { connectDB } from './config/database.js';

// Importar rutas (se crearán después)
import authRoutes from './routes/auth.js';
import resourcesRoutes from './routes/resources.js';
import chatRoutes from './routes/chat.js';
import statsRoutes from './routes/stats.js';
import careersRoutes from './routes/careers.js';
import chatFilesRoutes from './routes/chat-files.js';

// Importar middleware
import errorHandler from './middleware/error-handler.js';
import { requestLogger } from './middleware/request-logger.js';
import logger from './utils/logger.js';

// Importar servidor MCP
import mcpServer from './mcp/mcp-server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// ==========================================
// MIDDLEWARE BÁSICO
// ==========================================

// Seguridad básica
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// CORS configurado
app.use(cors({
  origin: function (origin, callback) {
    // Permitir requests sin origin (como aplicaciones móviles)
    if (!origin) return callback(null, true);

    // Lista de orígenes permitidos
    const allowedOrigins = [
      environment.FRONTEND_URL,
      'http://localhost:5174',
      'http://127.0.0.1:5174',
      'http://localhost:5173',
      'http://localhost:3000',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:3000'
    ];

    // En producción, permitir cualquier origen si FRONTEND_URL no es localhost
    if (environment.NODE_ENV === 'production' && !environment.FRONTEND_URL.includes('localhost')) {
      if (allowedOrigins.includes(origin) || origin?.includes(new URL(environment.FRONTEND_URL).hostname)) {
        callback(null, true);
      } else {
        logger.warn('Origen CORS bloqueado:', { origin });
        callback(new Error('No permitido por política CORS'));
      }
    } else {
      // En desarrollo, permitir orígenes locales
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        logger.warn('Origen CORS bloqueado:', { origin });
        callback(new Error('No permitido por política CORS'));
      }
    }
  },
  credentials: true,
 methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

// Compresión de respuestas
app.use(compression());

// Logging de requests
app.use(requestLogger);

// Body parsing
app.use(express.json({
  limit: '10mb',
 strict: true
}));
app.use(express.urlencoded({
  extended: true,
  limit: '10mb'
}));

// Middleware de sesión
app.use(session({
  secret: environment.JWT_SECRET || 'aulaia_session_secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: environment.NODE_ENV === 'production', // Solo HTTPS en producción
    maxAge: 30 * 60 * 1000, // 30 minutos
    httpOnly: true,
    sameSite: 'lax'
  }
}));

// Directorio de archivos estáticos (uploads)
app.use('/uploads', express.static(path.join(__dirname, '..', '..', 'uploads'), { maxAge: '1d' }));

// ==========================================
// RATE LIMITING
// ==========================================

// Rate limiting general
const generalLimiter = rateLimit({
  windowMs: environment.RATE_LIMIT_WINDOW_MS,
  max: environment.RATE_LIMIT_MAX_REQUESTS,
  message: {
    error: 'Demasiadas solicitudes desde esta IP, por favor inténtelo más tarde.',
    retryAfter: Math.ceil(environment.RATE_LIMIT_WINDOW_MS / 1000)
  },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    logger.warn('Rate limit excedido:', {
      ip: req.ip,
      url: req.originalUrl,
      userAgent: req.get('User-Agent')
    });
    res.status(429).json({
      error: 'Demasiadas solicitudes desde esta IP, por favor inténtelo más tarde.',
      retryAfter: Math.ceil(environment.RATE_LIMIT_WINDOW_MS / 1000)
    });
  }
});

// Aplicar rate limiting general
app.use(generalLimiter);

// ==========================================
// RUTAS DE LA API
// ==========================================

// Health check (sin rate limiting)
app.get('/health', async (req, res) => {
  try {
    const dbHealth = await import('./config/database.js').then(m => m.healthCheck());

    res.status(200).json({
      status: 'OK',
      timestamp: new Date().toISOString(),
      environment: environment.NODE_ENV,
      version: '1.0.0',
      services: {
        database: dbHealth
      }
    });
  } catch (error) {
    logger.error('Health check fallido:', error);
    res.status(503).json({
      status: 'ERROR',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

// Rutas de autenticación (con rate limiting más estricto)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 10, // Máximo 10 intentos por ventana
  message: 'Demasiados intentos de autenticación. Por favor, inténtelo de nuevo más tarde.'
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/resources', resourcesRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/chat/files', chatFilesRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/careers', careersRoutes);

// ==========================================
// MANEJO DE ERRORES
// ==========================================

// Middleware para rutas no encontradas
app.use('*', (req, res) => {
  res.status(404).json({
    error: 'Ruta no encontrada',
    path: req.originalUrl,
    method: req.method
  });
});

// Middleware de manejo de errores global
app.use(errorHandler);

// ==========================================
// INICIALIZACIÓN DEL SERVIDOR
// ==========================================

/**
 * Inicia el servidor y conecta a la base de datos
 */
const startServer = async () => {
  try {
    // Conectar a la base de datos
    await connectDB();

    // Crear directorios necesarios
    await createNecessaryDirectories();

    // Inicializar servicio de archivos temporales para chat
    const tempFileService = await import('./services/temp-file-service.js').then(m => m.default);
    await tempFileService.initialize();
    tempFileService.scheduleCleanup(); // Programar limpieza automática

    // Iniciar servidor MCP
    try {
      await mcpServer.startAll();
      logger.info('✅ Servidor MCP iniciado exitosamente');
    } catch (error) {
      logger.error('❌ Error iniciando servidor MCP:', error);
      throw error;
    }

    // Iniciar servidor
    const server = app.listen(environment.PORT, () => {
      logger.info(`🚀 AulaIA Backend iniciado exitosamente`);
      logger.info(`📍 Puerto: ${environment.PORT}`);
      logger.info(`🌍 Entorno: ${environment.NODE_ENV}`);
      logger.info(`🔗 Frontend URL: ${environment.FRONTEND_URL}`);
      logger.info(`📊 Base de datos: ${environment.DB_HOST}:${environment.DB_PORT}/${environment.DB_NAME}`);
      logger.info(`🤖 Qdrant: ${environment.QDRANT_URL}`);
    });

    // Manejo graceful de señales de terminación
    setupGracefulShutdown(server);

    return server;
  } catch (error) {
    logger.error('❌ Error iniciando el servidor:', error);
    process.exit(1);
  }
};

/**
 * Crea directorios necesarios para el funcionamiento
 */
const createNecessaryDirectories = async () => {
  const fs = await import('fs/promises');

  try {
    await fs.mkdir(environment.UPLOAD_DIR, { recursive: true });
    await fs.mkdir(`${environment.UPLOAD_DIR}/temp`, { recursive: true });
    await fs.mkdir(`${environment.UPLOAD_DIR}/temp_chat_files`, { recursive: true });
    await fs.mkdir(environment.LOG_DIR, { recursive: true });
  } catch (error) {
    if (error.code !== 'EEXIST') {
      throw error;
    }
  }
};

/**
 * Configura el cierre graceful del servidor
 */
const setupGracefulShutdown = (server) => {
  const shutdown = async (signal) => {
    logger.info(`Inlining Señal ${signal} recibida. Iniciando cierre graceful...`);

    // Detener servidor MCP
    try {
      await mcpServer.stopAll();
      logger.info('✅ Servidor MCP detenido');
    } catch (error) {
      logger.error('❌ Error deteniendo servidor MCP:', error);
    }

    // Cerrar servidor
    server.close(async () => {
      logger.info('✅ Servidor HTTP cerrado');

      try {
        // Cerrar conexión a base de datos
        const { closeDB } = await import('./config/database.js');
        await closeDB();
        logger.info('✅ Conexión a base de datos cerrada');

        logger.info('👋 Proceso terminado');
        process.exit(0);
      } catch (error) {
        logger.error('❌ Error durante el cierre:', error);
        process.exit(1);
      }
    });

    // Forzar cierre después de 3 segundos
    setTimeout(() => {
      logger.error('❌ No se pudo cerrar graceful. Forzando salida...');
      process.exit(1);
    }, 3000);
  };

  // Manejar señales de terminación
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGUSR2', () => shutdown('SIGUSR2')); // Nodemon

  // Manejar errores no capturados
  process.on('uncaughtException', (error) => {
    logger.error('❌ Uncaught Exception:', error);
    process.exit(1);
  });

  process.on('unhandledRejection', (reason, promise) => {
    logger.error('❌ Unhandled Rejection:', reason, promise);
    process.exit(1);
  });
};

// ==========================================
// INICIAR SERVIDOR
// ==========================================

// Solo iniciar servidor si este archivo es ejecutado directamente
// En ESM la comparación directa entre import.meta.url y process.argv[1]
// puede fallar (diferente formato de file URL en Windows). Convertimos
// import.meta.url a ruta de fichero y la comparamos con process.argv[1].
import { fileURLToPath as __fileURLToPath } from 'url';
const __currentFilePath = __fileURLToPath(import.meta.url);
if (process.argv[1] && __currentFilePath === process.argv[1]) {
  startServer();
}

export default app;
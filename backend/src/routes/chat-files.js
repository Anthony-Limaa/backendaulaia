import express from 'express';
import multer from 'multer';
import { ChatFileController } from '../controllers/chat-file-controller.js';
import { authenticateToken } from '../middleware/auth.js';
import { environment } from '../config/environment.js';
import logger from '../utils/logger.js';

const router = express.Router();

// Configurar almacenamiento temporal para multer
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    // Crear directorio temporal si no existe
    const tempDir = `${environment.UPLOAD_DIR}/temp_chat_files`;
    cb(null, tempDir);
  },
  filename: function (req, file, cb) {
    // Crear nombre único para el archivo temporal
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + '.' + file.originalname.split('.').pop());
  }
});

// Configurar filtro de archivos
const fileFilter = (req, file, cb) => {
  // Tipos de archivo permitidos
  const allowedTypes = [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/html',
    'text/csv'
  ];

  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    logger.warn('Intento de subir archivo no permitido:', {
      mimetype: file.mimetype,
      originalname: file.originalname,
      userId: req.user?.id
    });
    cb(new Error('Tipo de archivo no permitido'), false);
  }
};

// Configurar límites de tamaño
const limits = {
  fileSize: environment.MAX_FILE_SIZE || 10 * 1024 * 1024 // 10MB por defecto
};

// Crear middleware de multer
const upload = multer({ 
  storage: storage,
  fileFilter: fileFilter,
  limits: limits
});

/**
 * POST /api/chat/files/upload
 * Sube un archivo temporal para análisis en el chat
 */
router.post('/upload', 
  authenticateToken, 
  upload.single('file'), 
  ChatFileController.uploadTempFile
);

/**
 * GET /api/chat/files/current
 * Obtiene información del archivo temporal actual en sesión
 */
router.get('/current', 
  authenticateToken, 
  ChatFileController.getTempFileInfo
);

/**
 * DELETE /api/chat/files/current
 * Elimina el archivo temporal actual de la sesión
 */
router.delete('/current', 
  authenticateToken, 
  ChatFileController.removeTempFile
);

/**
 * POST /api/chat/files/query-with-file
 * Procesa una consulta del chat con contexto del archivo temporal
 */
router.post('/query-with-file', 
  authenticateToken, 
  ChatFileController.processChatQueryWithFile
);

export default router;
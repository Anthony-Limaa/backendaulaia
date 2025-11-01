import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { environment } from '../config/environment.js';
import logger from '../utils/logger.js';
import { extractTextFromPDF, extractTextFromDOCX, extractTextFromTXT, extractTextFromHTML } from './file-extractor-service.js';
import qdrantRagService from './qdrant-rag-service.js';

class TempFileService {
  constructor() {
    this.tempDir = path.join(environment.UPLOAD_DIR, 'temp_chat_files');
    this.maxFileSize = environment.MAX_FILE_SIZE || 10 * 1024 * 1024; // 10MB por defecto
    this.fileLifetime = 30 * 60 * 1000; // 30 minutos en milisegundos
  }

  /**
   * Inicializa el directorio de archivos temporales
   */
  /**
   * Inicializa el directorio de archivos temporales
   */
  async initialize() {
    try {
      // Crear directorio de uploads si no existe
      await fs.mkdir(environment.UPLOAD_DIR, { recursive: true });
      
      // Crear directorio de archivos temporales para chat
      await fs.mkdir(this.tempDir, { recursive: true });
      
      logger.info('Directorio de archivos temporales inicializado:', { path: this.tempDir });
    } catch (error) {
      logger.error('Error inicializando directorio de archivos temporales:', { error: error.message });
      throw error;
    }
  }

  /**
   * Guarda un archivo temporalmente
   * @param {Object} file - Archivo subido (de multer)
   * @param {number} userId - ID del usuario que sube el archivo
   * @returns {Promise<Object>} Información del archivo temporal
   */
  async saveTempFile(file, userId) {
    try {
      // Validar archivo
      this.validateFile(file);

      // Crear nombre único para el archivo temporal
      const fileExtension = path.extname(file.originalname).toLowerCase();
      const tempFilename = `temp_${userId}_${Date.now()}_${uuidv4()}${fileExtension}`;
      const tempPath = path.join(this.tempDir, tempFilename);

      // Mover archivo a ubicación temporal
      await fs.rename(file.path, tempPath);

      // Obtener información del archivo
      const stats = await fs.stat(tempPath);
      
      const fileInfo = {
        id: uuidv4(),
        originalName: file.originalname,
        tempPath: tempPath,
        size: stats.size,
        type: file.mimetype,
        extension: fileExtension,
        uploadedAt: new Date().toISOString(),
        userId: userId,
        expiresAt: new Date(Date.now() + this.fileLifetime).toISOString()
      };

      logger.info('Archivo temporal guardado:', {
        fileId: fileInfo.id,
        originalName: fileInfo.originalName,
        size: fileInfo.size,
        userId: userId
      });

      return fileInfo;
    } catch (error) {
      logger.error('Error guardando archivo temporal:', {
        error: error.message,
        originalName: file?.originalname,
        userId
      });

      // Limpiar archivo temporal si existe
      if (file && file.path) {
        try {
          await fs.unlink(file.path);
        } catch (unlinkError) {
          logger.error('Error eliminando archivo temporal:', { error: unlinkError.message });
        }
      }

      throw error;
    }
  }

  /**
   * Valida que el archivo sea aceptable para subir
   * @param {Object} file - Archivo a validar
   */
  validateFile(file) {
    // Verificar que se proporcionó un archivo
    if (!file) {
      throw new Error('No se proporcionó ningún archivo');
    }

    // Validar tipo de archivo
    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'text/html',
      'text/csv'
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      throw new Error(`Tipo de archivo no soportado: ${file.mimetype}. Tipos permitidos: PDF, DOCX, TXT, HTML, CSV`);
    }

    // Validar tamaño de archivo
    if (file.size > this.maxFileSize) {
      const maxSizeMB = this.maxFileSize / (1024 * 1024);
      throw new Error(`Archivo demasiado grande. Máximo permitido: ${maxSizeMB}MB`);
    }
  }

 /**
  * Extrae texto de un archivo temporal
  * @param {string} tempPath - Ruta del archivo temporal
  * @returns {Promise<string>} Texto extraído
  */
 async extractTextFromTempFile(tempPath) {
   try {
     const extension = path.extname(tempPath).toLowerCase();
     
     switch (extension) {
       case '.pdf':
         return await extractTextFromPDF(tempPath);
       case '.docx':
         return await extractTextFromDOCX(tempPath);
       case '.txt':
         return await extractTextFromTXT(tempPath);
       case '.html':
       case '.htm':
         return await extractTextFromHTML(tempPath);
       case '.csv':
         return await extractTextFromCSV(tempPath);
       default:
         throw new Error(`Tipo de archivo no soportado para extracción de texto: ${extension}`);
     }
   } catch (error) {
     logger.error('Error extrayendo texto del archivo temporal:', {
       error: error.message,
       tempPath
     });
     throw error;
   }
 }

 /**
  * Procesa y almacena un archivo temporal para RAG con Qdrant
  * @param {string} tempPath - Ruta del archivo temporal
  * @param {number} documentId - ID del documento
  * @param {number} userId - ID del usuario
  * @param {string} originalName - Nombre original del archivo
  * @returns {Promise<Object>} Resultado del procesamiento
  */
 async processTempFileForRAG(tempPath, documentId, userId, originalName) {
   try {
     // Extraer texto del archivo
     const content = await this.extractTextFromTempFile(tempPath);
     
     // Preparar metadatos
     const metadata = {
       fileName: originalName,
       fileSize: (await fs.stat(tempPath)).size,
       fileType: path.extname(originalName).toLowerCase(),
       processedAt: new Date().toISOString()
     };
     
     // Indexar documento en Qdrant
     const result = await qdrantRagService.indexDocument(
       documentId,
       userId,
       content,
       metadata
     );
     
     logger.info('Archivo temporal procesado para RAG con Qdrant:', {
       documentId,
       userId,
       originalName,
       contentLength: content.length,
       chunksCount: result.chunksCount
     });
     
     return result;
   } catch (error) {
     logger.error('Error procesando archivo temporal para RAG con Qdrant:', {
       error: error.message,
       documentId,
       userId,
       originalName,
       tempPath
     });
     throw error;
   }
 }

  /**
   * Elimina un archivo temporal
   * @param {string} tempPath - Ruta del archivo temporal a eliminar
   */
  async removeTempFile(tempPath) {
    try {
      await fs.unlink(tempPath);
      logger.info('Archivo temporal eliminado:', { tempPath });
    } catch (error) {
      if (error.code !== 'ENOENT') { // No hacer nada si el archivo ya no existe
        logger.error('Error eliminando archivo temporal:', {
          error: error.message,
          tempPath
        });
      }
    }
  }

  /**
   * Limpia archivos temporales expirados
   */
  async cleanupExpiredFiles() {
    try {
      const files = await fs.readdir(this.tempDir);
      const now = new Date();

      for (const file of files) {
        const filePath = path.join(this.tempDir, file);
        const stats = await fs.stat(filePath);
        
        // Si el archivo es más antiguo que el tiempo de vida permitido, eliminarlo
        if (now - stats.ctime > this.fileLifetime) {
          await this.removeTempFile(filePath);
        }
      }

      logger.info('Limpieza de archivos temporales completada');
    } catch (error) {
      logger.error('Error en la limpieza de archivos temporales:', { error: error.message });
    }
  }

  /**
   * Programa la limpieza automática de archivos expirados
   */
  scheduleCleanup() {
    // Limpiar cada 30 minutos
    setInterval(() => {
      this.cleanupExpiredFiles();
    }, 30 * 60 * 1000); // 30 minutos

    // Ejecutar limpieza inicial después de 1 minuto
    setTimeout(() => {
      this.cleanupExpiredFiles();
    }, 60 * 100);
  }
}

// Exportar instancia única
const tempFileService = new TempFileService();
export default tempFileService;
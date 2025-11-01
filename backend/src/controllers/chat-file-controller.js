import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { environment } from '../config/environment.js';
import logger from '../utils/logger.js';
import tempFileService from '../services/temp-file-service.js';
import qdrantRagService from '../services/qdrant-rag-service.js';

/**
 * Controlador para manejo de archivos temporales en el chat
 */
export class ChatFileController {
  /**
   * Sube un archivo temporal para análisis en el chat
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async uploadTempFile(req, res) {
    try {
      // Verificar que se proporcionó un archivo
      if (!req.file) {
        return res.status(400).json({
          error: 'No se proporcionó ningún archivo'
        });
      }

      // Validar tipo de archivo
      const allowedTypes = [
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'text/plain',
        'text/html',
        'text/csv'
      ];

      if (!allowedTypes.includes(req.file.mimetype)) {
        // Eliminar archivo temporal
        await fs.unlink(req.file.path).catch(() => {});
        
        return res.status(400).json({
          error: `Tipo de archivo no soportado. Tipos permitidos: PDF, DOCX, TXT, HTML, CSV`
        });
      }

      // Validar tamaño de archivo (10MB máximo)
      const maxFileSize = 10 * 1024 * 1024; // 10MB
      if (req.file.size > maxFileSize) {
        // Eliminar archivo temporal
        await fs.unlink(req.file.path).catch(() => {});
        
        return res.status(413).json({
          error: `Archivo demasiado grande. Máximo permitido: 10MB`
        });
      }

      // Crear nombre único para el archivo temporal
      const fileExtension = path.extname(req.file.originalname).toLowerCase();
      const tempFilename = `temp_${req.user.id}_${Date.now()}_${uuidv4()}${fileExtension}`;
      const tempPath = path.join(environment.UPLOAD_DIR, 'temp_chat_files', tempFilename);

      // Mover archivo a ubicación temporal
      await fs.rename(req.file.path, tempPath);

      // Obtener información del archivo
      const stats = await fs.stat(tempPath);
      
      const fileInfo = {
        id: uuidv4(),
        originalName: req.file.originalname,
        tempPath: tempPath,
        size: stats.size,
        type: req.file.mimetype,
        extension: fileExtension,
        uploadedAt: new Date().toISOString(),
        userId: req.user.id,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString() // 30 minutos
      };

      // Guardar información del archivo en sesión
      req.session.tempChatFile = fileInfo;

      logger.info('Archivo temporal subido para chat:', {
        fileId: fileInfo.id,
        originalName: fileInfo.originalName,
        size: fileInfo.size,
        userId: req.user.id
      });

      res.json({
        success: true,
        message: 'Archivo subido exitosamente',
        file: {
          id: fileInfo.id,
          originalName: fileInfo.originalName,
          size: fileInfo.size,
          uploadedAt: fileInfo.uploadedAt
        }
      });
    } catch (error) {
      logger.error('Error subiendo archivo temporal para chat:', {
        error: error.message,
        originalName: req.file?.originalname,
        userId: req.user?.id
      });

      // Limpiar archivo temporal si existe
      if (req.file && req.file.path) {
        try {
          await fs.unlink(req.file.path);
        } catch (unlinkError) {
          logger.error('Error eliminando archivo temporal:', { error: unlinkError.message });
        }
      }

      res.status(500).json({
        error: 'Error interno del servidor al procesar el archivo'
      });
    }
  }

  /**
   * Obtiene información del archivo temporal actual en sesión
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static getTempFileInfo(req, res) {
    try {
      if (!req.session.tempChatFile) {
        return res.json({
          success: true,
          file: null
        });
      }

      res.json({
        success: true,
        file: {
          id: req.session.tempChatFile.id,
          originalName: req.session.tempChatFile.originalName,
          size: req.session.tempChatFile.size,
          uploadedAt: req.session.tempChatFile.uploadedAt
        }
      });
    } catch (error) {
      logger.error('Error obteniendo información de archivo temporal:', {
        error: error.message,
        userId: req.user?.id
      });

      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }

  /**
   * Elimina el archivo temporal actual de la sesión
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async removeTempFile(req, res) {
    try {
      if (req.session.tempChatFile) {
        // Eliminar archivo físico
        const tempFilePath = req.session.tempChatFile.tempPath;
        if (tempFilePath) {
          await fs.unlink(tempFilePath).catch(() => {});
        }

        // Eliminar de sesión
        delete req.session.tempChatFile;

        logger.info('Archivo temporal eliminado de sesión:', {
          userId: req.user?.id
        });
      }

      res.json({
        success: true,
        message: 'Archivo temporal eliminado'
      });
    } catch (error) {
      logger.error('Error eliminando archivo temporal:', {
        error: error.message,
        userId: req.user?.id
      });

      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }

  /**
   * Procesa una consulta del chat con contexto del archivo temporal
   * @param {Object} req - Request object
   * @param {Object} res - Response object
   */
  static async processChatQueryWithFile(req, res) {
    try {
      const { query, context } = req.body;
      const userId = req.user?.id;

      // Verificar que se proporcionó una consulta
      if (!query || query.trim().length === 0) {
        return res.status(400).json({
          error: 'Se requiere una consulta'
        });
      }

      // Preparar opciones para el servicio de chat
      const options = {
        userId,
        context,
        maxTokens: req.body.maxTokens || 500,
        temperature: req.body.temperature || 0.7
      };

      // Si hay un archivo temporal en sesión, procesarlo y usar su contenido como contexto
     let hasTempFile = false;
     if (req.session.tempChatFile) {
       try {
         // Extraer texto del archivo temporal
         const fileText = await tempFileService.extractTextFromTempFile(
           req.session.tempChatFile.tempPath
         );
         
         // Procesar y almacenar el archivo para RAG con Qdrant
         const indexResult = await qdrantRagService.indexDocument(
           req.session.tempChatFile.id,
           userId,
           fileText,
           {
             fileName: req.session.tempChatFile.originalName,
             fileSize: req.session.tempChatFile.size,
             fileType: req.session.tempChatFile.type
           }
         );
         
         if (indexResult.success) {
           // Usar el texto del archivo como contexto adicional
           options.context = fileText;
           // Pasar el ID del archivo para que se busque específicamente en ese documento
           options.documentIds = [req.session.tempChatFile.id];
           hasTempFile = true;
           
           logger.info('Archivo temporal procesado para RAG con Qdrant:', {
             fileId: req.session.tempChatFile.id,
             originalName: req.session.tempChatFile.originalName,
             userId,
             chunksCount: indexResult.chunksCount
           });
         } else {
           logger.warn('No se pudo indexar el archivo temporal:', {
             fileId: req.session.tempChatFile.id,
             error: indexResult.error
           });
         }
       } catch (fileError) {
         logger.error('Error procesando archivo temporal para RAG:', {
           error: fileError.message,
           fileId: req.session.tempChatFile?.id,
           userId
         });
         // Continuar sin contexto de archivo si hay error
       }
     }

     // Procesar consulta con el servicio de chat
     const chatResponse = await import('../services/chat-service.js').then(m => m.ChatService.processQuery(query, options));

      // Eliminar archivo temporal después de procesarlo
      if (req.session.tempChatFile) {
        try {
          await fs.unlink(req.session.tempChatFile.tempPath).catch(() => {});
          delete req.session.tempChatFile;
        } catch (cleanupError) {
          logger.error('Error limpiando archivo temporal:', {
            error: cleanupError.message,
            fileId: req.session.tempChatFile?.id,
            userId
          });
        }
      }

      logger.info('Consulta de chat procesada con archivo temporal:', {
        queryLength: query.length,
        responseLength: chatResponse.response.length,
        userId,
        hasTempFile: !!req.session.tempChatFile
      });

      res.json({
        success: true,
        response: chatResponse.response,
        query_id: chatResponse.query_id,
        response_time: chatResponse.response_time,
        sources: chatResponse.sources,
        confidence: chatResponse.confidence
      });
    } catch (error) {
      logger.error('Error procesando consulta de chat con archivo:', {
        error: error.message,
        query: req.body.query?.substring(0, 100),
        userId: req.user?.id
      });

      if (error.message.includes('La consulta no puede estar vacía')) {
        res.status(400).json({
          error: error.message
        });
      } else {
        res.status(500).json({
          error: 'Error interno del servidor'
        });
      }
    }
  }
}
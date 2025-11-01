import { Resource } from '../models/resource.js';
import embeddingService from './embedding-service.js';
import logger from '../utils/logger.js';
import fs from 'fs/promises';
import path from 'path';
import mammoth from 'mammoth';

class DocumentProcessorService {
  constructor() {
    this.supportedTypes = {
      '.pdf': this.extractTextFromPDF,
      '.docx': this.extractTextFromDOCX,
      '.txt': this.extractTextFromTXT,
      '.html': this.extractTextFromHTML,
      '.htm': this.extractTextFromHTML
    };
  }

  /**
   * Procesa un archivo subido por un estudiante
   * @param {string} filePath - Ruta del archivo
   * @param {number} documentId - ID del documento en la base de datos
   * @param {number} userId - ID del usuario que subió el archivo
   * @param {string} fileName - Nombre original del archivo
   */
  async processUploadedDocument(filePath, documentId, userId, fileName) {
    try {
      const fileExtension = path.extname(filePath).toLowerCase();
      
      if (!this.supportedTypes[fileExtension]) {
        throw new Error(`Tipo de archivo no soportado: ${fileExtension}`);
      }

      // Extraer texto del archivo
      const textContent = await this.supportedTypes[fileExtension](filePath);
      
      // Procesar y almacenar embeddings
      await embeddingService.processDocument(
        documentId,
        userId,
        textContent,
        {
          fileName: fileName,
          originalPath: filePath,
          fileType: fileExtension,
          processedAt: new Date().toISOString()
        }
      );

      logger.info('Documento procesado exitosamente para RAG:', {
        documentId,
        userId,
        fileName,
        fileType: fileExtension,
        contentLength: textContent.length
      });

      // Actualizar el estado del documento en la base de datos
      await Resource.update(documentId, { 
        status: 'processed',
        metadata: {
          processedAt: new Date().toISOString(),
          fileType: fileExtension,
          contentLength: textContent.length
        }
      });

    } catch (error) {
      logger.error('Error procesando documento para RAG:', {
        error: error.message,
        documentId,
        userId,
        fileName
      });

      // Actualizar el estado del documento como fallido
      await Resource.update(documentId, { 
        status: 'failed',
        metadata: {
          error: error.message,
          failedAt: new Date().toISOString()
        }
      });

      throw error;
    }
  }

  /**
   * Extrae texto de un archivo PDF
   * @param {string} filePath - Ruta del archivo PDF
   * @returns {Promise<string>} Texto extraído
   */
  async extractTextFromPDF(filePath) {
    try {
      // Importar pdf-parse dinámicamente
      const { default: pdfParse } = await import('pdf-parse');
      const dataBuffer = await fs.readFile(filePath);
      const data = await pdfParse(dataBuffer);
      return data.text;
    } catch (error) {
      logger.error('Error extrayendo texto de PDF:', {
        error: error.message,
        filePath
      });
      throw error;
    }
  }

  /**
   * Extrae texto de un archivo DOCX
   * @param {string} filePath - Ruta del archivo DOCX
   * @returns {Promise<string>} Texto extraído
   */
  async extractTextFromDOCX(filePath) {
    try {
      const result = await mammoth.extractRawText({ path: filePath });
      return result.value;
    } catch (error) {
      logger.error('Error extrayendo texto de DOCX:', {
        error: error.message,
        filePath
      });
      throw error;
    }
  }

  /**
   * Extrae texto de un archivo TXT
   * @param {string} filePath - Ruta del archivo TXT
   * @returns {Promise<string>} Texto extraído
   */
  async extractTextFromTXT(filePath) {
    try {
      const content = await fs.readFile(filePath, 'utf8');
      return content;
    } catch (error) {
      logger.error('Error extrayendo texto de TXT:', {
        error: error.message,
        filePath
      });
      throw error;
    }
  }

  /**
   * Extrae texto de un archivo HTML
   * @param {string} filePath - Ruta del archivo HTML
   * @returns {Promise<string>} Texto extraído
   */
  async extractTextFromHTML(filePath) {
    try {
      const content = await fs.readFile(filePath, 'utf8');
      // Remover etiquetas HTML y extraer solo texto
      const textContent = content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      return textContent;
    } catch (error) {
      logger.error('Error extrayendo texto de HTML:', {
        error: error.message,
        filePath
      });
      throw error;
    }
  }

  /**
   * Elimina embeddings asociados a un documento
   * @param {number} documentId - ID del documento
   */
  async removeDocumentFromRAG(documentId) {
    try {
      await embeddingService.deleteDocumentEmbeddings(documentId);
      
      logger.info('Embeddings eliminados para documento:', {
        documentId
      });
    } catch (error) {
      logger.error('Error eliminando embeddings de documento:', {
        error: error.message,
        documentId
      });
      throw error;
    }
  }
}

// Exportar instancia única
const documentProcessorService = new DocumentProcessorService();
export default documentProcessorService;
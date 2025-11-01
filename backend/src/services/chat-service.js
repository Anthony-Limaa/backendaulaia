import { QueryHistory } from '../models/query-history.js';
import { Resource } from '../models/resource.js';
import logger from '../utils/logger.js';
import simpleGeminiService from './simple-gemini-service.js';
import qdrantRagService from './qdrant-rag-service.js';
import { environment } from '../config/environment.js';

/**
 * Servicio de chat para manejar consultas con la API de Gemini y RAG usando Qdrant
 */
export class ChatService {
  /**
   * Procesa una consulta de chat y genera una respuesta usando Gemini
   * @param {string} query - Consulta del usuario
   * @param {Object} options - Opciones adicionales
   * @param {Array} options.documentIds - IDs de documentos específicos para consultar (opcional)
   * @param {string} options.context - Contexto adicional (opcional)
   * @param {number} options.userId - ID del usuario que hace la consulta (opcional)
   * @param {number} options.maxTokens - Máximo de tokens para la respuesta (opcional)
   * @param {number} options.temperature - Temperatura para la generación (opcional)
   * @returns {Promise<Object>} Respuesta generada por Gemini
   */
  static async processQuery(query, options = {}) {
    const { userId, documentIds = null, context = null, maxTokens = 50, temperature = 0.7 } = options;
    const startTime = Date.now();

    try {
      // Validar consulta
      if (!query || query.trim().length === 0) {
        throw new Error('La consulta no puede estar vacía');
      }

      // Si se especifican documentos, verificar acceso
      if (documentIds && documentIds.length > 0) {
        await this.verifyDocumentAccess(documentIds, userId);
      }

     // Buscar documentos relevantes usando RAG con Qdrant si hay documentos especificados o userId
     let relevantDocuments = [];
     try {
       if (documentIds && documentIds.length > 0) {
         // Buscar en documentos específicos
         for (const docId of documentIds) {
           const docs = await qdrantRagService.searchRelevantDocuments(query, 3, docId, userId);
           relevantDocuments = relevantDocuments.concat(docs);
         }
       } else if (userId) {
         // Buscar en todos los documentos del usuario
         relevantDocuments = await qdrantRagService.searchRelevantDocuments(query, 5, null, userId);
       }
     } catch (error) {
       logger.error('Error buscando documentos relevantes para RAG con Qdrant:', {
         error: error.message,
         queryLength: query.length,
         userId,
         documentIds,
         stack: error.stack
       });
       // Continuar sin documentos relevantes si hay un error en la búsqueda
       // Esto permite que el servicio funcione incluso si Qdrant no está disponible
       relevantDocuments = [];
     }

      // Generar respuesta usando Gemini con contexto de documentos
      const response = await this.generateResponse(query, context, relevantDocuments, { maxTokens, temperature });

      // Calcular tiempo de respuesta
      const responseTime = Date.now() - startTime;

      // Guardar en historial si hay usuario
      let queryHistory = null;
      if (userId) {
        queryHistory = await QueryHistory.create({
          user_id: userId,
          query: query,
          response: response,
          sources: documentIds,
          response_time: responseTime
        });

        logger.aiQuery(userId, query, responseTime, {
          sources: documentIds,
          contextLength: context?.length || 0,
          relevantDocs: relevantDocuments.length
        });
      }

      return {
        response: response,
        query_id: queryHistory?.id,
        response_time: responseTime,
        sources: relevantDocuments,
        confidence: relevantDocuments.length > 0 ? 0.9 : 0.5
      };
    } catch (error) {
      logger.aiError(userId, error, query, context);

      throw error;
    }
  }

  /**
   * Verifica que el usuario tenga acceso a los documentos especificados
   * @param {Array} documentIds - IDs de documentos a verificar
   * @param {number} userId - ID del usuario
   */
  static async verifyDocumentAccess(documentIds, userId) {
    for (const docId of documentIds) {
      const resource = await Resource.findById(docId);

      if (!resource) {
        throw new Error(`Documento ${docId} no encontrado`);
      }

      if (!resource.hasAccess(userId)) {
        throw new Error(`Acceso denegado al documento ${docId}`);
      }
    }
  }

  /**
   * Genera una respuesta usando la API de Gemini
   * @param {string} query - Consulta del usuario
   * @param {string} context - Contexto adicional
   * @param {Object} options - Opciones del modelo
   * @returns {string} Respuesta generada
   */
  static async generateResponse(query, context = null, relevantDocuments = [], options = {}) {
    try {
      const { maxTokens = 50, temperature = 0.7 } = options;

      // Preparar el prompt contexto de documentos si están disponibles
      let prompt = query;
      
      if (relevantDocuments && relevantDocuments.length > 0) {
        // Crear contexto con los documentos relevantes
        const documentContext = relevantDocuments
          .map(doc => `Documento ${doc.documentId} (${doc.metadata?.fileName || 'archivo'}):\n${doc.content}`)
          .join('\n\n---\n\n');
        
        prompt = `Contexto de documentos:\n${documentContext}\n\nPregunta: ${query}`;
      } else if (context) {
        // Usar el contexto proporcionado si no hay documentos relevantes
        prompt = `${context}\n\nPregunta: ${query}`;
      }

      // Detectar si la consulta requiere acceso a archivos locales
      const requiresFileAccess = await this.checkFileAccessRequest(query);
      if (requiresFileAccess) {
        const fileAccessPrompt = await this.processFileAccessRequest(query, prompt);
        if (fileAccessPrompt) {
          prompt = fileAccessPrompt;
        }
      }

      // Usar el servicio de Gemini para generar la respuesta
      const response = await simpleGeminiService.generateResponse(prompt);
      
      logger.info('Respuesta generada exitosamente por Gemini', {
        queryLength: query.length,
        responseLength: response.length,
        documentsUsed: relevantDocuments.length,
        fileAccessUsed: !!requiresFileAccess
      });
      
      return response;
    } catch (error) {
      logger.error('Error generando respuesta con Gemini:', {
        error: error.message,
        query
      });
      
      // En lugar de propagar el error, devolver un mensaje de error específico
      // para que el controlador pueda manejarlo adecuadamente
      throw error;
    }
  }

  /**
   * Verifica si la consulta requiere acceso a archivos locales
   * @param {string} query - Consulta del usuario
   * @returns {Promise<boolean>} True si requiere acceso a archivos
   */
  static async checkFileAccessRequest(query) {
    const lowerQuery = query.toLowerCase();
    const fileAccessKeywords = [
      'archivo', 'documento', 'leer archivo', 'contenido de', 'contenido del archivo',
      'buscar en', 'revisar', 'contenido de', 'leer el archivo', 'mostrar archivo',
      'archivo local', 'documento local', 'leer contenido', 'contenido local'
    ];
    
    return fileAccessKeywords.some(keyword => lowerQuery.includes(keyword));
  }

  /**
   * Procesa una solicitud de acceso a archivos locales
   * @param {string} query - Consulta original del usuario
   * @param {string} originalPrompt - Prompt original
   * @returns {Promise<string>} Nuevo prompt con contenido de archivos o null si no aplica
   */
  static async processFileAccessRequest(query, originalPrompt) {
    try {
      // Extraer posibles rutas de archivos de la consulta
      const filePathRegex = /(?:archivo|documento|file)\s+["']([^"']+)["']|["']([^"']+\.(?:pdf|docx?|txt|md|json|csv))["']/gi;
      const matches = [...query.matchAll(filePathRegex)];
      
      if (matches.length > 0) {
        let fileContents = [];
        for (const match of matches) {
          const filePath = match[1] || match[2]; // Captura del grupo 1 o 2
          if (filePath) {
            try {
              const fileData = await this.readLocalFile(filePath);
              fileContents.push(`Contenido del archivo "${filePath}":\n${fileData.content}`);
            } catch (error) {
              logger.warn('No se pudo leer archivo local:', {
                filePath,
                error: error.message
              });
              fileContents.push(`No se pudo leer el archivo "${filePath}": ${error.message}`);
            }
          }
        }
        
        if (fileContents.length > 0) {
          return `Contexto de archivos locales:\n${fileContents.join('\n\n')}\n\n${originalPrompt}`;
        }
      }

      // Buscar archivos si la consulta sugiere una búsqueda
      const searchKeywords = ['buscar', 'encontrar', 'localizar', 'buscar en', 'buscar archivo'];
      const hasSearchKeyword = searchKeywords.some(keyword => query.toLowerCase().includes(keyword));
      
      if (hasSearchKeyword) {
        // Extraer posibles patrones de búsqueda
        const searchPatternRegex = /(?:buscar|encontrar|localizar)\s+(?:archivo|documento|files?)\s+(?:con|que contenga|que tengan?)\s+["']([^"']+)["']|["']([^"']+)["']\s+(?:archivo|documentos?)/gi;
        const searchMatches = [...query.matchAll(searchPatternRegex)];
        
        if (searchMatches.length > 0) {
          for (const searchMatch of searchMatches) {
            const pattern = searchMatch[1] || searchMatch[2];
            if (pattern) {
              try {
                const searchResults = await this.searchLocalFiles(pattern, environment.UPLOADS_DIR || './uploads');
                if (searchResults.results && searchResults.results.length > 0) {
                  const filesInfo = searchResults.results.slice(0, 5).join('\n'); // Limitar a 5 resultados
                  return `Archivos encontrados que coinciden con "${pattern}":\n${filesInfo}\n\n${originalPrompt}`;
                }
              } catch (error) {
                logger.warn('No se pudo buscar archivos locales:', {
                  pattern,
                  error: error.message
                });
              }
            }
          }
        }
      }

      return null;
    } catch (error) {
      logger.error('Error procesando solicitud de acceso archivos:', {
        error: error.message,
        query
      });
      return null;
    }
  }

  /**
   * Obtiene el historial de consultas de un usuario
   * @param {number} userId - ID del usuario
   * @param {Object} pagination - Configuración de paginación
   * @returns {Promise<QueryHistory[]>} Historial de consultas
   */
  static async getQueryHistory(userId, pagination = {}) {
    try {
      const { limit = 20, offset = 0 } = pagination;
      return await QueryHistory.findByUser(userId, limit, offset);
    } catch (error) {
      logger.error('Error obteniendo historial de consultas:', {
        error: error.message,
        userId,
        pagination
      });
      throw error;
    }
  }

  /**
   * Obtiene una consulta específica del historial
   * @param {number} queryId - ID de la consulta
   * @param {number} userId - ID del usuario
   * @returns {Promise<QueryHistory>} Consulta encontrada
   */
  static async getQueryById(queryId, userId) {
    try {
      const query = await QueryHistory.findByIdAndUser(queryId, userId);

      if (!query) {
        throw new Error('Consulta no encontrada');
      }

      return query;
    } catch (error) {
      logger.error('Error obteniendo consulta por ID:', {
        error: error.message,
        queryId,
        userId
      });
      throw error;
    }
  }

  /**
   * Busca consultas por término en el historial del usuario
   * @param {number} userId - ID del usuario
   * @param {string} searchTerm - Término de búsqueda
   * @returns {Promise<QueryHistory[]>} Consultas que coinciden
   */
  static async searchQueryHistory(userId, searchTerm) {
    try {
      return await QueryHistory.searchByQuery(searchTerm, userId);
    } catch (error) {
      logger.error('Error buscando en historial de consultas:', {
        error: error.message,
        userId,
        searchTerm
      });
      throw error;
    }
  }

  /**
   * Obtiene estadísticas del sistema de chat
   * @returns {Promise<Object>} Estadísticas del chat
   */
  static async getChatStats() {
    try {
      const recentQueries = await QueryHistory.findRecent(24); // Últimas 24 horas
      const statsByPeriod = await QueryHistory.getStatsByPeriod('day');
      const frequentQueries = await QueryHistory.getFrequentQueries(10);

      return {
        totalQueriesToday: recentQueries.length,
        averageResponseTime: this.calculateAverageResponseTime(recentQueries),
        statsByPeriod,
        frequentQueries,
        systemHealth: 'operational'
      };
    } catch (error) {
      logger.error('Error obteniendo estadísticas de chat:', {
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Calcula el tiempo promedio de respuesta
   * @param {QueryHistory[]} queries - Array de consultas
   * @returns {number} Tiempo promedio en milisegundos
   */
  static calculateAverageResponseTime(queries) {
    if (queries.length === 0) return 0;

    const totalTime = queries.reduce((sum, query) => sum + (query.response_time || 0), 0);
    return Math.round(totalTime / queries.length);
  }

  /**
   * Elimina una consulta del historial del usuario
   * @param {number} queryId - ID de la consulta
   * @param {number} userId - ID del usuario
   * @returns {Promise<boolean>} True si se eliminó correctamente
   */
  static async deleteQuery(queryId, userId) {
    try {
      const query = await QueryHistory.findByIdAndUser(queryId, userId);

      if (!query) {
        throw new Error('Consulta no encontrada');
      }

      await query.delete();

      logger.info('Consulta eliminada del historial:', {
        queryId,
        userId
      });

      return true;
    } catch (error) {
      logger.error('Error eliminando consulta del historial:', {
        error: error.message,
        queryId,
        userId
      });
      throw error;
    }
  }

  /**
   * Busca archivos locales usando el servidor MCP
   * @param {string} pattern - Patrón de búsqueda
   * @param {string} searchPath - Ruta donde buscar
   * @returns {Promise<Object>} Resultados de la búsqueda
   */
  static async searchLocalFiles(pattern, searchPath) {
    try {
      // Importar dinámicamente geminiService para evitar dependencias circulares
      const { default: geminiService } = await import('./gemini-service.js');
      return await geminiService.searchLocalFiles(pattern, searchPath);
    } catch (error) {
      logger.error('Error buscando archivos locales:', {
        error: error.message,
        pattern,
        searchPath
      });
      throw error;
    }
  }

  /**
   * Lee un archivo local usando el servidor MCP
   * @param {string} filePath - Ruta del archivo a leer
   * @returns {Promise<Object>} Contenido del archivo
   */
  static async readLocalFile(filePath) {
    try {
      // Importar dinámicamente geminiService para evitar dependencias circulares
      const { default: geminiService } = await import('./gemini-service.js');
      return await geminiService.readLocalFile(filePath);
    } catch (error) {
      logger.error('Error leyendo archivo local:', {
        error: error.message,
        filePath
      });
      throw error;
    }
  }

  /**
   * Lista el contenido de un directorio local usando el servidor MCP
   * @param {string} dirPath - Ruta del directorio a listar
   * @returns {Promise<Object>} Contenido del directorio
   */
  static async listLocalDirectory(dirPath) {
    try {
      // Importar dinámicamente geminiService para evitar dependencias circulares
      const { default: geminiService } = await import('./gemini-service.js');
      return await geminiService.listLocalDirectory(dirPath);
    } catch (error) {
      logger.error('Error listando directorio local:', {
        error: error.message,
        dirPath
      });
      throw error;
    }
  }
}
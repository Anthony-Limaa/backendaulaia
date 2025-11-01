import { QdrantClient } from '@qdrant/js-client-rest';
import embeddingService from './embedding-service.js';
import qdrantConfig from '../config/qdrant.js';
import logger from '../utils/logger.js';

class QdrantRagService {
  constructor() {
    // Usar configuración de Qdrant
    this.qdrantUrl = qdrantConfig.url;
    this.qdrantApiKey = qdrantConfig.apiKey;
    this.collectionName = qdrantConfig.collectionName;
    
    // Inicializar cliente de Qdrant con configuración
    this.client = new QdrantClient(qdrantConfig.getConnectionConfig());
    
    // Dimensiones para embeddings de Google (text-embedding-005)
    this.embeddingDimension = qdrantConfig.embeddingDimension;
    this.similarityMetric = qdrantConfig.similarityMetric;
  }

  /**
   * Asegura que la colección exista en Qdrant
   * @param {number} dimension - Dimensiones del vector de embeddings
   */
  async ensureCollection(dimension = this.embeddingDimension) {
    try {
      const collections = await this.client.getCollections();
      const exists = collections.collections.some(c => c.name === this.collectionName);
      
      if (!exists) {
        await this.client.createCollection({
          collection_name: this.collectionName,
          vectors: { 
            size: dimension, 
            distance: this.similarityMetric // Distancia coseno para búsqueda semántica
          }
        });
        
        logger.info('Colección Qdrant creada exitosamente', { 
          collection: this.collectionName,
          dimension
        });
      } else {
        logger.info('Colección Qdrant ya existe', { 
          collection: this.collectionName
        });
      }
      
      return true;
    } catch (error) {
      logger.error('Error asegurando colección Qdrant:', { 
        error: error.message,
        collection: this.collectionName
      });
      throw error;
    }
  }

  /**
   * Indexa un documento en Qdrant dividiéndolo en chunks
   * @param {number} documentId - ID del documento
   * @param {number} userId - ID del usuario
   * @param {string} content - Contenido del documento
   * @param {Object} metadata - Metadatos adicionales
   */
  async indexDocument(documentId, userId, content, metadata = {}) {
    try {
      // Asegurar que la colección exista
      await this.ensureCollection();
      
      // Dividir el contenido en chunks manejables
      const chunks = embeddingService.splitTextIntoChunks(content);
      
      // Generar embeddings para cada chunk
      const points = [];
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const embedding = await embeddingService.generateEmbedding(chunk);
        
        points.push({
          id: `${documentId}_${i}`,
          vector: embedding,
          payload: {
            document_id: documentId,
            user_id: userId,
            chunk_text: chunk,
            chunk_index: i,
            total_chunks: chunks.length,
            ...metadata
          }
        });
      }
      
      // Insertar puntos en Qdrant
      await this.client.upsert({
        collection_name: this.collectionName,
        points
      });
      
      logger.info('Documento indexado exitosamente en Qdrant', {
        documentId,
        userId,
        chunksCount: chunks.length
      });
      
      return { success: true, chunksCount: chunks.length };
    } catch (error) {
      logger.error('Error indexando documento en Qdrant:', {
        error: error.message,
        documentId,
        userId
      });
      
      return { success: false, error: error.message };
    }
  }

  /**
   * Busca documentos relevantes basados en una consulta
   * @param {string} query - Consulta del usuario
   * @param {number} limit - Número máximo de resultados
   * @param {number} documentId - ID del documento específico (opcional)
   * @param {number} userId - ID del usuario (opcional)
   * @returns {Promise<Array>} Resultados de búsqueda
   */
  async searchRelevantDocuments(query, limit = 5, documentId = null, userId = null) {
    try {
      // Generar embedding para la consulta
      const queryEmbedding = await embeddingService.generateEmbedding(query);
      
      // Preparar filtro de búsqueda
      const filter = {};
      const mustConditions = [];
      
      // Filtrar por documento específico si se proporciona
      if (documentId) {
        mustConditions.push({
          key: 'document_id',
          match: { value: documentId }
        });
      }
      
      // Filtrar por usuario si se proporciona
      if (userId) {
        mustConditions.push({
          key: 'user_id',
          match: { value: userId }
        });
      }
      
      if (mustConditions.length > 0) {
        filter.must = mustConditions;
      }
      
     // Realizar búsqueda en Qdrant
     const searchParams = {
       collection_name: this.collectionName,
       vector: queryEmbedding,
       limit,
       with_payload: true
     };
     
     // Solo agregar el filtro si tiene condiciones
     if (Object.keys(filter).length > 0) {
       searchParams.filter = filter;
     }
     
     const results = await this.client.search(searchParams);
      
      // Formatear resultados
      const formattedResults = results.map(result => ({
        documentId: result.payload.document_id,
        userId: result.payload.user_id,
        content: result.payload.chunk_text,
        metadata: {
          chunkIndex: result.payload.chunk_index,
          totalChunks: result.payload.total_chunks,
          ...result.payload
        },
        score: result.score,
        distance: 1 - result.score // Convertir similitud a distancia
      }));
      
      logger.info('Búsqueda en Qdrant completada', {
        queryLength: query.length,
        resultsCount: formattedResults.length,
        documentId,
        userId
      });
      
      return formattedResults;
    } catch (error) {
      logger.error('Error buscando documentos relevantes en Qdrant:', {
        error: error.message,
        queryLength: query.length,
        documentId,
        userId
      });
      
      return [];
    }
  }

  /**
   * Elimina embeddings de un documento específico
   * @param {number} documentId - ID del documento a eliminar
   */
  async deleteDocumentEmbeddings(documentId) {
    try {
      await this.client.delete({
        collection_name: this.collectionName,
        points_selector: {
          filter: {
            must: [
              {
                key: 'document_id',
                match: { value: documentId }
              }
            ]
          }
        }
      });
      
      logger.info('Embeddings de documento eliminados de Qdrant', {
        documentId
      });
    } catch (error) {
      logger.error('Error eliminando embeddings de documento en Qdrant:', {
        error: error.message,
        documentId
      });
      throw error;
    }
  }

  /**
   * Obtiene el contenido completo de un documento específico
   * @param {number} documentId - ID del documento
   * @returns {Promise<string>} Contenido completo del documento
   */
  async getDocumentContent(documentId) {
    try {
      // Buscar todos los chunks del documento ordenados por índice
      const results = await this.client.scroll({
        collection_name: this.collectionName,
        filter: {
          must: [
            {
              key: 'document_id',
              match: { value: documentId }
            }
          ]
        },
        with_payload: true,
        order_by: {
          key: 'chunk_index',
          direction: 'asc'
        }
      });
      
      // Ordenar chunks por índice y concatenar contenido
      const sortedChunks = results.points
        .sort((a, b) => a.payload.chunk_index - b.payload.chunk_index)
        .map(point => point.payload.chunk_text);
      
      return sortedChunks.join(' ');
    } catch (error) {
      logger.error('Error obteniendo contenido de documento de Qdrant:', {
        error: error.message,
        documentId
      });
      throw error;
    }
  }

  /**
   * Verifica la salud del servicio Qdrant
   * @returns {Promise<Object>} Estado del servicio
   */
  async healthCheck() {
    try {
      const health = await this.client.health();
      return {
        status: 'healthy',
        qdrant: health
      };
    } catch (error) {
      logger.error('Error en health check de Qdrant:', {
        error: error.message
      });
      
      return {
        status: 'unhealthy',
        error: error.message
      };
    }
  }
}

// Exportar instancia única
const qdrantRagService = new QdrantRagService();
export default qdrantRagService;
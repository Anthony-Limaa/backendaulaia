import { environment } from './environment.js';
import logger from '../utils/logger.js';

/**
 * Configuración de Qdrant para el sistema RAG
 */
class QdrantConfig {
  constructor() {
    this.url = environment.QDRANT_URL || 'http://localhost:6333';
    this.apiKey = environment.QDRANT_API_KEY || '';
    this.collectionName = environment.QDRANT_COLLECTION || 'academic_resources';
    this.embeddingDimension = 768; // Dimensión para text-embedding-004 de Google
    this.similarityMetric = 'Cosine'; // Métrica de similitud para búsqueda vectorial
  }

  /**
   * Verifica que la configuración de Qdrant sea válida
   * @returns {boolean} True si la configuración es válida
   */
  isValid() {
    return this.url && this.url.length > 0;
  }

  /**
   * Obtiene la configuración de conexión para el cliente de Qdrant
   * @returns {Object} Configuración de conexión
   */
  getConnectionConfig() {
    const config = {
      url: this.url
    };

    if (this.apiKey && this.apiKey.length > 0) {
      config.apiKey = this.apiKey;
    }

    return config;
  }

  /**
   * Obtiene la configuración de la colección para Qdrant
   * @returns {Object} Configuración de la colección
   */
  getCollectionConfig() {
    return {
      collection_name: this.collectionName,
      vectors: {
        size: this.embeddingDimension,
        distance: this.similarityMetric
      }
    };
  }

  /**
   * Verifica la conexión con Qdrant
   * @returns {Promise<boolean>} True si la conexión es exitosa
   */
  async checkConnection() {
    try {
      // Importar cliente de Qdrant dinámicamente
      const { QdrantClient } = await import('@qdrant/js-client-rest');
      
      // Crear cliente con configuración actual
      const client = new QdrantClient(this.getConnectionConfig());
      
      // Verificar conexión
      const health = await client.health();
      
      if (health.status === 'ok') {
        logger.info('✅ Conexión exitosa con Qdrant', {
          url: this.url,
          status: health.status,
          version: health.version
        });
        return true;
      } else {
        logger.warn('⚠️  Estado inesperado de Qdrant:', {
          status: health.status,
          url: this.url
        });
        return false;
      }
    } catch (error) {
      logger.error('❌ Error conectando con Qdrant:', {
        error: error.message,
        url: this.url
      });
      return false;
    }
  }

  /**
   * Verifica que la colección exista y la crea si no existe
   * @returns {Promise<boolean>} True si la colección está lista
   */
  async ensureCollection() {
    try {
      // Importar cliente de Qdrant dinámicamente
      const { QdrantClient } = await import('@qdrant/js-client-rest');
      
      // Crear cliente con configuración actual
      const client = new QdrantClient(this.getConnectionConfig());
      
      // Verificar si la colección existe
      const collections = await client.getCollections();
      const exists = collections.collections.some(c => c.name === this.collectionName);
      
      if (!exists) {
        // Crear colección
        await client.createCollection(this.getCollectionConfig());
        logger.info('✅ Colección Qdrant creada:', { collection: this.collectionName });
      } else {
        logger.info('✅ Colección Qdrant ya existe:', { collection: this.collectionName });
      }
      
      return true;
    } catch (error) {
      logger.error('❌ Error asegurando colección Qdrant:', {
        error: error.message,
        collection: this.collectionName
      });
      return false;
    }
  }
}

// Exportar instancia única
const qdrantConfig = new QdrantConfig();
export default qdrantConfig;
import axios from 'axios';
import { environment } from '../config/environment.js';
import logger from '../utils/logger.js';

class GoogleEmbeddingService {
  constructor() {
    this.geminiApiKey = environment.GEMINI_API_KEY;
    this.embeddingModel = 'text-embedding-004'; // Modelo de embeddings de Google
    this.maxChunkSize = 512; // Tokens por chunk
  }

  /**
   * Genera embeddings para un texto usando la API de Google
   * @param {string} text - Texto para generar embedding
   * @returns {Promise<Array<number>>} Vector de embedding
   */
  async generateEmbedding(text) {
    try {
      // Asegurarse de que el texto no esté vacío
      if (!text || text.trim().length === 0) {
        throw new Error('Texto vacío para generar embedding');
      }

      // Truncar el texto si es demasiado largo para la API de embeddings
      const maxTextLength = 30720; // Límite típico para modelos de embeddings
      const truncatedText = text.length > maxTextLength ? text.substring(0, maxTextLength) : text;

      const response = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/${this.embeddingModel}:embedContent?key=${this.geminiApiKey}`,
        {
          content: {
            parts: [
              { text: truncatedText }
            ]
          }
        },
        {
          headers: {
            'Content-Type': 'application/json'
          }
        }
      );

      if (response.data && response.data.embedding && response.data.embedding.values) {
        return response.data.embedding.values;
      } else {
        throw new Error('Respuesta inesperada de la API de embeddings');
      }
    } catch (error) {
      logger.error('Error generando embedding con Google:', {
        error: error.message,
        textLength: text.length,
        status: error.response?.status,
        statusText: error.response?.statusText,
        responseData: error.response?.data
      });

      // Proporcionar un embedding de fallback en caso de error
      return this.generateFallbackEmbedding(text);
    }
  }

  /**
   * Genera embeddings para múltiples textos
   * @param {Array<string>} texts - Array de textos para generar embeddings
   * @returns {Promise<Array<Array<number>>>} Array de vectores de embedding
   */
  async generateEmbeddings(texts) {
    try {
      const embeddings = [];
      for (const text of texts) {
        const embedding = await this.generateEmbedding(text);
        embeddings.push(embedding);
      }
      return embeddings;
    } catch (error) {
      logger.error('Error generando embeddings múltiples con Google:', {
        error: error.message,
        textsCount: texts.length
      });
      throw error;
    }
  }

  /**
   * Genera un embedding de fallback cuando la API no está disponible
   * @param {string} text - Texto para generar embedding de fallback
   * @returns {Array<number>} Vector de embedding simulado
   */
  generateFallbackEmbedding(text) {
    // Crear un vector determinista basado en el texto
    const hash = this.simpleHash(text);
    const vector = [];
    
    // Generar 1536 dimensiones (tamaño típico para embeddings)
    for (let i = 0; i < 1536; i++) {
      const pseudoRandom = Math.sin(hash + i) * 0.5 + 0.5;
      vector.push(pseudoRandom);
    }
    
    return vector;
  }

  /**
   * Función hash simple para generar valores consistentes
   * @param {string} str - String para hashear
   * @returns {number} Valor hash
   */
  simpleHash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convertir a 32-bit integer
    }
    return Math.abs(hash);
  }

  /**
   * Divide un texto en chunks manejables
   * @param {string} text - Texto a dividir
   * @param {number} chunkSize - Tamaño máximo del chunk
   * @returns {Array<string>} Array de chunks
   */
  splitTextIntoChunks(text, chunkSize = this.maxChunkSize) {
    const sentences = text.split(/(?<=[.!?])\s+/g);
    const chunks = [];
    let currentChunk = '';

    for (const sentence of sentences) {
      if ((currentChunk + ' ' + sentence).length > chunkSize && currentChunk) {
        chunks.push(currentChunk.trim());
        currentChunk = sentence;
      } else {
        currentChunk += (currentChunk ? ' ' : '') + sentence;
      }
    }

    if (currentChunk) {
      chunks.push(currentChunk.trim());
    }

    return chunks;
  }
}

// Exportar instancia única
const googleEmbeddingService = new GoogleEmbeddingService();
export default googleEmbeddingService;
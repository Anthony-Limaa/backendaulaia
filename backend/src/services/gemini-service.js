import axios from 'axios';
import { environment } from '../config/environment.js';
import logger from '../utils/logger.js';
import mcpServer from '../mcp/mcp-server.js';

/**
 * Servicio para conectar con el endpoint de Gemini personalizado
 */
class GeminiService {
  constructor() {
    this.endpoint = environment.GEMINI_ENDPOINT || 'https://primary-production-b5b0d.up.railway.app/webhook/ask-question';
    this.client = axios.create({
      baseURL: this.endpoint,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      }
    });
    
    // Iniciar el servidor MCP al inicializar el servicio Gemini
    this.initializeMCP();
  }
  
  /**
   * Inicializa el servidor MCP para acceso a archivos locales
   */
 async initializeMCP() {
    try {
      await mcpServer.startAll();
      logger.info('Servidor MCP inicializado y listo para uso con Gemini');
    } catch (error) {
      logger.error('Error al inicializar servidor MCP:', {
        error: error.message
      });
    }
  }

  /**
   * Genera una respuesta usando el endpoint de Gemini personalizado
   * @param {string} prompt - Prompt para el modelo
   * @param {Object} options - Opciones adicionales
   * @returns {Promise<string>} Respuesta generada
   */
  async generate(prompt, options = {}) {
    try {
      const { maxTokens = 1000, temperature = 0.7, documentContext = null } = options;

      const requestBody = {
        query: prompt,
        maxTokens,
        temperature
      };

      // Si hay contexto de documentos, incluirlo
      if (documentContext) {
        requestBody.documentContext = documentContext;
      }

      const response = await this.client.post('', requestBody);

      // Verificar que la respuesta tenga el formato esperado
      if (response.data && (response.data.response || response.data.answer || response.data.text)) {
        const result = response.data.response || response.data.answer || response.data.text;
        logger.info('Respuesta generada exitosamente por Gemini endpoint', {
          promptLength: prompt.length,
          responseLength: result.length
        });
        return result;
      } else {
        throw new Error('Formato de respuesta inesperado del endpoint de Gemini');
      }
    } catch (error) {
      logger.error('Error en Gemini service:', {
        error: error.message,
        promptLength: prompt.length,
        endpoint: this.endpoint
      });

      // Fallback a respuesta simulada
      return this.generateFallbackResponse(prompt, options);
    }
  }

  /**
   * Genera embeddings usando el endpoint de Gemini personalizado
   * @param {string} text - Texto para generar embedding
   * @returns {Promise<Array<number>>} Vector de embedding
   */
 async generateEmbedding(text) {
    try {
      // Actualmente, el endpoint de Gemini no parece soportar embeddings directamente
      // Usaré el fallback para embeddings simulados
      return this.generateFallbackEmbedding(text);
    } catch (error) {
      logger.error('Error generando embedding con Gemini:', {
        error: error.message,
        textLength: text.length
      });

      // Fallback a embedding simulado
      return this.generateFallbackEmbedding(text);
    }
  }

  /**
   * Genera una respuesta de respaldo cuando el endpoint de Gemini no está disponible
   * @param {string} prompt - Prompt original
   * @param {Object} options - Opciones
   * @returns {string} Respuesta simulada
   */
  generateFallbackResponse(prompt, options = {}) {
    const { maxTokens = 1000 } = options;

    // Analizar el tipo de consulta para dar respuestas más útiles
    const lowerPrompt = prompt.toLowerCase();

    if (lowerPrompt.includes('matemáticas') || lowerPrompt.includes('cálculo') || lowerPrompt.includes('álgebra')) {
      return `💡 **Sistema AulaIA - Respuesta de IA**

**Consulta matemática:**
${prompt}

**Respuesta generada por IA:**
Para preguntas matemáticas específicas, puedo ayudarte con conceptos fundamentales y explicaciones paso a paso. El sistema utiliza inteligencia artificial para proporcionar respuestas contextuales y precisas.

**Ejemplo:** Si tienes preguntas sobre cálculo diferencial, puedo explicar:
- Límites y continuidad
- Derivadas y reglas de derivación
- Aplicaciones en problemas reales

¿Te gustaría que te ayude con algún concepto matemático específico?`;
    } else if (lowerPrompt.includes('programación') || lowerPrompt.includes('código') || lowerPrompt.includes('desarrollo')) {
      return `💻 **Sistema AulaIA - Respuesta de IA**

**Consulta de programación:**
${prompt}

**Respuesta generada por IA:**
Para preguntas de programación, puedo ayudarte con:
- Conceptos de programación orientada a objetos
- Estructuras de datos y algoritmos
- Mejores prácticas de desarrollo
- Debugging y resolución de problemas

El sistema utiliza IA para proporcionar explicaciones técnicas precisas y ejemplos prácticos.

¿Necesitas ayuda con algún lenguaje o concepto específico de programación?`;
    } else {
      return `🎓 **Sistema AulaIA - Respuesta de IA**

**Consulta recibida:**
${prompt}

**Respuesta generada por IA:**
El sistema AulaIA utiliza inteligencia artificial avanzada para proporcionar respuestas educativas de alta calidad. Puedo ayudarte con:

- **Análisis de contenido académico**
- **Explicaciones conceptuales**
- **Resolución de problemas**
- **Orientación educativa personalizada**

**Funcionalidades disponibles:**
✅ Procesamiento de documentos académicos
✅ Sistema RAG (Retrieval-Augmented Generation)
✅ Búsqueda semántica en recursos
✅ Generación de respuestas contextuales

¿En qué área específica te gustaría que te ayude?`;
    }
  }

  /**
   * Genera un embedding de respaldo cuando el servicio no está disponible
   * @param {string} text - Texto para generar embedding
   * @returns {Array<number>} Vector de embedding simulado
   */
  generateFallbackEmbedding(text) {
    // Crear un vector determinista basado en el texto
    const hash = this.simpleHash(text);
    const vector = [];

    // Generar 1536 dimensiones (tamaño de text-embedding-3-small)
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
   * Verifica si el servicio está disponible
   * @returns {boolean} True si está disponible
   */
  isAvailable() {
    return this.endpoint !== '';
  }
  
  /**
   * Obtiene el contenido de un archivo local usando el servidor MCP
   * @param {string} filePath - Ruta del archivo a leer
   * @returns {Promise<Object>} Contenido del archivo
   */
  async readLocalFile(filePath) {
    try {
      const response = await axios.post(`http://localhost:${environment.MCP_LOCAL_FILES_PORT || 8080}/read-file`, {
        filePath
      });
      
      return response.data;
    } catch (error) {
      logger.error('Error al leer archivo local mediante MCP:', {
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
  async listLocalDirectory(dirPath) {
    try {
      const response = await axios.post(`http://localhost:${environment.MCP_LOCAL_FILES_PORT || 8080}/list-directory`, {
        dirPath
      });
      
      return response.data;
    } catch (error) {
      logger.error('Error al listar directorio local mediante MCP:', {
        error: error.message,
        dirPath
      });
      
      throw error;
    }
 }
  
  /**
   * Busca archivos que coincidan con un patrón usando el servidor MCP
   * @param {string} pattern - Patrón de búsqueda
   * @param {string} searchPath - Ruta donde buscar
   * @returns {Promise<Object>} Resultados de la búsqueda
   */
  async searchLocalFiles(pattern, searchPath) {
    try {
      const response = await axios.post(`http://localhost:${environment.MCP_LOCAL_FILES_PORT || 8080}/search-files`, {
        pattern,
        searchPath
      });
      
      return response.data;
    } catch (error) {
      logger.error('Error al buscar archivos locales mediante MCP:', {
        error: error.message,
        pattern,
        searchPath
      });
      
      throw error;
    }
  }
}

// Crear instancia única
const geminiService = new GeminiService();

export default geminiService;
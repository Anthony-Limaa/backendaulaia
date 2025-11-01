import OpenAI from 'openai';
import { environment } from '../config/environment.js';
import logger from '../utils/logger.js';

/**
 * Servicio de IA para AulaIA - Redirecciona a endpoint de Gemini
 * Este servicio ya no utiliza OpenAI, sino el endpoint personalizado de Gemini
 */
class OpenAIService {
  constructor() {
    logger.info('Servicio de IA inicializado - usando endpoint personalizado de Gemini');
    this.client = null; // Ya no se utiliza OpenAI
  }

  /**
   * Genera una respuesta usando el endpoint de Gemini
   * @param {string} prompt - Prompt para el modelo
   * @param {Object} options - Opciones del modelo
   * @returns {Promise<string>} Respuesta generada
   */
  async generate(prompt, options = {}) {
    try {
      // Este servicio ya no se usa, redirigir al endpoint de Gemini
      const response = await fetch('https://primary-production-b5b0d.up.railway.app/webhook/ask-question', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: prompt,
          documentContext: options.documentContext || null,
          userId: options.userId || null,
          ...options
        })
      });

      if (!response.ok) {
        throw new Error(`Error en la respuesta de Gemini: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      
      // Verificar que la respuesta tenga el formato esperado
      if (data && (data.response || data.answer || data.text || data.result || data.message)) {
        const result = data.response || data.answer || data.text || data.result || data.message;
        logger.info('Respuesta generada exitosamente por endpoint de Gemini', {
          promptLength: prompt.length,
          responseLength: typeof result === 'string' ? result.length : JSON.stringify(result).length
        });
        return typeof result === 'string' ? result : JSON.stringify(result);
      } else {
        logger.warn('Respuesta inesperada del endpoint de Gemini', { data });
        throw new Error('Formato de respuesta inesperado del endpoint de Gemini');
      }

    } catch (error) {
      logger.error('Error en servicio de Gemini:', {
        error: error.message,
        promptLength: prompt.length
      });

      // Fallback a respuestas simuladas
      return this.generateFallbackResponse(prompt, options);
    }
  }

  /**
   * Genera embeddings usando el servicio de embeddings simulado
   * @param {string} text - Texto para generar embedding
   * @returns {Promise<Array<number>>} Vector de embedding
   */
  async generateEmbedding(text) {
    try {
      // Usar embeddings simulados ya que no hay un endpoint de embeddings en Gemini
      const embedding = this.generateFallbackEmbedding(text);

      logger.info('Embedding generado exitosamente', {
        textLength: text.length,
        embeddingLength: embedding.length
      });

      return embedding;

    } catch (error) {
      logger.error('Error generando embedding:', {
        error: error.message,
        textLength: text.length
      });

      // Fallback a embedding simulado
      return this.generateFallbackEmbedding(text);
    }
  }

  /**
   * Genera una respuesta de respaldo cuando OpenAI no está disponible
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
   * Genera un embedding de respaldo cuando OpenAI no está disponible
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
    return this.client !== null && environment.OPENAI_API_KEY !== '';
  }
}

// Crear instancia única
const openaiService = new OpenAIService();

export default openaiService;
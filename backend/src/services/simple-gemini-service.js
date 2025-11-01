import { environment } from '../config/environment.js';
import logger from '../utils/logger.js';

/**
 * Servicio simplificado de Gemini para chat básico
 */
class SimpleGeminiService {
  constructor() {
    this.geminiApiKey = environment.GEMINI_API_KEY;
  }

  /**
   * Genera una respuesta usando la API de Gemini
   * @param {string} query - Consulta del usuario
   * @returns {Promise<string>} Respuesta generada
   */
  async generateResponse(query) {
    try {
      if (!this.geminiApiKey) {
        throw new Error('GEMINI_API_KEY no está configurada en las variables de entorno');
      }

      // Formular prompt para Gemini
      const prompt = `Eres un asistente académico especializado en responder preguntas de estudiantes universitarios. 
      Responde de forma clara, concisa y educativa. Si no sabes la respuesta, indícalo honestamente.

Pregunta: ${query}`;

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${this.geminiApiKey}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            contents: [{
              parts: [{
                text: prompt
              }]
            }],
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 1000,
              topP: 0.9,
              topK: 40
            }
          })
        }
      );

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Error de API de Gemini: ${response.status} ${response.statusText} - ${errorText}`);
      }

      const data = await response.json();
      
      if (!data.candidates || data.candidates.length === 0 || !data.candidates[0].content) {
        throw new Error('No se recibió respuesta válida de Gemini');
      }

      const answer = data.candidates[0].content.parts[0].text;
      
      logger.info('Respuesta generada exitosamente por Gemini', {
        queryLength: query.length,
        responseLength: answer.length
      });
      
      return answer;
    } catch (error) {
      logger.error('Error generando respuesta con Gemini:', {
        error: error.message,
        query: query.substring(0, 100) + '...'
      });
      
      // En lugar de devolver un mensaje de error, lanzar el error para que sea manejado por el controlador
      throw new Error(`Error de servicio de IA: ${error.message}`);
    }
  }
}

// Exportar instancia única
const simpleGeminiService = new SimpleGeminiService();
export default simpleGeminiService;
import { QueryHistory } from '../models/query-history.js';
import { Resource } from '../models/resource.js';
import { User } from '../models/user.js';
import { Career } from '../models/career.js';
import logger from '../utils/logger.js';

/**
 * Servicio de estadísticas para AulaIA
 */
export class StatsService {
  /**
  /**
   * Obtiene estadísticas generales del sistema
   * @param {number} userId - ID del usuario (opcional)
   * @returns {Promise<Object>} Estadísticas generales
   */
  static async getGeneralStats(userId = null) {
    try {
      // Obtener métricas básicas
      const [
        totalResources,
        totalQueries,
        totalUsers,
        activeCareers,
        recentQueries
      ] = await Promise.all([
        this.getTotalResources(),
        this.getTotalQueries(),
        this.getTotalUsers(),
        this.getActiveCareers(),
        QueryHistory.findRecent(24) // Últimas 24 horas
      ]);

      // Calcular métricas adicionales
      const averageResponseTime = this.calculateAverageResponseTime(recentQueries);
      const topTopics = await this.getTopTopics();
      const resourcesByCareer = await this.getResourcesByCareer();
      const systemHealth = await this.assessSystemHealth();

      // Generar interpretación con IA (simulada)
      const aiInterpretation = await this.generateSystemInterpretation({
        totalResources,
        totalQueries,
        totalUsers,
        averageResponseTime,
        topTopics,
        resourcesByCareer
      });

      return {
        totalResources,
        totalQuestions: totalQueries,
        totalContributors: totalUsers,
        activeCareers: activeCareers.length,
        averageResponseTime,
        topTopics,
        resourcesByCareer,
        systemHealth,
        aiInterpretation,
        lastUpdated: new Date().toISOString()
      };
    } catch (error) {
      logger.error('Error obteniendo estadísticas del sistema:', {
        error: error.message,
        userId
      });
      throw error;
    }
  }

  /**
   * Obtiene datos para el dashboard del usuario
   * @param {number} userId - ID del usuario
   * @param {string} career - Carrera del usuario
   * @returns {Promise<Object>} Datos del dashboard
   */
  static async getDashboardData(userId, career) {
    try {
      const [
        userStats,
        careerStats,
        recentQueries,
        userResources
      ] = await Promise.all([
        this.getUserStats(userId),
        this.getCareerStats(career),
        QueryHistory.findByUser(userId, 5, 0), // Últimas 5 consultas
        Resource.findByUploader(userId, 5, 0) // Últimos 5 recursos
      ]);

      return {
        user: userStats.user,
        career: careerStats.career,
        recentActivity: {
          queries: recentQueries,
          resources: userResources
        },
        quickStats: {
          totalQueries: userStats.stats.totalQueries || 0,
          totalResources: userResources.length,
          careerResources: careerStats.totalResources,
          averageResponseTime: careerStats.averageResponseTime || 0
        },
        recommendations: userStats.recommendations,
        lastUpdated: new Date().toISOString()
      };
    } catch (error) {
      logger.error('Error obteniendo datos del dashboard:', {
        error: error.message,
        userId,
        career
      });
      throw error;
    }
  }

  /**
   * Obtiene tendencias de uso del sistema
   * @param {number} days - Número de días para el análisis
   * @param {number} userId - ID del usuario (opcional)
   * @returns {Promise<Object>} Tendencias de uso
   */
  static async getUsageTrends(days, userId = null) {
    try {
      const trends = {
        daily: [],
        weekly: [],
        summary: {}
      };

      if (userId) {
        // Tendencias personales del usuario
        const userQueries = await QueryHistory.findByUser(userId, 1000, 0);

        for (let i = days - 1; i >= 0; i--) {
          const date = new Date();
          date.setDate(date.getDate() - i);

          const dayQueries = userQueries.filter(q => {
            const queryDate = new Date(q.created_at);
            return queryDate.toDateString() === date.toDateString();
          });

          trends.daily.push({
            date: date.toISOString().split('T')[0],
            queries: dayQueries.length,
            responseTime: dayQueries.length > 0 ?
              this.calculateAverageResponseTime(dayQueries) : 0
          });
        }

        trends.summary = {
          totalQueries: userQueries.length,
          averagePerDay: Math.round(userQueries.length / days),
          improvement: 'stable' // Se calcularía comparando períodos
        };
      } else {
        // Tendencias generales del sistema
        const recentQueries = await QueryHistory.findRecent(days * 24);

        for (let i = days - 1; i >= 0; i--) {
          const date = new Date();
          date.setDate(date.getDate() - i);

          const dayQueries = recentQueries.filter(q => {
            const queryDate = new Date(q.created_at);
            return queryDate.toDateString() === date.toDateString();
          });

          trends.daily.push({
            date: date.toISOString().split('T')[0],
            queries: dayQueries.length,
            responseTime: dayQueries.length > 0 ?
              this.calculateAverageResponseTime(dayQueries) : 0
          });
        }

        trends.summary = {
          totalQueries: recentQueries.length,
          averagePerDay: Math.round(recentQueries.length / days),
          trend: 'up', // Se calcularía comparando con períodos anteriores
          growthRate: 5.2 // Porcentaje simulado
        };
      }

      return trends;
    } catch (error) {
      logger.error('Error obteniendo tendencias de uso:', {
        error: error.message,
        days,
        userId
      });
      throw error;
    }
  }

  /**
   * Obtiene estadísticas específicas de una carrera
   * @param {string} careerCode - Código de la carrera
   * @returns {Promise<Object>} Estadísticas de la carrera
   */
  static async getCareerStats(careerCode) {
    try {
      const career = await Career.findByCode(careerCode);

      if (!career) {
        throw new Error('Carrera no encontrada');
      }

      // Obtener métricas específicas de la carrera
      const [
        resourcesCount,
        queriesCount,
        topCourses
      ] = await Promise.all([
        this.getCareerResourcesCount(careerCode),
        this.getCareerQueriesCount(careerCode),
        this.getCareerTopCourses(careerCode)
      ]);

      // Generar análisis específico de la carrera
      const aiAnalysis = await this.generateCareerAnalysis(career, {
        resourcesCount,
        queriesCount,
        topCourses
      });

      return {
        career: {
          id: career.id,
          name: career.name,
          code: career.code,
          description: career.description
        },
        totalResources: resourcesCount,
        totalQuestions: queriesCount,
        topCourses,
        aiAnalysis,
        lastUpdated: new Date().toISOString()
      };
    } catch (error) {
      logger.error('Error obteniendo estadísticas de carrera:', {
        error: error.message,
        careerCode
      });
      throw error;
    }
  }

  /**
   * Obtiene estadísticas personales de un usuario
   * @param {number} userId - ID del usuario
   * @returns {Promise<Object>} Estadísticas del usuario
   */
  static async getUserStats(userId) {
    try {
      const user = await User.findById(userId);

      if (!user) {
        throw new Error('Usuario no encontrado');
      }

      // Obtener métricas del usuario
      const [
        userResources,
        userQueries,
        userStats
      ] = await Promise.all([
        Resource.findByUploader(userId),
        QueryHistory.findByUser(userId),
        user.getStats()
      ]);

      // Analizar patrones de uso
      const usagePatterns = this.analyzeUserPatterns(userQueries, userResources);

      // Generar recomendaciones personalizadas
      const recommendations = await this.generateUserRecommendations(user, usagePatterns);

      return {
        user: user.toSafeJSON(),
        stats: userStats,
        usagePatterns,
        recommendations,
        lastUpdated: new Date().toISOString()
      };
    } catch (error) {
      logger.error('Error obteniendo estadísticas del usuario:', {
        error: error.message,
        userId
      });
      throw error;
    }
  }

  /**
   * Obtiene análisis de tendencias del sistema
   * @returns {Promise<Object>} Análisis de tendencias
   */
  static async getTrendAnalysis() {
    try {
      const [
        weeklyTrends,
        monthlyTrends,
        growthMetrics
      ] = await Promise.all([
        QueryHistory.getStatsByPeriod('week'),
        QueryHistory.getStatsByPeriod('month'),
        this.calculateGrowthMetrics()
      ]);

      const trendAnalysis = await this.generateTrendAnalysis({
        weeklyTrends,
        monthlyTrends,
        growthMetrics
      });

      return {
        weeklyTrends,
        monthlyTrends,
        growthMetrics,
        trendAnalysis,
        lastUpdated: new Date().toISOString()
      };
    } catch (error) {
      logger.error('Error obteniendo análisis de tendencias:', {
        error: error.message
      });
      throw error;
    }
  }

  // ==========================================
  // MÉTODOS AUXILIARES
  // ==========================================

  static async getTotalResources() {
    try {
      const resources = await Resource.findAll(1000, 0); // Obtener muchos para contar
      return resources.length;
    } catch (error) {
      logger.error('Error contando recursos totales:', error);
      return 0;
    }
  }

  static async getTotalQueries() {
    try {
      const queries = await QueryHistory.findAll(10000, 0); // Obtener muchos para contar
      return queries.length;
    } catch (error) {
      logger.error('Error contando consultas totales:', error);
      return 0;
    }
  }

  static async getTotalUsers() {
    try {
      // Esta consulta requeriría una tabla de usuarios activa
      // Por ahora devolver un número simulado
      return 150;
    } catch (error) {
      logger.error('Error contando usuarios totales:', error);
      return 0;
    }
  }

  static async getActiveCareers() {
    try {
      const careers = await Career.findAll();
      return careers;
    } catch (error) {
      logger.error('Error obteniendo carreras activas:', error);
      return [];
    }
  }

  static calculateAverageResponseTime(queries) {
    if (queries.length === 0) return 0;

    const totalTime = queries.reduce((sum, query) => sum + (query.response_time || 0), 0);
    return Math.round(totalTime / queries.length);
  }

  static async getTopTopics(limit = 10) {
    try {
      const frequentQueries = await QueryHistory.getFrequentQueries(limit);

      return frequentQueries.map((query, index) => ({
        rank: index + 1,
        name: query.query_preview,
        count: query.count,
        trend: this.calculateTrend(query.query_preview)
      }));
    } catch (error) {
      logger.error('Error obteniendo temas principales:', error);
      return [];
    }
  }

  static calculateTrend(topic) {
    // Simular cálculo de tendencia
    const trends = ['up', 'down', 'stable'];
    return trends[Math.floor(Math.random() * trends.length)];
  }

  static async getResourcesByCareer() {
    try {
      // Datos simulados por ahora
      return [
        { career: 'ingenieria', count: 324, percentage: 45 },
        { career: 'medicina', count: 189, percentage: 26 },
        { career: 'derecho', count: 123, percentage: 17 },
        { career: 'administracion', count: 87, percentage: 12 }
      ];
    } catch (error) {
      logger.error('Error obteniendo recursos por carrera:', error);
      return [];
    }
  }

  static async getCareerResourcesCount(careerCode) {
    try {
      const resources = await Resource.findByCareer(careerCode, 1000, 0);
      return resources.length;
    } catch (error) {
      logger.error('Error contando recursos de carrera:', error);
      return 0;
    }
  }

  static async getCareerQueriesCount(careerCode) {
    try {
      // Esta consulta requeriría lógica más compleja para relacionar consultas con carreras
      return Math.floor(Math.random() * 100) + 50; // Simulado
    } catch (error) {
      logger.error('Error contando consultas de carrera:', error);
      return 0;
    }
  }

  static async getCareerTopCourses(careerCode, limit = 5) {
    try {
      // Datos simulados por ahora
      const courses = [
        'Matemáticas I', 'Física I', 'Programación I',
        'Química General', 'Álgebra Lineal'
      ];

      return courses.slice(0, limit).map(course => ({
        name: course,
        resourceCount: Math.floor(Math.random() * 20) + 5,
        questionCount: Math.floor(Math.random() * 50) + 10
      }));
    } catch (error) {
      logger.error('Error obteniendo cursos principales:', error);
      return [];
    }
  }

  static async assessSystemHealth() {
    try {
      // Evaluar diferentes aspectos del sistema
      const health = {
        overall: 'healthy',
        database: 'healthy',
        aiService: 'healthy',
        storage: 'healthy',
        lastCheck: new Date().toISOString()
      };

      // Aquí se podrían hacer chequeos reales de los servicios

      return health;
    } catch (error) {
      logger.error('Error evaluando salud del sistema:', error);
      return {
        overall: 'unknown',
        error: error.message
      };
    }
  }

  static analyzeUserPatterns(queries, resources) {
    try {
      return {
        mostActiveTime: this.findMostActiveTime(queries),
        preferredTopics: this.findPreferredTopics(queries),
        resourceTypes: this.analyzeResourceTypes(resources),
        learningProgress: this.assessLearningProgress(queries),
        totalQueries: queries.length,
        totalResources: resources.length
      };
    } catch (error) {
      logger.error('Error analizando patrones de usuario:', error);
      return {};
    }
  }

  static findMostActiveTime(queries) {
    if (queries.length === 0) return 'Sin datos';

    const hours = {};
    queries.forEach(query => {
      const hour = new Date(query.timestamp).getHours();
      hours[hour] = (hours[hour] || 0) + 1;
    });

    const mostActiveHour = Object.keys(hours).reduce((a, b) =>
      hours[a] > hours[b] ? a : b
    );

    return `${mostActiveHour}:00 - ${parseInt(mostActiveHour) + 1}:00`;
  }

  static findPreferredTopics(queries) {
    if (queries.length === 0) return [];

    // Simular análisis de temas
    return ['Matemáticas', 'Programación', 'Física'];
  }

  static analyzeResourceTypes(resources) {
    const types = {};
    resources.forEach(resource => {
      types[resource.file_type] = (types[resource.file_type] || 0) + 1;
    });
    return types;
  }

  static assessLearningProgress(queries) {
    // Simular evaluación de progreso
    return queries.length > 10 ? 'avanzado' : queries.length > 5 ? 'intermedio' : 'principiante';
  }

  // ==========================================
  // GENERACIÓN DE ANÁLISIS CON IA
  // ==========================================

  static async generateSystemInterpretation(stats) {
    try {
      // Simular análisis con IA
      return `El sistema AulaIA muestra un crecimiento constante con ${stats.totalResources} recursos académicos disponibles y ${stats.totalQueries} consultas respondidas. La comunidad estudiantil está particularmente activa en temas de ${stats.topTopics.slice(0, 3).map(t => t.name).join(', ')}, con un tiempo de respuesta promedio de ${stats.averageResponseTime}ms que indica un buen rendimiento del sistema.`;
    } catch (error) {
      logger.error('Error generando interpretación del sistema:', error);
      return 'No disponible en este momento.';
    }
  }

  static async generateCareerAnalysis(career, stats) {
    try {
      // Simular análisis específico de carrera
      return `La carrera de ${career.name} es una de las más activas en la plataforma con ${stats.resourcesCount} recursos disponibles. Los cursos más populares incluyen ${stats.topCourses.slice(0, 3).map(c => c.name).join(', ')}, reflejando el interés de los estudiantes en estos temas fundamentales.`;
    } catch (error) {
      logger.error('Error generando análisis de carrera:', error);
      return 'No disponible en este momento.';
    }
  }

  static async generateUserRecommendations(user, patterns) {
    try {
      // Simular recomendaciones personalizadas
      const recommendations = [
        `Basándote en tu actividad en ${patterns.mostActiveTime}, considera estudiar en ese horario para mantener la consistencia.`,
        `Tus temas de interés incluyen ${patterns.preferredTopics.join(', ')}. Puedes explorar recursos relacionados para profundizar tu conocimiento.`,
        `Has subido ${patterns.totalResources} recursos. ¡Excelente contribución a la comunidad!`
      ];

      return recommendations.join('\n\n');
    } catch (error) {
      logger.error('Error generando recomendaciones de usuario:', error);
      return 'No disponibles en este momento.';
    }
  }

  static async calculateGrowthMetrics() {
    try {
      // Simular métricas de crecimiento
      return {
        dailyGrowth: 2.5, // Porcentaje
        weeklyGrowth: 15.3,
        monthlyGrowth: 45.8,
        projectionNextMonth: 1200 // Recursos proyectados
      };
    } catch (error) {
      logger.error('Error calculando métricas de crecimiento:', error);
      return {};
    }
  }

  static async generateTrendAnalysis(data) {
    try {
      // Simular análisis de tendencias
      return `El análisis de tendencias muestra un crecimiento sostenido del ${data.growthMetrics.weeklyGrowth}% semanal en el uso del sistema. Las consultas siguen un patrón predecible con picos en horarios de estudio tradicionales. Se proyecta un aumento del ${data.growthMetrics.monthlyGrowth}% en recursos disponibles para el próximo mes.`;
    } catch (error) {
      logger.error('Error generando análisis de tendencias:', error);
      return 'No disponible en este momento.';
    }
  }
}
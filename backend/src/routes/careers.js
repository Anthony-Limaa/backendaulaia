import express from 'express';
import { AuthService } from '../services/auth-service.js';
import logger from '../utils/logger.js';

const router = express.Router();

/**
 * Middleware para verificar autenticación opcional
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const user = await AuthService.getUserFromToken(token);
      if (user) {
        req.user = user;
      }
    }
    next();
  } catch (error) {
    // Continuar sin usuario autenticado
    next();
  }
};

/**
 * Lista de carreras disponibles en el sistema
 * En una implementación real, esto vendría de la base de datos
 */
const CAREERS = [
  {
    id: 1,
    name: 'Ingeniería Informática',
    code: 'INFO',
    description: 'Ingeniería en Sistemas y Computación',
    departments: ['Sistemas', 'Computación', 'Software']
  },
  {
    id: 2,
    name: 'Ingeniería Civil',
    code: 'CIVIL',
    description: 'Ingeniería Civil',
    departments: ['Estructuras', 'Geotecnia', 'Hidráulica', 'Transporte']
  },
  {
    id: 3,
    name: 'Medicina',
    code: 'MED',
    description: 'Carrera de Medicina',
    departments: ['Medicina Interna', 'Cirugía', 'Pediatría', 'Ginecología']
  },
  {
    id: 4,
    name: 'Derecho',
    code: 'DER',
    description: 'Carrera de Derecho',
    departments: ['Derecho Civil', 'Derecho Penal', 'Derecho Constitucional']
  },
  {
    id: 5,
    name: 'Administración de Empresas',
    code: 'ADM',
    description: 'Administración y Gestión Empresarial',
    departments: ['Administración', 'Finanzas', 'Marketing', 'Recursos Humanos']
  },
  {
    id: 6,
    name: 'Arquitectura',
    code: 'ARQ',
    description: 'Arquitectura y Diseño',
    departments: ['Diseño Arquitectónico', 'Urbanismo', 'Construcción']
  },
  {
    id: 7,
    name: 'Psicología',
    code: 'PSI',
    description: 'Psicología Clínica y Organizacional',
    departments: ['Psicología Clínica', 'Psicología Educativa', 'Psicología Organizacional']
  },
  {
    id: 8,
    name: 'Contabilidad',
    code: 'CONT',
    description: 'Contabilidad y Auditoría',
    departments: ['Contabilidad Financiera', 'Auditoría', 'Tributación']
  },
  {
    id: 9,
    name: 'Ingeniería Industrial',
    code: 'IND',
    description: 'Ingeniería Industrial y de Sistemas',
    departments: ['Procesos Industriales', 'Calidad', 'Logística', 'Producción']
  },
  {
    id: 10,
    name: 'Comunicación',
    code: 'COM',
    description: 'Comunicación Social y Periodismo',
    departments: ['Periodismo', 'Publicidad', 'Relaciones Públicas', 'Comunicación Digital']
  },
  {
    id: 11,
    name: 'Enfermería',
    code: 'ENF',
    description: 'Enfermería y Salud Pública',
    departments: ['Cuidados Intensivos', 'Salud Pública', 'Pediatría', 'Geriatría']
  },
  {
    id: 12,
    name: 'Biología',
    code: 'BIO',
    description: 'Ciencias Biológicas',
    departments: ['Botánica', 'Zoología', 'Ecología', 'Genética']
  },
  {
    id: 13,
    name: 'Química',
    code: 'QUI',
    description: 'Química y Farmacia',
    departments: ['Química Orgánica', 'Química Inorgánica', 'Farmacia', 'Bioquímica']
  },
  {
    id: 14,
    name: 'Matemáticas',
    code: 'MAT',
    description: 'Matemáticas Puras y Aplicadas',
    departments: ['Álgebra', 'Análisis Matemático', 'Geometría', 'Estadística']
  },
  {
    id: 15,
    name: 'Física',
    code: 'FIS',
    description: 'Física Teórica y Experimental',
    departments: ['Física Teórica', 'Física Experimental', 'Astrofísica', 'Física Nuclear']
  },
  {
    id: 16,
    name: 'Economía',
    code: 'ECO',
    description: 'Economía y Finanzas',
    departments: ['Microeconomía', 'Macroeconomía', 'Econometría', 'Finanzas Internacionales']
  },
  {
    id: 17,
    name: 'Historia',
    code: 'HIS',
    description: 'Historia y Arqueología',
    departments: ['Historia Antigua', 'Historia Medieval', 'Historia Moderna', 'Arqueología']
  },
  {
    id: 18,
    name: 'Filosofía',
    code: 'FIL',
    description: 'Filosofía y Ética',
    departments: ['Filosofía Antigua', 'Filosofía Moderna', 'Ética', 'Lógica']
  }
];

/**
 * GET /api/careers
 * Obtiene la lista de carreras disponibles
 */
router.get('/', optionalAuth, async (req, res) => {
  try {
    const userId = req.user?.id;

    logger.info('Solicitud de lista de carreras:', {
      userId: userId,
      ip: req.ip
    });

    // En una implementación real, esto vendría de la base de datos
    // const careers = await Career.findAll();

    // Simular una pequeña demora para parecer más real
    await new Promise(resolve => setTimeout(resolve, 10));

    res.json({
      success: true,
      data: CAREERS,
      total: CAREERS.length
    });
  } catch (error) {
    logger.error('Error obteniendo lista de carreras:', {
      error: error.message,
      userId: req.user?.id
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

/**
 * GET /api/careers/:id
 * Obtiene información detallada de una carrera específica
 */
router.get('/:id', optionalAuth, async (req, res) => {
  try {
    const careerId = parseInt(req.params.id);
    const userId = req.user?.id;

    if (isNaN(careerId)) {
      return res.status(400).json({
        error: 'ID de carrera inválido'
      });
    }

    logger.info('Solicitud de carrera específica:', {
      userId: userId,
      careerId: careerId,
      ip: req.ip
    });

    // Buscar carrera por ID
    const career = CAREERS.find(c => c.id === careerId);

    if (!career) {
      return res.status(404).json({
        error: 'Carrera no encontrada'
      });
    }

    res.json({
      success: true,
      data: career
    });
  } catch (error) {
    logger.error('Error obteniendo carrera específica:', {
      error: error.message,
      userId: req.user?.id,
      careerId: req.params.id
    });

    if (error.message.includes('no encontrada')) {
      res.status(404).json({
        error: error.message
      });
    } else {
      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
});

/**
 * GET /api/careers/code/:code
 * Obtiene información de una carrera por su código
 */
router.get('/code/:code', optionalAuth, async (req, res) => {
  try {
    const { code } = req.params;
    const userId = req.user?.id;

    if (!code || code.trim().length === 0) {
      return res.status(400).json({
        error: 'Código de carrera inválido'
      });
    }

    logger.info('Solicitud de carrera por código:', {
      userId: userId,
      careerCode: code,
      ip: req.ip
    });

    // Buscar carrera por código (case-insensitive)
    const career = CAREERS.find(c => c.code.toLowerCase() === code.toLowerCase());

    if (!career) {
      return res.status(404).json({
        error: 'Carrera no encontrada'
      });
    }

    res.json({
      success: true,
      data: career
    });
  } catch (error) {
    logger.error('Error obteniendo carrera por código:', {
      error: error.message,
      userId: req.user?.id,
      careerCode: req.params.code
    });

    if (error.message.includes('no encontrada')) {
      res.status(404).json({
        error: error.message
      });
    } else {
      res.status(500).json({
        error: 'Error interno del servidor'
      });
    }
  }
});

/**
 * GET /api/careers/search
 * Busca carreras por nombre o descripción
 */
router.get('/search', optionalAuth, async (req, res) => {
  try {
    const { q } = req.query;
    const userId = req.user?.id;

    if (!q || q.trim().length === 0) {
      return res.status(400).json({
        error: 'Término de búsqueda requerido'
      });
    }

    const searchTerm = q.toLowerCase().trim();

    logger.info('Búsqueda de carreras:', {
      userId: userId,
      searchTerm: searchTerm,
      ip: req.ip
    });

    // Buscar carreras que coincidan con el término
    const matchingCareers = CAREERS.filter(career =>
      career.name.toLowerCase().includes(searchTerm) ||
      career.description.toLowerCase().includes(searchTerm) ||
      career.code.toLowerCase().includes(searchTerm) ||
      career.departments.some(dept => dept.toLowerCase().includes(searchTerm))
    );

    res.json({
      success: true,
      data: matchingCareers,
      query: searchTerm,
      total_results: matchingCareers.length
    });
  } catch (error) {
    logger.error('Error buscando carreras:', {
      error: error.message,
      userId: req.user?.id,
      searchTerm: req.query.q
    });

    res.status(500).json({
      error: 'Error interno del servidor'
    });
  }
});

export default router;
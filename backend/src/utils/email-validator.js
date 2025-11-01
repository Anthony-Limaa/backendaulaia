import { environment } from '../config/environment.js';

/**
 * Valida que un email pertenezca a un dominio autorizado de la institución
 * @param {string} email - Email a validar
 * @returns {boolean} True si el email es válido para la institución
 */
export function isValidInstitutionEmail(email) {
  if (!email || typeof email !== 'string') {
    return false;
  }

  // Validar formato básico de email
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return false;
  }

  // Extraer dominio del email
  const domain = email.split('@')[1]?.toLowerCase();
  if (!domain) {
    return false;
  }

  // Verificar si el dominio está en la lista de dominios autorizados
  return environment.ALLOWED_EMAIL_DOMAINS.includes(domain);
}

/**
 * Obtiene el dominio de un email
 * @param {string} email - Email del que extraer el dominio
 * @returns {string|null} Dominio del email o null si no es válido
 */
export function getEmailDomain(email) {
  if (!isValidInstitutionEmail(email)) {
    return null;
  }
  return email.split('@')[1].toLowerCase();
}

/**
 * Genera un mensaje de error para emails no válidos
 * @returns {string} Mensaje explicativo
 */
export function getInvalidEmailMessage() {
  const domains = environment.ALLOWED_EMAIL_DOMAINS.join(', ');
  return `Solo se permiten correos electrónicos de la ${environment.INSTITUTION_NAME}. Dominios autorizados: ${domains}. Si eres estudiante o personal de la institución, contacta al administrador.`;
}
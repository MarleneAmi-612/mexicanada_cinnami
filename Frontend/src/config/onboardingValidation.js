export const ONBOARDING_VALIDATION_MESSAGES = {
  businessNameRequired: 'Escribe el nombre de tu negocio.',
  businessNameTooShort: 'El nombre debe tener al menos 2 caracteres.',
  businessNameTooLong: 'El nombre no puede superar los 60 caracteres.',
  ownerNameRequired: 'Escribe tu nombre.',
  ownerNameTooShort: 'El nombre debe tener al menos 2 caracteres.',
  ownerNameTooLong: 'El nombre no puede superar los 40 caracteres.',
  pinInvalid: 'Ingresa los 4 dígitos de tu PIN.',
  promptRequired: 'Cuéntanos un poco sobre tu negocio.',
  promptTooShort: 'Escribe al menos 3 caracteres para continuar.',
  promptTooLong: 'El mensaje no puede superar los 500 caracteres.',
};

export function validateOnboardingStep(step, { businessName, ownerName, pin, prompt }) {
  if (step === 1) {
    const value = businessName.trim();
    if (!value) return ONBOARDING_VALIDATION_MESSAGES.businessNameRequired;
    if (value.length < 2) return ONBOARDING_VALIDATION_MESSAGES.businessNameTooShort;
    if (value.length > 60) return ONBOARDING_VALIDATION_MESSAGES.businessNameTooLong;
  }

  if (step === 2) {
    const value = ownerName.trim();
    if (!value) return ONBOARDING_VALIDATION_MESSAGES.ownerNameRequired;
    if (value.length < 2) return ONBOARDING_VALIDATION_MESSAGES.ownerNameTooShort;
    if (value.length > 40) return ONBOARDING_VALIDATION_MESSAGES.ownerNameTooLong;
  }

  if (step === 3 && !/^\d{4}$/.test(pin)) {
    return ONBOARDING_VALIDATION_MESSAGES.pinInvalid;
  }

  if (step === 4) {
    const value = prompt.trim();
    if (!value) return ONBOARDING_VALIDATION_MESSAGES.promptRequired;
    if (value.length < 3) return ONBOARDING_VALIDATION_MESSAGES.promptTooShort;
    if (value.length > 500) return ONBOARDING_VALIDATION_MESSAGES.promptTooLong;
  }

  return '';
}

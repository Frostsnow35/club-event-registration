export interface RegistrationForm {
  confirmed: boolean;
}

export function validateRegistrationForm(form: RegistrationForm): Record<string, string> {
  return form.confirmed ? {} : { confirmed: '请确认报名信息' };
}
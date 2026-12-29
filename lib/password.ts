export interface PasswordEvaluation {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  score: number; // 0-4
  label: "Weak" | "Fair" | "Good" | "Strong";
  isValid: boolean;
}

export const PASSWORD_CHECKS: Array<{
  key: "minLength" | "hasUpper" | "hasLower" | "hasNumber";
  label: string;
}> = [
  { key: "minLength", label: "At least 8 characters" },
  { key: "hasUpper", label: "One uppercase letter (A-Z)" },
  { key: "hasLower", label: "One lowercase letter (a-z)" },
  { key: "hasNumber", label: "One number (0-9)" },
];

export function evaluatePassword(password: string): PasswordEvaluation {
  const minLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const score = [minLength, hasUpper, hasLower, hasNumber].filter(Boolean).length;

  let label: PasswordEvaluation["label"] = "Weak";
  if (score === 4) label = "Strong";
  else if (score === 3) label = "Good";
  else if (score === 2) label = "Fair";

  return {
    minLength,
    hasUpper,
    hasLower,
    hasNumber,
    score,
    label,
    isValid: score === 4,
  };
}

export function validateStrongPassword(password: string): {
  ok: boolean;
  error?: string;
} {
  if (password.length > 128) {
    return { ok: false, error: "Password must be 128 characters or fewer." };
  }
  const ev = evaluatePassword(password);
  if (!ev.minLength) {
    return { ok: false, error: "Password must be at least 8 characters." };
  }
  if (!ev.hasUpper) {
    return {
      ok: false,
      error: "Password must include at least one uppercase letter.",
    };
  }
  if (!ev.hasLower) {
    return {
      ok: false,
      error: "Password must include at least one lowercase letter.",
    };
  }
  if (!ev.hasNumber) {
    return { ok: false, error: "Password must include at least one number." };
  }
  return { ok: true };
}

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
export const isLoginIdentifier = (value: string) => Boolean(value.trim()) && (!value.includes('@') || isEmail(value))
export const MIN_PASSWORD_LENGTH = 8

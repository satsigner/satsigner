// iOS takes a secure field for a login password and offers to save its text in
// the Passwords app. A one-time code is the only type it never offers to save.
export const SECRET_INPUT_PROPS = {
  autoComplete: 'off',
  textContentType: 'oneTimeCode'
} as const

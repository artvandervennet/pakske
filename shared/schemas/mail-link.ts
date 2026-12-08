export interface MailLink {
  kind: 'reset_password' | 'verify_email' | 'change_email' | 'recover_email'
  email: string
  previous?: string
}

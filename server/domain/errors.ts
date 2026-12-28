export type DomainErrorCode
  = | 'not_found'
    | 'forbidden'
    | 'validation'
    | 'email_taken'
    | 'email_same'
    | 'registration_closed'
    | 'list_limit'
    | 'list_limit_ever'
    | 'wish_limit'
    | 'wish_limit_ever'
    | 'section_limit'
    | 'note_limit'
    | 'gift_limit'
    | 'received_limit'
    | 'idea_limit'
    | 'person_limit'
    | 'message_limit'
    | 'quantity_exceeded'
    | 'wish_removed'
    | 'already_on_list'
    | 'list_shared'
    | 'last_owner'
    | 'invite_closed'
    | 'google_unverified'
    | 'google_email_taken'
    | 'google_taken'
    | 'password_needed'
    | 'wrong_password'
    | 'reauth_needed'
    | 'friend_limit'
    | 'request_limit'
    | 'not_friends'
    | 'santa_drawn'
    | 'santa_too_few'
    | 'santa_full'
    | 'santa_limit'

export class DomainError extends Error {
  // A field of its own and not a parameter property, so Node can run this file as it is (scripts/seed/).
  readonly code: DomainErrorCode

  constructor(code: DomainErrorCode) {
    super(code)
    this.code = code
    this.name = 'DomainError'
  }
}

import { mailLinkCode } from '../../../shared/schemas/input'

export default defineEventHandler(async (event) => {
  const code = mailLinkCode.safeParse(getQuery(event).code)
  if (!code.success) return { link: null }
  return { link: await useIdentity().checkMailLink(code.data) }
})

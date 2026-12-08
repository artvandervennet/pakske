import { sitemapXml } from '../../shared/utils/seo'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  return sitemapXml(siteOrigin(event))
})

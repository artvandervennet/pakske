import { section, type LegalSection } from './legal'
import { SOURCE_URL } from './source'

export const aboutOutline: LegalSection[] = [
  section('about', 'what', ['site', 'surprise', 'free', 'code', { kind: 'link', key: 'about.what.source', to: SOURCE_URL }]),
  section('about', 'list', ['wish', 'price', 'paste', 'amount', 'import', 'note', 'groups', 'got', 'more']),
  section('about', 'share', ['link', 'remembered', 'relink']),
  section('about', 'give', ['tick', 'day', 'budget', 'currency', 'anonymous', 'notes', 'ideas', 'message', 'overview']),
  section('about', 'together', ['owners', 'take', 'wishes']),
  section('about', 'friends', ['lists', 'become']),
  section('about', 'santa', ['draw', 'group', 'anonymous']),
  section('about', 'data', [
    'settings',
    'pages',
    { kind: 'link', key: 'about.data.privacy', to: '/privacy' },
    { kind: 'link', key: 'about.data.terms', to: '/terms' },
  ]),
]

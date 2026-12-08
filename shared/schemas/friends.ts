export interface RequestsView {
  incoming: { id: string, fromId: number, from: string, via: string | null, fresh: boolean, createdAt: string }[]
  outgoing: { id: string, toId: number, to: string }[]
}

export interface FriendView {
  id: number
  name: string
  picture: string | null
  shows: { token: string, title: string, shown: boolean }[]
  sees: { token: string, title: string }[]
}

export interface FriendsView {
  friends: FriendView[]
  requests: RequestsView
}

export interface FriendLinkView {
  from: string
  state: 'open' | 'own' | 'closed' | 'friends'
}

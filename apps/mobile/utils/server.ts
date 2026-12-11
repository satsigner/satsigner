import type { Server } from '@/types/settings/blockchain'

type ServerEndpoint = Pick<Server, 'backend' | 'url'>

export function isSameServerEndpoint(a: ServerEndpoint, b: ServerEndpoint) {
  return a.backend === b.backend && a.url === b.url
}

/** Same endpoint saved under the same name: one row in the server list. */
export function isSameServer(
  a: ServerEndpoint & Pick<Server, 'name'>,
  b: ServerEndpoint & Pick<Server, 'name'>
) {
  return isSameServerEndpoint(a, b) && a.name === b.name
}

/** One entry of the custom server list, which holds servers of every network. */
export function isSameCustomServer(a: Server, b: Server) {
  return a.network === b.network && isSameServer(a, b)
}

/**
 * The list row for a saved server: its exact entry, else the first row on the
 * same endpoint, as a saved server can carry a name the list no longer uses.
 */
export function findListedServer(servers: Server[], server: Server) {
  return (
    servers.find((listed) => isSameServer(listed, server)) ??
    servers.find((listed) => isSameServerEndpoint(listed, server))
  )
}

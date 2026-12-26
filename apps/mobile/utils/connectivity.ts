import { configure as configureNetInfo } from '@react-native-community/netinfo'

/**
 * By default NetInfo asks a Google server every minute whether the internet is
 * reachable. The app only reads `isConnected`, which needs no request.
 * Configuring NetInfo drops its listeners, so call this once, before the first.
 */
function disableReachabilityRequests() {
  configureNetInfo({ reachabilityShouldRun: () => false })
}

export { disableReachabilityRequests }

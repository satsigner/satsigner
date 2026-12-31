import { Redirect } from 'expo-router'
import type { ReactNode } from 'react'

import { isDevConsoleAvailable } from '@/utils/devConsole'

type SSDevOnlyRouteProps = {
  children: ReactNode
}

function SSDevOnlyRoute({ children }: SSDevOnlyRouteProps) {
  if (!isDevConsoleAvailable()) {
    return <Redirect href="/settings" />
  }
  return children
}

export default SSDevOnlyRoute

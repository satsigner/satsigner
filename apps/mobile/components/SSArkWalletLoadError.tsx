import SSText from '@/components/SSText'
import { Colors } from '@/styles'
import { getArkWalletLoadRetryMessage } from '@/utils/arkError'

type SSArkWalletLoadErrorProps = {
  error: Error | null
  onRetry: () => void
}

function SSArkWalletLoadError({ error, onRetry }: SSArkWalletLoadErrorProps) {
  if (!error) {
    return null
  }
  return (
    <SSText
      center
      size="sm"
      style={{ color: Colors.warning }}
      onPress={onRetry}
    >
      {getArkWalletLoadRetryMessage(error)}
    </SSText>
  )
}

export default SSArkWalletLoadError

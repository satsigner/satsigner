import SSCheckbox from '@/components/SSCheckbox'
import SSSlider from '@/components/SSSlider'
import SSText from '@/components/SSText'
import {
  SETTINGS_PIN_MAX_POSSIBLE_TRIES,
  SETTINGS_PIN_MIN_POSSIBLE_TRIES
} from '@/config/auth'
import SSVStack from '@/layouts/SSVStack'
import { tn as _tn } from '@/locales'
import type { AccountPasswordTriesPolicy } from '@/utils/accountPasswordAttempts'

const tn = _tn('settings.security')

type SSAccountPasswordTriesSettingsProps = {
  maxTries: number
  onMaxTriesChange: (maxTries: number) => void
  onTogglePolicy: () => void
  policy: AccountPasswordTriesPolicy
}

function SSAccountPasswordTriesSettings({
  maxTries,
  onMaxTriesChange,
  onTogglePolicy,
  policy
}: SSAccountPasswordTriesSettingsProps) {
  return (
    <SSVStack gap="xs">
      <SSText uppercase>{tn('accountPasswords')}</SSText>
      <SSCheckbox
        label={tn('accountPasswordDelete')}
        description={tn('accountPasswordDeleteDescription')}
        selected={policy === 'delete'}
        onPress={onTogglePolicy}
      />
      {policy === 'delete' && (
        <SSVStack gap="xs">
          <SSText>{tn('accountPasswordMaxTries')}</SSText>
          <SSSlider
            min={SETTINGS_PIN_MIN_POSSIBLE_TRIES}
            max={SETTINGS_PIN_MAX_POSSIBLE_TRIES}
            value={maxTries}
            step={1}
            onValueChange={onMaxTriesChange}
          />
        </SSVStack>
      )}
    </SSVStack>
  )
}

export default SSAccountPasswordTriesSettings

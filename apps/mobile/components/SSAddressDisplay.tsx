import { StyleSheet } from 'react-native'

import SSHStack from '@/layouts/SSHStack'
import { Colors } from '@/styles'
import { chunkArray } from '@/utils/chunkArray'

import SSClipboardCopy from './SSClipboardCopy'
import SSText from './SSText'
import type { SSTextProps } from './SSText'

const ADDRESS_GROUP_SIZE = 4

type SSAddressDisplayProps = {
  address: string
  copyToClipboard?: boolean
  variant?: 'default' | 'outline' | 'bare'
} & Omit<SSTextProps, 'color' | 'type'>

function splitAddressIntoGroups(address: string): string[] {
  return chunkArray([...address], ADDRESS_GROUP_SIZE).map((chars) =>
    chars.join('')
  )
}

function AddressDisplayContent({
  address,
  variant,
  style,
  ...props
}: Omit<SSAddressDisplayProps, 'copyToClipboard'>) {
  const groups = splitAddressIntoGroups(address)

  return (
    <SSHStack style={styles[variant ?? 'default']} gap="sm">
      {groups.map((bytes, index) => (
        <SSText
          type="mono"
          size="md"
          {...props}
          style={[index % 2 === 0 ? styles.groupEven : styles.groupOdd, style]}
          key={`${index}-${bytes}`}
        >
          {bytes}
        </SSText>
      ))}
    </SSHStack>
  )
}

function SSAddressDisplay({
  address,
  variant = 'default',
  copyToClipboard = true,
  ...props
}: SSAddressDisplayProps) {
  const compactAddress = address.replaceAll(/\s+/g, '')

  if (!copyToClipboard) {
    return (
      <AddressDisplayContent
        address={compactAddress}
        variant={variant}
        {...props}
      />
    )
  }

  return (
    <SSClipboardCopy text={compactAddress}>
      <AddressDisplayContent
        address={compactAddress}
        variant={variant}
        {...props}
      />
    </SSClipboardCopy>
  )
}

const styles = StyleSheet.create({
  bare: {
    flexWrap: 'wrap',
    padding: 0,
    width: '100%'
  },
  default: {
    backgroundColor: Colors.gray[800],
    borderRadius: 5,
    flexWrap: 'wrap',
    justifyContent: 'center',
    padding: 12,
    width: '100%'
  },
  groupEven: {
    color: Colors.white
  },
  groupOdd: {
    color: Colors.gray[200]
  },
  outline: {
    borderColor: Colors.gray[600],
    borderRadius: 5,
    borderWidth: 1,
    flexWrap: 'wrap',
    justifyContent: 'center',
    padding: 12,
    width: '100%'
  }
})

export default SSAddressDisplay

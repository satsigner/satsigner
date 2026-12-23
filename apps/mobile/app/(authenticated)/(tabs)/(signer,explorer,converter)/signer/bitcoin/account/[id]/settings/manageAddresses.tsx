import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { StyleSheet } from 'react-native'
import DraggableFlatList, {
  ScaleDecorator
} from 'react-native-draggable-flatlist'
import type { RenderItemParams } from 'react-native-draggable-flatlist'
import { toast } from 'sonner-native'

import { AddressCard } from '@/components/SSAddressCard'
import SSAddressDisplay from '@/components/SSAddressDisplay'
import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t, tn } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useSettingsStore } from '@/store/settings'
import { Colors } from '@/styles'
import type { Account } from '@/types/models/Account'
import type { Address, WatchedAddress } from '@/types/models/Address'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { getScriptVersionType, hasSameAddresses } from '@/utils/address'
import { bitcoinjsNetwork } from '@/utils/bitcoin'
import { getAllClipboardContent } from '@/utils/clipboard'
import { validateAddress } from '@/utils/validation'
import { saveWatchedAddresses } from '@/utils/watchedAddresses'

type ManageAccountAddressesProps = {
  account: Account
  onSave: (addresses: WatchedAddress[]) => void
  onViewAddressDetails: (address: Address['address']) => void
}

const tl = tn('account.settings.manageAddresses')

export default function ManageAccountAddressesPage() {
  const { id: accountId } = useLocalSearchParams<AccountSearchParams>()

  const account = useAccountsStore((state) =>
    state.accounts.find((_account) => _account.id === accountId)
  )

  const isMultiAddressWatchOnly = useMemo(
    () =>
      account &&
      account.keys.length > 1 &&
      account.keys[0].creationType === 'importAddress',
    [account]
  )

  async function handleSave(addresses: WatchedAddress[]) {
    if (!account) {
      return
    }

    if (!hasSameAddresses(account.addresses, addresses)) {
      try {
        await saveWatchedAddresses(account, addresses)
      } catch {
        toast.error(tl('error.save'))
        return
      }
    }

    router.back()
  }

  function handleOnViewAddressDetails(address: Address['address']) {
    router.navigate(`/signer/bitcoin/account/${accountId}/address/${address}`)
  }

  if (!account || !isMultiAddressWatchOnly) {
    return <Redirect href="/" />
  }

  return (
    <ManageAccountAddresses
      account={account}
      onSave={handleSave}
      onViewAddressDetails={handleOnViewAddressDetails}
    />
  )
}

export function ManageAccountAddresses({
  account,
  onSave,
  onViewAddressDetails
}: ManageAccountAddressesProps) {
  const [addresses, setAddresses] = useState<WatchedAddress[]>([
    ...(account?.addresses || [])
  ])
  const [showAddAddressModal, setShowAddAddressModal] = useState(false)
  const [showDeleteAddressModal, setShowDeleteAddressModal] = useState(false)
  const [addressInput, setAddressInput] = useState('')
  const [addressToDelete, setAddressToDelete] = useState('')
  const privacyMode = useSettingsStore((state) => state.privacyMode)

  function isAccountNetworkAddress(address: string) {
    return validateAddress(address.trim(), bitcoinjsNetwork(account.network))
  }

  function renderItem({
    item,
    getIndex,
    drag,
    isActive
  }: RenderItemParams<WatchedAddress>) {
    const index = getIndex() || 0
    const address = item
    return (
      <ScaleDecorator activeScale={1.05}>
        <SSPressable
          activeOpacity={0.8}
          onLongPress={drag}
          delayLongPress={250}
          disabled={isActive}
          style={isActive ? styles.addressItemActive : styles.addressItem}
        >
          <AddressCard
            address={{ ...address, index }}
            showDelete={addresses.length > 2}
            onViewDetails={() => onViewAddressDetails(address.address)}
            onDelete={() => handleDeleteAddress(address.address)}
            privacyMode={privacyMode}
          />
        </SSPressable>
      </ScaleDecorator>
    )
  }

  function addAddress(address: string) {
    const newAddress: WatchedAddress = {
      address,
      label: '',
      new: true,
      scriptVersion: getScriptVersionType(address) || undefined,
      summary: {
        balance: 0,
        satsInMempool: 0,
        transactions: 0,
        utxos: 0
      },
      transactions: [],
      utxos: []
    }
    setAddresses([...addresses, newAddress])
  }

  async function handleShowAddAddress() {
    setShowAddAddressModal(true)
    setAddressInput('')
    const content = await getAllClipboardContent()
    if (content && isAccountNetworkAddress(content)) {
      setAddressInput(content)
      toast.info(tl('info.pasted'))
    }
  }

  function handleAddAddress() {
    const address = addressInput.trim()
    if (!isAccountNetworkAddress(address)) {
      toast.error(tl('error.invalid'))
      return
    }

    const duplicated = addresses.some((addr) => addr.address === address)
    if (duplicated) {
      toast.error(tl('error.duplicated'))
      return
    }

    addAddress(address)
    setAddressInput('')
    setShowAddAddressModal(false)
  }

  function deleteAddress(address: string) {
    setAddresses(addresses.filter((addr) => addr.address !== address))
    setShowDeleteAddressModal(false)
  }

  function handleDeleteAddress(address: string) {
    setShowDeleteAddressModal(true)
    setAddressToDelete(address)
  }

  return (
    <SSMainLayout style={[styles.container, styles.mainContainer]}>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => <SSText uppercase>{tl('title')}</SSText>
        }}
      />
      <SSVStack style={styles.container}>
        <SSVStack gap="lg" style={styles.container}>
          <DraggableFlatList
            data={addresses}
            onDragEnd={({ data }: { data: WatchedAddress[] }) =>
              setAddresses(data)
            }
            keyExtractor={(item: WatchedAddress) => item.address}
            renderItem={renderItem}
            style={{ flex: 1 }}
            dragItemOverflow
            containerStyle={styles.container}
          />
        </SSVStack>
        <SSVStack gap="sm">
          <SSButton
            label={tl('addBtn')}
            variant="outline"
            uppercase
            onPress={handleShowAddAddress}
          />
          <SSButton
            label={t('common.save')}
            variant="secondary"
            uppercase
            disabled={addresses.length < 2}
            onPress={() => onSave(addresses)}
          />
        </SSVStack>
      </SSVStack>
      <SSModal
        visible={showDeleteAddressModal}
        onClose={() => setShowDeleteAddressModal(false)}
        showLabel={false}
        fullOpacity
      >
        <SSVStack gap="lg" style={styles.modalContainer}>
          <SSText size="lg" center>
            {tl('deleteWarn')}
          </SSText>
          <SSAddressDisplay address={addressToDelete} variant="bare" />
          <SSVStack gap="sm">
            <SSButton
              label={t('common.yes')}
              variant="danger"
              uppercase
              onPress={() => deleteAddress(addressToDelete)}
            />
            <SSButton
              label={t('common.no')}
              variant="ghost"
              uppercase
              onPress={() => setShowDeleteAddressModal(false)}
            />
          </SSVStack>
        </SSVStack>
      </SSModal>
      <SSModal
        visible={showAddAddressModal}
        onClose={() => setShowAddAddressModal(false)}
        showLabel={false}
        fullOpacity
      >
        <SSVStack gap="lg" style={styles.modalContainer}>
          <SSTextInput
            value={addressInput}
            onChangeText={setAddressInput}
            placeholder={tl('addInputPlaceholder')}
            numberOfLines={5}
            style={{ height: 'auto' }}
            multiline
          />
          <SSVStack gap="sm">
            <SSButton
              label={t('common.save')}
              variant="secondary"
              disabled={!isAccountNetworkAddress(addressInput)}
              uppercase
              onPress={() => handleAddAddress()}
            />
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              uppercase
              onPress={() => setShowAddAddressModal(false)}
            />
          </SSVStack>
        </SSVStack>
      </SSModal>
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  addressItem: {
    marginVertical: 10
  },
  addressItemActive: {
    backgroundColor: Colors.gray[700],
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12
  },
  container: {
    flex: 1,
    overflow: 'visible'
  },
  mainContainer: {
    marginBottom: 20,
    marginTop: 0,
    paddingTop: 0
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'center',
    width: '100%'
  }
})

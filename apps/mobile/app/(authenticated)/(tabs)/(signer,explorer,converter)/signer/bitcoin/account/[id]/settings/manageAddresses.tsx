import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { StyleSheet } from 'react-native'
import DraggableFlatList, {
  ScaleDecorator
} from 'react-native-draggable-flatlist'
import type { RenderItemParams } from 'react-native-draggable-flatlist'
import { SafeAreaView } from 'react-native-safe-area-context'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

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
import type { Account, Key, Secret } from '@/types/models/Account'
import type { Address, WatchedAddress } from '@/types/models/Address'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { getScriptVersionType } from '@/utils/address'
import { getAllClipboardContent } from '@/utils/clipboard'
import { randomIv } from '@/utils/crypto'
import { validateAddress } from '@/utils/validation'

type ManageAccountAddressesProps = {
  account: Account
  onUpdateAccount: (newAccount: Account) => void
  onViewAddressDetails: (address: Address['address']) => void
}

const tl = tn('account.settings.manageAddresses')

export default function ManageAccountAddressesPage() {
  const { id: accountId } = useLocalSearchParams<AccountSearchParams>()

  const [account, updateAccount] = useAccountsStore(
    useShallow((state) => [
      state.accounts.find((_account) => _account.id === accountId),
      state.updateAccount
    ])
  )

  const isMultiAddressWatchOnly = useMemo(
    () =>
      account &&
      account.keys.length > 1 &&
      account.keys[0].creationType === 'importAddress',
    [account]
  )

  function handleUpdateAccount(newAccount: Account) {
    const addressesNotChanged = newAccount.addresses.every(
      (address, index) => account!.addresses[index].address === address.address
    )

    if (addressesNotChanged) {
      router.back()
      return
    }

    updateAccount(newAccount)
    router.back()
  }

  function handleOnViewAddressDetails(address: Address['address']) {
    router.navigate(`/signer/bitcoin/account/${account!.id}/address/${address}`)
  }

  if (!account || !isMultiAddressWatchOnly) {
    return <Redirect href="/" />
  }

  return (
    <ManageAccountAddresses
      account={account}
      onUpdateAccount={handleUpdateAccount}
      onViewAddressDetails={handleOnViewAddressDetails}
    />
  )
}

export function ManageAccountAddresses({
  account,
  onUpdateAccount,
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
    if (content && validateAddress(content)) {
      setAddressInput(content)
      toast.info(tl('info.pasted'))
    }
  }

  function handleAddAddress() {
    const address = addressInput.trim()
    if (!validateAddress(address)) {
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

  function handleSaveChanges() {
    const keys = addresses.map((addr, index) => {
      const secret: Secret = {
        externalDescriptor: `addr(${addr.address})`
      }
      const key: Key = {
        creationType: 'importAddress',
        index,
        iv: randomIv(),
        secret
      }
      return key
    })
    const keyCount = keys.length

    const updatedAccount: Account = {
      ...account,
      addresses,
      keyCount,
      keys,
      summary: {
        balance: 0,
        numberOfAddresses: addresses.length,
        numberOfTransactions: 0,
        numberOfUtxos: 0,
        satsInMempool: 0
      },
      syncStatus: 'unsynced',
      transactions: [],
      utxos: []
    }

    onUpdateAccount(updatedAccount)
  }

  return (
    <SSMainLayout style={[styles.container, styles.mainContainer]}>
      <SafeAreaView style={styles.container}>
        <SSVStack style={styles.container}>
          <SSText uppercase size="lg" weight="bold" center>
            {tl('title')}
          </SSText>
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
              onPress={handleSaveChanges}
            />
          </SSVStack>
        </SSVStack>
      </SafeAreaView>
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
              disabled={!addressInput || !validateAddress(addressInput)}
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
    backgroundColor: '#333',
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
